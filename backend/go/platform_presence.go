package main

import (
	"net/http"
	"strings"
	"time"
)

// Only the account's last 50 seatings are needed for recent opponents. This index
// survives replay pruning. Each pair of players is counted once per finished game.
const presenceSchema = `
CREATE TABLE IF NOT EXISTS platform_pulses(session TEXT PRIMARY KEY REFERENCES platform_sessions(id) ON DELETE CASCADE,uid TEXT NOT NULL,seen INTEGER NOT NULL,room TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS presence_uid ON platform_pulses(uid,seen DESC);
CREATE TABLE IF NOT EXISTS platform_encounters(id TEXT NOT NULL,uid TEXT NOT NULL,ended INTEGER NOT NULL,PRIMARY KEY(id,uid));
CREATE INDEX IF NOT EXISTS recent_encounters ON platform_encounters(uid,ended DESC);
CREATE TRIGGER IF NOT EXISTS encounter_finished AFTER INSERT ON platform_results BEGIN
 INSERT OR IGNORE INTO platform_encounters SELECT NEW.id,NEW.uid,ended FROM platform_archive WHERE id=NEW.id;
END;
INSERT OR IGNORE INTO platform_encounters SELECT id,uid,ended FROM platform_results JOIN platform_archive USING(id);
`

func (p *platform) presenceRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(presenceSchema); err != nil {
		return err
	}
	mux.HandleFunc("GET /api/presence", p.friendPresence)
	mux.HandleFunc("POST /api/presence/pulse", p.pulse)
	return nil
}
func (p *platform) pulse(w http.ResponseWriter, r *http.Request) {
	identity, err := p.auth.identity(r)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	var in struct{ Room string }
	if !platformInput(w, r, &in) {
		return
	}
	code := strings.ToUpper(strings.TrimSpace(in.Room))
	if code != "" && !roomCode.MatchString(code) {
		problem(w, 400, "无效的房号。")
		return
	}
	now := time.Now().UnixMilli()
	_, err = p.db.ExecContext(r.Context(), `INSERT INTO platform_pulses VALUES(?,?,?,?) ON CONFLICT(session) DO UPDATE SET seen=excluded.seen,room=excluded.room WHERE platform_pulses.seen<excluded.seen-10000 OR platform_pulses.room!=excluded.room`, identity.ID, identity.UID, now, code)
	if err != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]bool{"ok": true})
}
func (p *platform) friendPresence(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	// Room ownership and spectating eligibility are independently checked against
	// the authoritative roster. Sending a fabricated room in a pulse grants nothing.
	friends, err := communityRows(ctx, tx, `WITH peers AS (
 SELECT a.uid,a.handle,a.bio,coalesce(json_extract(a.bio,'$.privacy.invisible'),0) hidden,
 (SELECT max(t.seen) FROM platform_pulses t WHERE t.uid=a.uid) seen,
 (SELECT t.room FROM platform_pulses t JOIN rooms r ON r.code=t.room WHERE t.uid=a.uid AND t.seen>?2-90000 AND r.expires>?2 AND json_extract(r.payload,'$.phase')='playing' AND EXISTS(SELECT 1 FROM json_each(r.payload,'$.seats') s WHERE json_extract(s.value,'$.kind')='human' AND json_extract(s.value,'$.owner')=a.uid) ORDER BY t.seen DESC LIMIT 1) active
 FROM platform_friends f JOIN platform_accounts a ON a.uid=CASE WHEN f.a=?1 THEN f.b ELSE f.a END
 WHERE (f.a=?1 OR f.b=?1) AND a.deleted=0 AND NOT EXISTS(SELECT 1 FROM platform_blocks WHERE (owner=?1 AND target=a.uid) OR (target=?1 AND owner=a.uid)))
 SELECT uid,handle,CASE WHEN hidden OR coalesce(seen,0)<=?2-90000 THEN 'offline' WHEN active IS NOT NULL THEN 'playing'
 WHEN EXISTS(SELECT 1 FROM platform_tickets t WHERE t.uid=peers.uid) THEN 'queued'
 WHEN EXISTS(SELECT 1 FROM platform_watchers v WHERE v.uid=peers.uid AND v.seen>?2-45000) THEN 'watching' ELSE 'lobby' END status,
 CASE WHEN NOT hidden AND seen>?2-90000 AND json_extract(bio,'$.privacy.friendSpectate')=1 AND EXISTS(SELECT 1 FROM platform_matches m WHERE m.room=active AND `+watchEligibility+`) THEN active ELSE '' END watchRoom FROM peers ORDER BY handle`, uid, time.Now().UnixMilli())
	if err != nil {
		platformFailure(w)
		return
	}
	recent, err := communityRows(ctx, tx, `WITH mine AS (SELECT id,ended FROM platform_encounters WHERE uid=?1 ORDER BY ended DESC,id DESC LIMIT 50)
 SELECT a.uid,a.handle,max(m.ended) lastMatch,count(*) games,
 EXISTS(SELECT 1 FROM platform_friends WHERE a=min(?1,a.uid) AND b=max(?1,a.uid)) friend
 FROM mine m JOIN platform_encounters e ON e.id=m.id AND e.uid!=?1 JOIN platform_accounts a ON a.uid=e.uid WHERE a.deleted=0 AND NOT EXISTS(SELECT 1 FROM platform_blocks WHERE (owner=?1 AND target=a.uid) OR (target=?1 AND owner=a.uid))
 GROUP BY a.uid ORDER BY lastMatch DESC,a.handle`, uid)
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"friends": friends, "recent": recent})
}
