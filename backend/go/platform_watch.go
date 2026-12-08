package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"
)

const audienceSchema = `
CREATE TABLE IF NOT EXISTS platform_watchers(match_id TEXT NOT NULL,uid TEXT NOT NULL,seen INTEGER NOT NULL,PRIMARY KEY(match_id,uid));
CREATE TABLE IF NOT EXISTS platform_audience(id INTEGER PRIMARY KEY,match_id TEXT NOT NULL,uid TEXT NOT NULL,handle TEXT NOT NULL,body TEXT NOT NULL,at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS platform_audience_by_match ON platform_audience(match_id,id);`

type delayedFrame struct {
	at   int64
	body json.RawMessage
}
type audienceCache struct {
	sync.Mutex
	frames map[string]delayedFrame
	reader *sql.DB
	pulses audienceHeartbeats
}
type watchMatch struct {
	ID      string
	Code    string
	Queue   string
	Created int64
}

func (m watchMatch) delay() int64 {
	if strings.HasPrefix(m.Queue, "casual:") || strings.HasPrefix(m.Queue, "newbie:") {
		return 30000
	}
	return 90000
}
func (p *platform) watchRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(audienceSchema); err != nil {
		return err
	}
	if err := p.openWatchReader(); err != nil {
		return err
	}
	mux.HandleFunc("GET /api/admin/watch/{code}", p.broadcastFrame)
	mux.HandleFunc("GET /api/watch", p.watchList)
	mux.HandleFunc("GET /api/watch/{code}", p.watchRoom)
	mux.HandleFunc("POST /api/watch/{code}", p.watchRoom)
	return nil
}

const watchEligibility = `(m.state='playing' OR (m.state='ended' AND m.finished>?2-600000)) AND EXISTS(SELECT 1 FROM rooms r WHERE r.code=m.room AND json_extract(r.payload,'$.platformMatchId')=m.id) AND NOT EXISTS (SELECT 1 FROM platform_match_players WHERE match_id=m.id AND uid=?1)`

func (p *platform) watchList(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	rows, err := p.db.QueryContext(r.Context(), `SELECT m.room,m.queue,(SELECT count(*) FROM platform_watchers a WHERE a.match_id=m.id AND a.seen>?2-45000) AS audience FROM platform_matches m WHERE `+watchEligibility+` ORDER BY audience DESC,m.created DESC LIMIT 40`, uid, time.Now().UnixMilli())
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var code, queue string
		var n int
		if rows.Scan(&code, &queue, &n) != nil {
			platformFailure(w)
			return
		}
		out = append(out, map[string]any{"room": code, "queue": queue, "viewers": n})
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, out)
}
func (p *platform) publicFrame(ctx context.Context, m watchMatch, now int64) (json.RawMessage, error) {
	// This cache is populated exclusively from public_frame after the time cutoff.
	p.audience.Lock()
	defer p.audience.Unlock()
	if f, ok := p.audience.frames[m.ID]; ok && now >= f.at && now-f.at < 1000 {
		return f.body, nil
	}
	var raw string
	err := p.audience.reader.QueryRowContext(ctx, `SELECT public_frame FROM replay_frames WHERE room=? AND match=1 AND json_extract(public_frame,'$.at') BETWEEN ? AND ? ORDER BY rev DESC LIMIT 1`, m.Code, m.Created, now-m.delay()).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		err = nil
		raw = "null"
	}
	if err != nil {
		return nil, err
	}
	if p.audience.frames == nil {
		p.audience.frames = map[string]delayedFrame{}
	}
	if len(p.audience.frames) >= 256 {
		for k, f := range p.audience.frames {
			if now-f.at >= 1000 {
				delete(p.audience.frames, k)
			}
		}
	}
	body := json.RawMessage(raw)
	if len(p.audience.frames) < 256 {
		p.audience.frames[m.ID] = delayedFrame{now, body}
	}
	return body, nil
}
func (p *platform) watchRoom(w http.ResponseWriter, r *http.Request) {
	claims, err := p.auth.readIdentity(r, p.audience.reader, false)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	uid := claims.UID
	m := watchMatch{Code: strings.ToUpper(r.PathValue("code"))}
	now := time.Now().UnixMilli()
	err = p.audience.reader.QueryRowContext(r.Context(), `SELECT m.id,m.queue,m.created FROM platform_matches m WHERE `+watchEligibility+` AND m.room=?3`, uid, now, m.Code).Scan(&m.ID, &m.Queue, &m.Created)
	if errors.Is(err, sql.ErrNoRows) {
		problem(w, 404, "没有可观看的对局。")
		return
	}
	if err != nil {
		platformFailure(w)
		return
	}
	if r.Method == "POST" {
		var in struct{ Text string }
		if !platformInput(w, r, &in) {
			return
		}
		in.Text = strings.TrimSpace(in.Text)
		banned, e := p.sanctioned(r, uid, "mute")
		if e != nil {
			platformFailure(w)
			return
		}
		if banned {
			problem(w, 403, "当前账号受发言限制。")
			return
		}
		if in.Text == "" || len([]rune(in.Text)) > 160 || p.auth.filtered(in.Text) {
			problem(w, 400, "观众发言限 1–160 字，请检查内容。")
			return
		}
		res, e := p.db.ExecContext(r.Context(), `INSERT INTO platform_audience(match_id,uid,handle,body,at) SELECT ?,uid,handle,?,? FROM platform_accounts WHERE uid=? AND NOT EXISTS(SELECT 1 FROM platform_audience WHERE match_id=? AND uid=? AND at>?-2000)`, m.ID, in.Text, now, uid, m.ID, uid, now)
		if e != nil {
			platformFailure(w)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			problem(w, 429, "发言过快。")
			return
		}
	}
	err = p.touchAudience(r.Context(), m.ID, claims, now)
	if err != nil {
		platformFailure(w)
		return
	}
	frame, err := p.publicFrame(r.Context(), m, now)
	if err != nil {
		platformFailure(w)
		return
	}
	rows, err := p.audience.reader.QueryContext(r.Context(), `SELECT handle,body FROM (SELECT id,handle,body FROM platform_audience WHERE match_id=?1 AND NOT EXISTS(SELECT 1 FROM platform_blocks WHERE (owner=?2 AND target=platform_audience.uid) OR (target=?2 AND owner=platform_audience.uid)) ORDER BY id DESC LIMIT 30) ORDER BY id`, m.ID, uid)
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	messages := []map[string]string{}
	for rows.Next() {
		var who, body string
		if rows.Scan(&who, &body) != nil {
			platformFailure(w)
			return
		}
		messages = append(messages, map[string]string{"handle": who, "text": body})
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"delay": m.delay() / 1000, "frame": frame, "messages": messages})
}

func (p *platform) broadcastFrame(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	if !p.moderator(r, uid) {
		problem(w, 403, "需要授权的赛事导播账号。")
		return
	}
	var frame string
	now := time.Now().UnixMilli()
	err := p.db.QueryRowContext(r.Context(), `SELECT f.full_frame FROM platform_matches m JOIN replay_frames f ON f.room=m.room AND f.match=1 WHERE `+watchEligibility+` AND m.room=?3 AND m.queue LIKE 'tournament:%' AND json_extract(f.public_frame,'$.at') BETWEEN m.created AND ?2-90000 ORDER BY f.rev DESC LIMIT 1`, uid, now, strings.ToUpper(r.PathValue("code"))).Scan(&frame)
	if errors.Is(err, sql.ErrNoRows) {
		problem(w, 404, "没有达到导播延迟的比赛帧。")
		return
	}
	if err != nil {
		platformFailure(w)
		return
	}
	safe, err := replayFrameForExport(json.RawMessage(frame))
	if err != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"delay": 90, "frame": safe})
}
