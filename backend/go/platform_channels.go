package main

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"
)

func communityChannel(tx *sql.Tx, uid, kind, room string) (key string, since int64, err error) {
	switch kind {
	case "guild":
		err = tx.QueryRow("SELECT 'guild:'||gid,joined FROM platform_guild_members WHERE uid=?", uid).Scan(&key, &since)
	case "party":
		err = tx.QueryRow("SELECT 'party:'||party,idleSince FROM platform_party_members WHERE uid=?", uid).Scan(&key, &since)
	case "team":
		room = strings.ToUpper(strings.TrimSpace(room))
		if !roomCode.MatchString(room) {
			return "", 0, matchProblem{400, "请输入有效的对局房号。"}
		}
		var role string
		var match int
		err = tx.QueryRow(`SELECT json_extract(pl.value,'$.role'),coalesce(json_extract(payload,'$.matchNumber'),1) FROM rooms,json_each(payload,'$.seats') s JOIN json_each(payload,'$.game.players') pl ON pl.key=s.key WHERE code=? AND expires>? AND json_extract(payload,'$.phase')='playing' AND json_extract(payload,'$.mode') IN ('team2v2','team3v3') AND json_extract(s.value,'$.kind')='human' AND json_extract(s.value,'$.owner')=? AND json_extract(pl.value,'$.alive')=1 AND json_extract(pl.value,'$.role') IN ('暖色','冷色') LIMIT 1`, room, time.Now().UnixMilli(), uid).Scan(&role, &match)
		if err == nil {
			_, err = tx.Exec("INSERT OR IGNORE INTO platform_incarnations VALUES(?,lower(hex(randomblob(16))))", room)
			if err == nil {
				err = tx.QueryRow("SELECT 'team:'||id||':'||?||':'||? FROM platform_incarnations WHERE code=?", match, role, room).Scan(&key)
			}
		}
	default:
		return "", 0, matchProblem{400, "未知频道。"}
	}
	if errors.Is(err, sql.ErrNoRows) {
		return "", 0, matchProblem{403, "你不在该频道。"}
	}
	return
}
func (p *platform) channel(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in struct{ Text, Nonce string }
	if r.Method == "POST" {
		if !platformInput(w, r, &in) {
			return
		}
		if !communityText(p.auth, in.Text, 1, 200) || len(in.Nonce) < 8 || len(in.Nonce) > 80 {
			problem(w, 400, "消息需 1–200 字并带发送标识。")
			return
		}
		banned, err := p.sanctioned(r, uid, "mute")
		if err != nil {
			platformFailure(w)
			return
		}
		if banned {
			problem(w, 403, "账号当前受发言限制。")
			return
		}
	}
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	q := r.URL.Query()
	channel, since, err := communityChannel(tx, uid, q.Get("kind"), q.Get("room"))
	if err != nil {
		communityError(w, err)
		return
	}
	if r.Method == "POST" {
		now := time.Now()
		var existing string
		e := tx.QueryRow("SELECT body FROM platform_channel_messages WHERE channel=? AND uid=? AND nonce=?", channel, uid, in.Nonce).Scan(&existing)
		if e == nil && existing != in.Text {
			problem(w, 409, "同一发送标识已用于其他消息。")
			return
		}
		if e != nil {
			if !errors.Is(e, sql.ErrNoRows) {
				platformFailure(w)
				return
			}
			congested, e := queryFlag(tx, "SELECT count(*)>=12 FROM platform_channel_messages WHERE uid=? AND at>?", uid, now.Add(-time.Minute).UnixMilli())
			if e != nil {
				platformFailure(w)
				return
			}
			if congested {
				problem(w, 429, "发言太快，请稍后再试。")
				return
			}
			if _, err = tx.ExecContext(ctx, "INSERT INTO platform_channel_messages(channel,uid,nonce,body,at) VALUES(?,?,?,?,?)", channel, uid, in.Nonce, in.Text, now.UnixMilli()); err != nil {
				platformFailure(w)
				return
			}
		}
	}
	list, err := communityRows(ctx, tx, `SELECT * FROM (SELECT c.id,c.uid,a.handle,c.body,c.at FROM platform_channel_messages c JOIN platform_accounts a ON a.uid=c.uid WHERE channel=? AND at>=? AND a.deleted=0 AND NOT EXISTS(SELECT 1 FROM platform_blocks WHERE (owner=? AND target=c.uid) OR (target=? AND owner=c.uid)) ORDER BY c.id DESC LIMIT 80) ORDER BY id`, channel, since, uid, uid)
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"messages": list})
}
