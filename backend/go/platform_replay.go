package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strings"
	"time"
)

// Archive on the same commit that finishes the match, after its final replay
// frame has been recorded. A reused room code receives a different incarnation.
const platformArchiveSchema = `
CREATE TABLE IF NOT EXISTS platform_incarnations(code TEXT PRIMARY KEY REFERENCES rooms(code) ON DELETE CASCADE, id TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS platform_archive(id TEXT PRIMARY KEY,incarnation TEXT NOT NULL,code TEXT NOT NULL,match INTEGER NOT NULL,meta TEXT NOT NULL,ended INTEGER NOT NULL,winner TEXT NOT NULL,UNIQUE(incarnation,match));
CREATE TABLE IF NOT EXISTS platform_archive_frames(id TEXT NOT NULL REFERENCES platform_archive ON DELETE CASCADE,rev INTEGER NOT NULL,frame TEXT NOT NULL,PRIMARY KEY(id,rev));
CREATE TABLE IF NOT EXISTS platform_results(id TEXT NOT NULL REFERENCES platform_archive ON DELETE CASCADE,uid TEXT NOT NULL,seat INTEGER NOT NULL,hero TEXT NOT NULL,role TEXT NOT NULL,stats TEXT NOT NULL,star INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(id,uid));
CREATE INDEX IF NOT EXISTS platform_results_by_uid ON platform_results(uid,id);
CREATE TABLE IF NOT EXISTS platform_shares(token TEXT PRIMARY KEY,id TEXT NOT NULL REFERENCES platform_archive ON DELETE CASCADE,owner TEXT NOT NULL,UNIQUE(id,owner));
CREATE TABLE IF NOT EXISTS platform_cold_replays(id TEXT PRIMARY KEY REFERENCES platform_archive ON DELETE CASCADE, archive BLOB NOT NULL, digest BLOB NOT NULL);
DROP TRIGGER IF EXISTS platform_finish_archive;
CREATE TRIGGER platform_finish_archive AFTER UPDATE OF payload ON rooms
WHEN json_extract(NEW.payload,'$.phase')='ended' AND json_extract(OLD.payload,'$.phase')!='ended' AND EXISTS(SELECT 1 FROM replay_frames WHERE room=NEW.code AND match=coalesce(json_extract(NEW.payload,'$.matchNumber'),1) AND json_extract(info,'$.complete')=1)
BEGIN
 INSERT OR IGNORE INTO platform_incarnations VALUES(NEW.code,lower(hex(randomblob(16))));
 INSERT INTO platform_archive(id,incarnation,code,match,meta,ended,winner)
 SELECT i.id||'-'||r.match,i.id,r.room,r.match,json_set(r.info,'$.scope','full','$.cardText',json(coalesce((SELECT json_extract(info,'$.cardText') FROM replay_frames WHERE room=r.room AND match=r.match ORDER BY rev LIMIT 1),'{}'))),json_extract(r.full_frame,'$.at'),json_extract(r.full_frame,'$.winner')
 FROM replay_frames r JOIN platform_incarnations i ON i.code=r.room WHERE r.room=NEW.code AND r.match=coalesce(json_extract(NEW.payload,'$.matchNumber'),1) ORDER BY rev DESC LIMIT 1;
 INSERT INTO platform_archive_frames SELECT i.id||'-'||r.match,r.rev,r.full_frame FROM replay_frames r JOIN platform_incarnations i ON i.code=r.room WHERE r.room=NEW.code AND r.match=coalesce(json_extract(NEW.payload,'$.matchNumber'),1);
 INSERT INTO platform_results(id,uid,seat,hero,role,stats)
 SELECT i.id||'-'||coalesce(json_extract(NEW.payload,'$.matchNumber'),1),json_extract(s.value,'$.owner'),s.key,coalesce(json_extract(player.value,'$.hero'),''),coalesce(json_extract(player.value,'$.role'),''),coalesce(json_extract(NEW.payload,'$.game.stats.seats['||s.key||']'),'{}')
 FROM platform_incarnations i, json_each(NEW.payload,'$.seats') s JOIN json_each(NEW.payload,'$.game.players') player ON player.key=s.key
 WHERE i.code=NEW.code AND json_extract(s.value,'$.kind')='human'
 AND s.key=(SELECT t.key FROM json_each(NEW.payload,'$.seats') t WHERE json_extract(t.value,'$.kind')='human' AND json_extract(t.value,'$.owner')=json_extract(s.value,'$.owner') ORDER BY CASE WHEN t.key IN(1,4) THEN 0 ELSE 1 END,t.key LIMIT 1);
END;`

func (p *platform) replayRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(platformArchiveSchema); err != nil {
		return err
	}
	mux.HandleFunc("GET /api/career", p.career)
	mux.HandleFunc("GET /api/career/stats", p.careerStats)
	mux.HandleFunc("GET /api/career/replay/{id}", p.personalReplay)
	mux.HandleFunc("POST /api/career/replay/{id}", p.replayAction)
	mux.HandleFunc("GET /api/shared/{token}", p.sharedReplay)
	return p.ruleJournalRoutes(mux)
}
func (p *platform) career(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	rows, err := p.db.QueryContext(r.Context(), `SELECT a.id,code,match,json_extract(meta,'$.mode'),ended,winner,hero,role,stats,star,EXISTS(SELECT 1 FROM ink_rule_archive j WHERE j.archive=a.id) FROM platform_results JOIN platform_archive a USING(id) WHERE uid=? ORDER BY star DESC,ended DESC LIMIT 300`, uid)
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id, code, mode, winner, hero, role, stats string
		var n int
		var ended int64
		var star, journal bool
		if rows.Scan(&id, &code, &n, &mode, &ended, &winner, &hero, &role, &stats, &star, &journal) != nil {
			platformFailure(w)
			return
		}
		list = append(list, map[string]any{"id": id, "code": code, "match": n, "mode": mode, "ended": ended, "winner": winner, "hero": hero, "role": role, "stats": json.RawMessage(stats), "favorite": star, "hasRuleJournal": journal})
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"matches": list})
}
func (p *platform) personalReplay(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	var id string
	err := p.db.QueryRowContext(r.Context(), "SELECT id FROM platform_results WHERE id=? AND uid=?", r.PathValue("id"), uid).Scan(&id)
	if !archiveFound(w, err) {
		return
	}
	p.writeReplay(w, r, id)
}
func archiveFound(w http.ResponseWriter, err error) bool {
	if errors.Is(err, sql.ErrNoRows) {
		problem(w, 404, "没有可访问的牌谱。")
		return false
	}
	if err != nil {
		platformFailure(w)
		return false
	}
	return true
}
func (p *platform) sharedReplay(w http.ResponseWriter, r *http.Request) {
	var id string
	err := p.db.QueryRowContext(r.Context(), "SELECT id FROM platform_shares WHERE token=?", r.PathValue("token")).Scan(&id)
	if archiveFound(w, err) {
		p.writeReplay(w, r, id)
	}
}
func (p *platform) writeReplay(w http.ResponseWriter, r *http.Request, id string) {
	tx, err := p.db.BeginTx(r.Context(), &sql.TxOptions{ReadOnly: true})
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	doc, err := replayDocument(tx, id)
	if !archiveFound(w, err) {
		return
	}
	if tx.Commit() != nil {
		platformFailure(w)
		return
	}
	noCache(w)
	w.Header().Set("Content-Disposition", `attachment; filename="ink-replay.sgsreplay.json"`)
	_, _ = w.Write(doc)
}

const maxReplayBytes = 96 << 20

// Older rule workers included private team speech in seat-specific log lines.
// Preserve all card information and unknown replay fields when reading these demos.
const teamSpeechPrefix = "队聊 · "

func replayFrameForExport(raw json.RawMessage) (json.RawMessage, error) {
	if !bytes.Contains(raw, []byte(teamSpeechPrefix)) {
		return raw, nil
	}
	var frame map[string]json.RawMessage
	if err := json.Unmarshal(raw, &frame); err != nil {
		return nil, err
	}
	var lines []json.RawMessage
	if frame["lines"] == nil {
		return raw, nil
	}
	if err := json.Unmarshal(frame["lines"], &lines); err != nil {
		return nil, err
	}
	kept := lines[:0]
	for _, row := range lines {
		var l struct {
			Kind, Text string
			Seat       *int
		}
		if err := json.Unmarshal(row, &l); err != nil {
			return nil, err
		}
		if l.Kind == "log" && l.Seat != nil && strings.HasPrefix(l.Text, teamSpeechPrefix) {
			continue
		}
		kept = append(kept, row)
	}
	if len(kept) == len(lines) {
		return raw, nil
	}
	frame["lines"], _ = json.Marshal(kept)
	return json.Marshal(frame)
}

func coldReplayForExport(doc []byte) ([]byte, error) {
	if !bytes.Contains(doc, []byte(teamSpeechPrefix)) {
		return doc, nil
	}
	var archive map[string]json.RawMessage
	if err := json.Unmarshal(doc, &archive); err != nil {
		return nil, err
	}
	var frames []json.RawMessage
	if err := json.Unmarshal(archive["frames"], &frames); err != nil {
		return nil, err
	}
	changed := false
	for i, frame := range frames {
		safe, err := replayFrameForExport(frame)
		if err != nil {
			return nil, err
		}
		if !bytes.Equal(safe, frame) {
			frames[i], changed = safe, true
		}
	}
	if !changed {
		return doc, nil
	}
	archive["frames"], _ = json.Marshal(frames)
	return json.Marshal(archive)
}

// The hot frames and any compressed replacement are read in the same snapshot.
func replayDocument(tx *sql.Tx, id string) ([]byte, error) {
	var meta string
	var packed, digest []byte
	err := tx.QueryRow("SELECT meta,archive,digest FROM platform_archive LEFT JOIN platform_cold_replays USING(id) WHERE id=?", id).Scan(&meta, &packed, &digest)
	if err != nil {
		return nil, err
	}
	if packed != nil {
		h := sha256.Sum256(packed)
		if !bytes.Equal(h[:], digest) {
			return nil, errors.New("archive checksum mismatch")
		}
		z, err := gzip.NewReader(bytes.NewReader(packed))
		if err != nil {
			return nil, err
		}
		defer z.Close()
		doc, err := io.ReadAll(io.LimitReader(z, maxReplayBytes+1))
		if len(doc) > maxReplayBytes {
			return nil, errors.New("archive exceeds replay limit")
		}
		if err != nil {
			return nil, err
		}
		return coldReplayForExport(doc)
	}
	rows, err := tx.Query("SELECT frame FROM platform_archive_frames WHERE id=? ORDER BY rev", id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var doc bytes.Buffer
	doc.WriteString(`{"format":"ink-sanguosha-replay","version":1,"meta":`)
	doc.WriteString(meta)
	doc.WriteString(`,"frames":[`)
	n := 0
	for rows.Next() {
		var raw string
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		if doc.Len()+len(raw)+3 > maxReplayBytes {
			return nil, errors.New("archive exceeds replay limit")
		}
		if n > 0 {
			doc.WriteByte(',')
		}
		safe, err := replayFrameForExport(json.RawMessage(raw))
		if err != nil {
			return nil, err
		}
		doc.Write(safe)
		n++
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errors.New("archive missing frames")
	}
	doc.WriteString("]}")
	return doc.Bytes(), nil
}

func (p *platform) replayAction(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	var in struct{ Action string }
	if !platformInput(w, r, &in) {
		return
	}
	id := r.PathValue("id")
	tx, err := p.db.BeginTx(r.Context(), nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	var existing bool
	err = tx.QueryRow("SELECT star FROM platform_results WHERE uid=? AND id=?", uid, id).Scan(&existing)
	if !archiveFound(w, err) {
		return
	}
	var token string
	switch in.Action {
	case "favorite", "unfavorite":
		if !existing && in.Action == "favorite" {
			var count int
			err = tx.QueryRow("SELECT count(*) FROM platform_results WHERE uid=? AND star=1", uid).Scan(&count)
			if err != nil {
				platformFailure(w)
				return
			}
			if count >= 100 {
				problem(w, 409, "最多收藏 100 局。")
				return
			}
		}
		_, err = tx.Exec("UPDATE platform_results SET star=? WHERE uid=? AND id=?", in.Action == "favorite", uid, id)
	case "share":
		_, err = tx.Exec("INSERT OR IGNORE INTO platform_shares VALUES(?,?,?)", rand.Text(), id, uid)
		if err == nil {
			err = tx.QueryRow("SELECT token FROM platform_shares WHERE owner=? AND id=?", uid, id).Scan(&token)
		}
	case "unshare":
		_, err = tx.Exec("DELETE FROM platform_shares WHERE owner=? AND id=?", uid, id)
	default:
		problem(w, 400, "未知牌谱操作。")
		return
	}
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"ok": true, "token": token})
}
func (p *platform) pruneArchives(ctx context.Context) {
	for i := 0; i < 24 && ctx.Err() == nil; i++ {
		var id string
		err := p.db.QueryRowContext(ctx, `SELECT a.id FROM platform_archive a LEFT JOIN platform_cold_replays c ON c.id=a.id WHERE ended<? AND c.id IS NULL ORDER BY ended LIMIT 1`, time.Now().AddDate(0, 0, -90).UnixMilli()).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			return
		}
		if err == nil {
			err = p.compressReplay(ctx, id)
		}
		if err != nil {
			log.Printf("archive maintenance: %v", err)
			return
		}
	}
}

func (p *platform) compressReplay(ctx context.Context, id string) error {
	tx, err := p.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return err
	}
	doc, err := replayDocument(tx, id)
	_ = tx.Rollback()
	if err != nil {
		return err
	}
	var packed bytes.Buffer
	z, err := gzip.NewWriterLevel(&packed, gzip.BestSpeed)
	if err != nil {
		return err
	}
	if _, err = z.Write(doc); err != nil {
		return err
	}
	if err = z.Close(); err != nil {
		return err
	}
	digest := sha256.Sum256(packed.Bytes())
	// Completed replays are immutable. Move their frame rows only after compressed
	// content and checksum are committed together, preserving shares and results.
	tx, err = p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.Exec("INSERT OR IGNORE INTO platform_cold_replays VALUES(?,?,?)", id, packed.Bytes(), digest[:]); err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM platform_archive_frames WHERE id=?", id); err != nil {
		return err
	}
	return tx.Commit()
}
