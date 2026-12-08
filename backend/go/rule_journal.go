package main

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
)

const ruleJournalSchema = `
CREATE TABLE IF NOT EXISTS ink_rule_games(id TEXT PRIMARY KEY,room TEXT NOT NULL,match INTEGER NOT NULL,started INTEGER NOT NULL,ended INTEGER,winner TEXT,digest TEXT,steps INTEGER);
CREATE TABLE IF NOT EXISTS ink_rule_steps(trace TEXT NOT NULL REFERENCES ink_rule_games ON DELETE CASCADE,seq INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(trace,seq));
CREATE TABLE IF NOT EXISTS ink_rule_members(trace TEXT NOT NULL REFERENCES ink_rule_games ON DELETE CASCADE,uid TEXT NOT NULL,PRIMARY KEY(trace,uid));
CREATE INDEX IF NOT EXISTS rule_journal_room ON ink_rule_games(room,match,started);
`
const ruleJournalArchive = `CREATE TABLE IF NOT EXISTS ink_rule_archive(archive TEXT PRIMARY KEY REFERENCES platform_archive ON DELETE CASCADE,trace TEXT NOT NULL UNIQUE REFERENCES ink_rule_games);
CREATE TRIGGER IF NOT EXISTS ink_bind_final_journal AFTER INSERT ON platform_archive BEGIN
 INSERT INTO ink_rule_archive(archive,trace) SELECT NEW.id,j.id FROM rooms r JOIN ink_rule_games j ON j.id=json_extract(r.payload,'$.ruleJournal.id') WHERE r.code=NEW.code AND j.ended IS NOT NULL;
END;`

func (p *platform) ruleJournalRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(ruleJournalArchive); err != nil {
		return err
	}
	mux.HandleFunc("GET /api/career/journal/{id}", p.ruleJournal)
	mux.HandleFunc("GET /api/table/journal/{code}/{match}", p.ruleJournal)
	return nil
}
func (p *platform) ruleJournal(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.gameUID(r)
	if !ok {
		problem(w, 401, "请登录或返回原有的参赛会话。")
		return
	}
	ctx := r.Context()
	tx, err := p.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	base := `SELECT j.id,j.winner,j.digest,j.steps FROM ink_rule_games j JOIN ink_rule_members p ON p.trace=j.id WHERE p.uid=? AND j.ended IS NOT NULL AND `
	var row *sql.Row
	if id := r.PathValue("id"); id != "" {
		row = tx.QueryRowContext(ctx, base+"j.id=(SELECT trace FROM ink_rule_archive WHERE archive=?)", uid, id)
	} else {
		// A room code can be reused; only the currently stored incarnation may
		// resolve by code. Career downloads use a durable final archive ID.
		n, err := strconv.Atoi(r.PathValue("match"))
		if err != nil || n < 1 || !roomCode.MatchString(r.PathValue("code")) {
			problem(w, 400, "房号或牌局序号无效。")
			return
		}
		row = tx.QueryRowContext(ctx, base+`j.id=(SELECT json_extract(payload,'$.ruleJournal.id') FROM rooms WHERE code=? AND coalesce(json_extract(payload,'$.matchNumber'),1)=? AND json_extract(payload,'$.phase')='ended')`, uid, r.PathValue("code"), n)
	}
	var id, winner, digest string
	var steps int
	if !archiveFound(w, row.Scan(&id, &winner, &digest, &steps)) {
		return
	}
	rows, err := tx.QueryContext(ctx, "SELECT body FROM ink_rule_steps WHERE trace=? ORDER BY seq", id)
	if err != nil {
		platformFailure(w)
		return
	}
	actions := make([]json.RawMessage, 0, min(steps, 1000))
	size := 0
	for rows.Next() {
		var raw string
		if err = rows.Scan(&raw); err != nil {
			rows.Close()
			platformFailure(w)
			return
		}
		size += len(raw)
		if size > maxReplayBytes {
			rows.Close()
			problem(w, 413, "规则日志超过导出上限。")
			return
		}
		actions = append(actions, json.RawMessage(raw))
	}
	err = rows.Err()
	rows.Close()
	if err != nil || len(actions) != steps || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="ink-rules.json"`)
	platformJSON(w, map[string]any{"format": "ink-rules", "version": 1, "winner": winner, "digest": digest, "steps": actions})
}
