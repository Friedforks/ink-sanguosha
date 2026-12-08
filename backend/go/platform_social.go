package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"
)

func (p *platform) socialRoutes(mux *http.ServeMux) error {
	_, err := p.db.Exec(`CREATE TABLE IF NOT EXISTS platform_requests(sender TEXT NOT NULL,recipient TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(sender,recipient));
	CREATE TABLE IF NOT EXISTS platform_messages(id INTEGER PRIMARY KEY,sender TEXT NOT NULL,recipient TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,nonce TEXT NOT NULL,UNIQUE(sender,nonce));
	CREATE INDEX IF NOT EXISTS platform_dm_inbox ON platform_messages(recipient,sender,id);
	CREATE TABLE IF NOT EXISTS platform_invites(sender TEXT NOT NULL,recipient TEXT NOT NULL,code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,created INTEGER NOT NULL,PRIMARY KEY(sender,recipient,code));`)
	if err != nil {
		return err
	}
	mux.HandleFunc("GET /api/social", p.socialList)
	mux.HandleFunc("POST /api/social", p.socialChange)
	mux.HandleFunc("GET /api/social/messages/{user}", p.socialMessages)
	return nil
}

func (p *platform) socialList(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	rows, err := p.db.QueryContext(r.Context(), `
	SELECT kind,x.uid,x.handle,note,code FROM (
	 SELECT 'friend' kind,CASE WHEN a=?1 THEN b ELSE a END peer,CASE WHEN a=?1 THEN note_a ELSE note_b END note,'' code FROM platform_friends WHERE a=?1 OR b=?1
	 UNION ALL SELECT 'incoming',sender,'','' FROM platform_requests WHERE recipient=?1
	 UNION ALL SELECT 'outgoing',recipient,'','' FROM platform_requests WHERE sender=?1
	 UNION ALL SELECT 'blocked',target,'','' FROM platform_blocks WHERE owner=?1
	 UNION ALL SELECT 'invite',sender,'',i.code FROM platform_invites i JOIN rooms r ON r.code=i.code WHERE recipient=?1 AND created>?2 AND expires>?3 AND json_extract(payload,'$.phase')='lobby'
	 ) JOIN platform_accounts x ON x.uid=peer AND x.deleted=0 ORDER BY kind,x.handle`, uid, time.Now().Add(-24*time.Hour).UnixMilli(), time.Now().UnixMilli())
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	list := []map[string]string{}
	for rows.Next() {
		var kind, id, handle, note, code string
		if rows.Scan(&kind, &id, &handle, &note, &code) != nil {
			platformFailure(w)
			return
		}
		list = append(list, map[string]string{"kind": kind, "uid": id, "handle": handle, "note": note, "code": code})
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"entries": list})
}

type socialInput struct{ Op, Handle, User, Text, Code, ClientID string }

func (p *platform) socialChange(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	var in socialInput
	if !platformInput(w, r, &in) {
		return
	}
	if in.Op == "message" || in.Op == "invite" || in.Op == "request" {
		banned, err := p.sanctioned(r, uid, "mute")
		if err != nil {
			platformFailure(w)
			return
		}
		if banned {
			problem(w, 403, "当前账号受发言限制。")
			return
		}
	}
	tx, err := p.db.BeginTx(r.Context(), nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	var peer string
	var stranger bool
	err = tx.QueryRow(`SELECT uid,coalesce(json_extract(bio,'$.privacy.strangerDM'),0) FROM platform_accounts WHERE deleted=0 AND (uid=? OR (handle=? AND ?=''))`, in.User, in.Handle, in.User).Scan(&peer, &stranger)
	if errors.Is(err, sql.ErrNoRows) || peer == uid {
		problem(w, 400, "找不到可操作的玩家。")
		return
	}
	if err != nil {
		platformFailure(w)
		return
	}
	a, b := uid, peer
	if a > b {
		a, b = b, a
	}
	var friend, blocked bool
	err = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM platform_friends WHERE a=? AND b=?),EXISTS(SELECT 1 FROM platform_blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?))`, a, b, uid, peer, peer, uid).Scan(&friend, &blocked)
	if err != nil {
		platformFailure(w)
		return
	}
	if blocked && in.Op != "unblock" && in.Op != "block" {
		problem(w, 403, "当前无法与该玩家互动。")
		return
	}
	now := time.Now().UnixMilli()
	switch in.Op {
	case "request":
		if !friend {
			_, err = tx.Exec(`INSERT OR IGNORE INTO platform_requests VALUES(?,?,?)`, uid, peer, now)
		}
	case "accept", "decline":
		var row sql.Result
		row, err = tx.Exec(`DELETE FROM platform_requests WHERE sender=? AND recipient=?`, peer, uid)
		if err == nil {
			n, _ := row.RowsAffected()
			if n == 0 {
				problem(w, 409, "好友申请已失效。")
				return
			}
		}
		if err == nil && in.Op == "accept" {
			var maxFriends int
			err = tx.QueryRow(`SELECT max((SELECT count(*) FROM platform_friends WHERE a=?1 OR b=?1),(SELECT count(*) FROM platform_friends WHERE a=?2 OR b=?2))`, uid, peer).Scan(&maxFriends)
			if maxFriends >= 300 {
				problem(w, 409, "好友人数已达上限。")
				return
			}
			if err == nil {
				_, err = tx.Exec(`INSERT OR IGNORE INTO platform_friends(a,b) VALUES(?,?)`, a, b)
			}
			if err == nil {
				_, err = tx.Exec(`DELETE FROM platform_requests WHERE sender=? AND recipient=?`, uid, peer)
			}
		}
	case "remove", "block":
		_, err = tx.Exec(`DELETE FROM platform_friends WHERE a=? AND b=?`, a, b)
		if err == nil {
			_, err = tx.Exec(`DELETE FROM platform_requests WHERE (sender=?1 AND recipient=?2) OR (sender=?2 AND recipient=?1)`, uid, peer)
		}
		if err == nil {
			_, err = tx.Exec(`DELETE FROM platform_invites WHERE (sender=?1 AND recipient=?2) OR (sender=?2 AND recipient=?1)`, uid, peer)
		}
		if err == nil && in.Op == "block" {
			_, err = tx.Exec(`INSERT OR IGNORE INTO platform_blocks VALUES(?,?)`, uid, peer)
		}
	case "unblock":
		_, err = tx.Exec(`DELETE FROM platform_blocks WHERE owner=? AND target=?`, uid, peer)
	case "note":
		if !friend || len([]rune(in.Text)) > 40 {
			problem(w, 400, "好友备注最多 40 字。")
			return
		}
		_, err = tx.Exec(`UPDATE platform_friends SET note_a=CASE WHEN a=?1 THEN ?2 ELSE note_a END,note_b=CASE WHEN b=?1 THEN ?2 ELSE note_b END WHERE a=?3 AND b=?4`, uid, in.Text, a, b)
	case "invite":
		if !friend {
			problem(w, 403, "仅可邀请好友。")
			return
		}
		code := strings.ToUpper(strings.TrimSpace(in.Code))
		var canInvite bool
		err = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM rooms,json_each(payload,'$.members') WHERE rooms.code=? AND expires>? AND key=? AND json_extract(payload,'$.phase')='lobby')`, code, now, uid).Scan(&canInvite)
		if err == nil && !canInvite {
			problem(w, 403, "请先加入准备中的房间。")
			return
		}
		if err == nil {
			_, err = tx.Exec(`INSERT INTO platform_invites VALUES(?,?,?,?) ON CONFLICT(sender,recipient,code) DO UPDATE SET created=excluded.created`, uid, peer, code, now)
		}
	case "message":
		var spectating bool
		err = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM platform_watchers w JOIN platform_matches m ON w.match_id=m.id JOIN platform_match_players mp ON mp.match_id=m.id WHERE m.state='playing' AND ((w.uid=?1 AND mp.uid=?2) OR (w.uid=?2 AND mp.uid=?1)))`, uid, peer).Scan(&spectating)
		if err != nil {
			platformFailure(w)
			return
		}
		if spectating {
			problem(w, 403, "观看这场比赛期间无法与本局选手私聊。")
			return
		}
		body := strings.TrimSpace(in.Text)
		if !friend && !stranger {
			problem(w, 403, "对方仅接受好友私聊。")
			return
		}
		if p.auth.filtered(body) || len([]rune(body)) < 1 || len([]rune(body)) > 500 || len(in.ClientID) < 1 || len(in.ClientID) > 80 {
			problem(w, 400, "私聊需 1–500 字，并附带消息编号。")
			return
		}
		_, err = tx.Exec(`INSERT OR IGNORE INTO platform_messages(sender,recipient,body,created,nonce) VALUES(?,?,?,?,?)`, uid, peer, body, now, in.ClientID)
	default:
		problem(w, 400, "未知社交操作。")
		return
	}
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]bool{"ok": true})
}

func (p *platform) socialMessages(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	rows, err := p.db.QueryContext(r.Context(), `SELECT id,sender,body,created FROM platform_messages WHERE ((sender=?1 AND recipient=?2) OR (sender=?2 AND recipient=?1)) AND created>?3 ORDER BY id DESC LIMIT 100`, uid, r.PathValue("user"), time.Now().AddDate(0, 0, -180).UnixMilli())
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	type entry struct {
		ID     int64  `json:"id"`
		Sender string `json:"sender"`
		Text   string `json:"text"`
		At     int64  `json:"at"`
	}
	messages := []entry{}
	for rows.Next() {
		var m entry
		if rows.Scan(&m.ID, &m.Sender, &m.Text, &m.At) != nil {
			platformFailure(w)
			return
		}
		messages = append(messages, m)
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"messages": messages})
}

func (p *platform) cleanSocial(ctx context.Context) {
	now := time.Now()
	_, _ = p.db.ExecContext(ctx, `DELETE FROM platform_messages WHERE created<?`, now.AddDate(0, 0, -180).UnixMilli())
	_, _ = p.db.ExecContext(ctx, `DELETE FROM platform_invites WHERE created<?`, now.AddDate(0, 0, -1).UnixMilli())
	_, _ = p.db.ExecContext(ctx, `DELETE FROM platform_join_limits WHERE window<?`, now.Unix()/60-2)
	_, _ = p.db.ExecContext(ctx, `DELETE FROM platform_pulses WHERE seen<?`, now.Add(-10*time.Minute).UnixMilli())
	_, _ = p.db.ExecContext(ctx, `DELETE FROM platform_party_invites WHERE expires<=?`, now.UnixMilli())
	_, _ = p.db.ExecContext(ctx, `DELETE FROM platform_channel_messages WHERE at<?`, now.AddDate(0,0,-180).UnixMilli())
}
