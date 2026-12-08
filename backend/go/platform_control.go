package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"
)

const controlSchema = `
CREATE TABLE IF NOT EXISTS platform_flags(name TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS platform_mail(id INTEGER PRIMARY KEY,uid TEXT NOT NULL,body TEXT NOT NULL,at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS platform_mail_uid ON platform_mail(uid,id);
CREATE TABLE IF NOT EXISTS platform_admin_limits(uid TEXT PRIMARY KEY,window INTEGER NOT NULL,failures INTEGER NOT NULL);
`

const activeMaintenance = "EXISTS(SELECT 1 FROM platform_flags WHERE name='maintenance' AND value='on')"

func (p *platform) maintenance(ctx context.Context) (bool, error) {
	var on bool
	err := p.db.QueryRowContext(ctx, "SELECT "+activeMaintenance).Scan(&on)
	return on, err
}

func (p *platform) manage(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	if !p.moderator(r, uid) {
		problem(w, 403, "需要管理员授权。")
		return
	}
	if r.Method == "GET" {
		var waiting, playing, reported int
		var on bool
		err := p.db.QueryRowContext(r.Context(), `SELECT (SELECT count(*) FROM platform_tickets WHERE match_id IS NULL),(SELECT count(*) FROM platform_matches WHERE state='playing'),(SELECT count(*) FROM platform_reports WHERE state='open'),EXISTS(SELECT 1 FROM platform_flags WHERE name='maintenance' AND value='on')`).Scan(&waiting, &playing, &reported, &on)
		if err != nil {
			platformFailure(w)
			return
		}
		platformJSON(w, map[string]any{"queued": waiting, "matches": playing, "reports": reported, "maintenance": on})
		return
	}
	var in struct {
		Action, Handle, Text string
		Enabled              bool
	}
	if !platformInput(w, r, &in) {
		return
	}
	in.Text = strings.TrimSpace(in.Text)
	if len([]rune(in.Text)) > 2000 {
		problem(w, 400, "内容过长。")
		return
	}
	tx, err := p.db.BeginTx(r.Context(), nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	target := in.Handle
	if in.Action == "signout" || in.Action == "rename" || in.Action == "mail" && in.Handle != "" {
		err = tx.QueryRow("SELECT uid FROM platform_accounts WHERE handle=? AND deleted=0", in.Handle).Scan(&target)
		if errors.Is(err, sql.ErrNoRows) {
			problem(w, 404, "玩家不存在。")
			return
		}
		if err != nil {
			platformFailure(w)
			return
		}
	}
	now := time.Now().UnixMilli()
	switch in.Action {
	case "mail":
		if in.Text == "" {
			problem(w, 400, "请填写站内信。")
			return
		}
		if target == "" {
			target = "*"
		}
		_, err = tx.Exec("INSERT INTO platform_mail(uid,body,at) VALUES(?,?,?)", target, in.Text, now)
	case "filter":
		target = "word-filter"
		_, err = tx.Exec("INSERT INTO platform_flags VALUES('words',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", in.Text)
	case "maintenance":
		value := "off"
		if in.Enabled {
			value = "on"
		}
		target = value
		_, err = tx.Exec("INSERT INTO platform_flags VALUES('maintenance',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", value)
	case "signout":
		_, err = tx.Exec("DELETE FROM platform_sessions WHERE uid=?", target)
	case "rename":
		if !p.auth.handle(in.Text) {
			problem(w, 400, "昵称不可用。")
			return
		}
		res, e := tx.Exec("UPDATE OR IGNORE platform_accounts SET handle=?,renamed=? WHERE uid=?", in.Text, time.Now().Unix(), target)
		if e == nil {
			if n, _ := res.RowsAffected(); n != 1 {
				problem(w, 409, "昵称已被占用。")
				return
			}
		}
		err = e
	default:
		problem(w, 400, "未知管理操作。")
		return
	}
	if err == nil {
		_, err = tx.Exec("INSERT INTO platform_audit(actor,action,target,at) VALUES(?,?,?,?)", uid, in.Action, target, now)
	}
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	if in.Action == "filter" {
		p.reloadWords()
	}
	platformJSON(w, map[string]bool{"ok": true})
}
func (p *platform) mailInbox(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	rows, err := p.db.QueryContext(r.Context(), `SELECT body,at FROM (
 SELECT body,at FROM platform_mail WHERE uid=?1 OR uid='*'
 UNION ALL SELECT '好友申请 · '||a.handle,pr.created FROM platform_requests pr JOIN platform_accounts a ON a.uid=pr.sender WHERE pr.recipient=?1 AND a.deleted=0
 UNION ALL SELECT a.handle||' 邀请你加入房间 '||i.code,i.created FROM platform_invites i JOIN platform_accounts a ON a.uid=i.sender JOIN rooms r ON r.code=i.code WHERE i.recipient=?1 AND r.expires>?2 AND json_extract(r.payload,'$.phase')='lobby' AND i.created>?2-86400000
 UNION ALL SELECT '已报名赛事 · '||t.name||' · '||t.state,t.created FROM platform_event_entries e JOIN platform_tournaments t ON t.id=e.event WHERE e.uid=?1 AND t.state IN('registering','checkin','running')
 ) ORDER BY at DESC LIMIT 100`, uid, time.Now().UnixMilli())
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var body string
		var at int64
		if rows.Scan(&body, &at) != nil {
			platformFailure(w)
			return
		}
		list = append(list, map[string]any{"text": body, "at": at})
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, list)
}

func (p *platform) reloadWords() {
	p.policyMu.Lock()
	defer p.policyMu.Unlock()
	var extra string
	err := p.db.QueryRow("SELECT value FROM platform_flags WHERE name='words'").Scan(&extra)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return
	}
	words := append([]string{}, p.auth.words...)
	p.auth.filter.Store(compileWords(append(words, strings.Fields(extra)...)))
}
