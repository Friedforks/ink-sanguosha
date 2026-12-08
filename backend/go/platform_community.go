package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

type communityReader interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

// All queries passed here provide their public field names explicitly.
func communityRows(ctx context.Context, db communityReader, query string, args ...any) ([]map[string]any, error) {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	fields, err := rows.Columns()
	if err != nil {
		return nil, err
	}
	out := []map[string]any{}
	for rows.Next() {
		values := make([]any, len(fields))
		dest := make([]any, len(fields))
		for i := range values {
			dest[i] = &values[i]
		}
		if err := rows.Scan(dest...); err != nil {
			return nil, err
		}
		row := map[string]any{}
		for i, k := range fields {
			row[k] = values[i]
		}
		out = append(out, row)
	}
	return out, rows.Err()
}
func communityText(a *accountService, v string, minLen, maxLen int) bool {
	return strings.TrimSpace(v) == v && utf8.RuneCountInString(v) >= minLen && utf8.RuneCountInString(v) <= maxLen && strings.IndexFunc(v, unicode.IsControl) < 0 && !a.filtered(v)
}
func communityError(w http.ResponseWriter, err error) {
	var e matchProblem
	if errors.As(err, &e) {
		problem(w, e.status, e.message)
	} else {
		platformFailure(w)
	}
}
func communityWeek(t time.Time) time.Time {
	d := t.UTC().Truncate(24 * time.Hour)
	return d.AddDate(0, 0, -(int(d.Weekday())+6)%7)
}

func (p *platform) communityState(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	tx, err := p.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	now := time.Now()
	out := map[string]any{"uid": uid}
	requests := []struct {
		name, query string
		args        []any
	}{
		{"guilds", `SELECT g.id,name,tag,notice,(SELECT count(*) FROM platform_guild_members m WHERE m.gid=g.id) members,coalesce((SELECT sum(won) FROM platform_growth x WHERE x.gid=g.id AND x.queue LIKE 'ranked:%' AND x.ended>=?),0) wins FROM platform_guilds g WHERE instr(lower(name||tag),lower(?))>0 ORDER BY wins DESC,name LIMIT 100`, []any{communityWeek(now).UnixMilli(), r.URL.Query().Get("q")}},
		{"myGuild", `SELECT g.id,name,tag,notice,m.role FROM platform_guild_members m JOIN platform_guilds g ON g.id=m.gid WHERE m.uid=?`, []any{uid}},
		{"members", `SELECT m.uid,a.handle,m.role,t.name title,f.id frame FROM platform_guild_members m JOIN platform_accounts a ON a.uid=m.uid LEFT JOIN platform_worn t ON t.uid=m.uid AND t.slot='title' LEFT JOIN platform_worn f ON f.uid=m.uid AND f.slot='frame' WHERE m.gid=(SELECT gid FROM platform_guild_members WHERE uid=?) ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END,joined`, []any{uid}},
		{"party", `SELECT p.id,p.leader,p.size FROM platform_parties p JOIN platform_party_members m ON m.party=p.id WHERE m.uid=?`, []any{uid}},
		{"teammates", `SELECT m.uid,a.handle FROM platform_party_members m JOIN platform_accounts a ON a.uid=m.uid WHERE m.party=(SELECT party FROM platform_party_members WHERE uid=?) ORDER BY m.idleSince`, []any{uid}},
		{"invites", `SELECT i.party,p.size,a.handle FROM platform_party_invites i JOIN platform_parties p ON p.id=i.party JOIN platform_accounts a ON a.uid=p.leader WHERE i.target=? AND i.expires>? AND NOT EXISTS(SELECT 1 FROM platform_blocks WHERE (owner=? AND target=p.leader) OR (target=? AND owner=p.leader)) ORDER BY i.expires DESC LIMIT 50`, []any{uid, now.UnixMilli(), uid, uid}},
		{"scrims", `SELECT s.code FROM platform_guild_rooms s JOIN rooms r ON r.code=s.code JOIN platform_guild_members m ON m.gid=s.gid WHERE m.uid=? AND r.expires>? AND json_extract(r.payload,'$.phase')='lobby'`, []any{uid, now.UnixMilli()}},
	}
	for _, q := range requests {
		rows, e := communityRows(ctx, tx, q.query, q.args...)
		if e != nil {
			platformFailure(w)
			return
		}
		out[q.name] = rows
	}
	if tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, out)
}

type communityCommand struct {
	Action, Guild, Name, Tag, Text, Target, Party, Room string
	Size                                                int
}

func (p *platform) communityChange(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	var in communityCommand
	if !platformInput(w, r, &in) {
		return
	}
	kind := "account"
	if in.Action == "guild.create" || in.Action == "guild.notice" || in.Action == "party.invite" {
		kind = "mute"
	}
	banned, err := p.sanctioned(r, uid, kind)
	if err != nil {
		platformFailure(w)
		return
	}
	if banned {
		problem(w, 403, "账号当前受限。")
		return
	}
	ctx := r.Context()
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	if strings.HasPrefix(in.Action, "guild.") {
		err = p.guildAction(ctx, tx, uid, in)
	} else {
		err = p.partyAction(ctx, tx, uid, in)
	}
	if err != nil {
		communityError(w, err)
		return
	}
	if tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]bool{"ok": true})
}
func queryFlag(tx *sql.Tx, query string, args ...any) (bool, error) {
	var b bool
	err := tx.QueryRow(query, args...).Scan(&b)
	return b, err
}

func (p *platform) guildAction(ctx context.Context, tx *sql.Tx, uid string, in communityCommand) error {
	var id, role string
	err := tx.QueryRowContext(ctx, "SELECT gid,role FROM platform_guild_members WHERE uid=?", uid).Scan(&id, &role)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	now := time.Now().UnixMilli()
	switch in.Action {
	case "guild.create", "guild.join":
		if id != "" {
			return matchProblem{409, "请先退出当前军团。"}
		}
		if in.Action == "guild.create" {
			if !communityText(p.auth, in.Name, 2, 16) || !communityText(p.auth, in.Tag, 2, 4) {
				return matchProblem{400, "军团名需 2–16 字，简称需 2–4 字。"}
			}
			var games int
			if err = tx.QueryRowContext(ctx, "SELECT count(*) FROM platform_growth WHERE uid=? AND xp>0", uid).Scan(&games); err != nil {
				return err
			}
			if games < 5 {
				return matchProblem{403, "完成 5 场全真人对局后可以创建军团。"}
			}
			used, e := queryFlag(tx, "SELECT EXISTS(SELECT 1 FROM platform_guilds WHERE name=? OR tag=?)", in.Name, in.Tag)
			if e != nil {
				return e
			}
			if used {
				return matchProblem{409, "军团名或简称已被使用。"}
			}
			id = rand.Text()
			role = "owner"
			if _, err = tx.ExecContext(ctx, "INSERT INTO platform_guilds(id,name,tag,created) VALUES(?,?,?,?)", id, in.Name, in.Tag, now); err != nil {
				return err
			}
		} else {
			id = in.Guild
			role = "member"
			open, e := queryFlag(tx, `SELECT EXISTS(SELECT 1 FROM platform_guilds WHERE id=? AND (SELECT count(*) FROM platform_guild_members WHERE gid=?)<50)`, id, id)
			if e != nil {
				return e
			}
			if !open {
				return matchProblem{409, "军团不存在或已满员。"}
			}
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO platform_guild_members VALUES(?,?,?,?)", uid, id, role, now)
	case "guild.leave":
		if id == "" {
			return matchProblem{404, "尚未加入军团。"}
		}
		var other bool
		other, err = queryFlag(tx, "SELECT EXISTS(SELECT 1 FROM platform_guild_members WHERE gid=? AND uid!=?)", id, uid)
		if err != nil {
			return err
		}
		if role == "owner" && other {
			return matchProblem{409, "请先转让军团长。"}
		}
		if role == "owner" {
			_, err = tx.ExecContext(ctx, "DELETE FROM platform_guilds WHERE id=?", id)
		} else {
			_, err = tx.ExecContext(ctx, "DELETE FROM platform_guild_members WHERE uid=?", uid)
		}
	case "guild.notice", "guild.promote", "guild.demote", "guild.transfer", "guild.kick":
		if role != "owner" && !(role == "officer" && (in.Action == "guild.notice" || in.Action == "guild.kick")) {
			return matchProblem{403, "需要军团管理权限。"}
		}
		if in.Action == "guild.notice" {
			if !communityText(p.auth, in.Text, 0, 200) {
				return matchProblem{400, "公告最多 200 字。"}
			}
			_, err = tx.ExecContext(ctx, "UPDATE platform_guilds SET notice=? WHERE id=?", in.Text, id)
			return err
		}
		var targetRole string
		err = tx.QueryRowContext(ctx, "SELECT role FROM platform_guild_members WHERE gid=? AND uid=?", id, in.Target).Scan(&targetRole)
		if errors.Is(err, sql.ErrNoRows) {
			return matchProblem{404, "成员不存在。"}
		}
		if err != nil {
			return err
		}
		if targetRole == "owner" || role == "officer" && targetRole != "member" {
			return matchProblem{403, "无权变更该成员。"}
		}
		if in.Action == "guild.kick" {
			_, err = tx.ExecContext(ctx, "DELETE FROM platform_guild_members WHERE uid=?", in.Target)
			return err
		}
		next := "officer"
		if in.Action == "guild.demote" {
			next = "member"
		}
		if in.Action == "guild.transfer" {
			if _, err = tx.ExecContext(ctx, "UPDATE platform_guild_members SET role='officer' WHERE uid=?", uid); err != nil {
				return err
			}
			next = "owner"
		}
		_, err = tx.ExecContext(ctx, "UPDATE platform_guild_members SET role=? WHERE uid=?", next, in.Target)
	case "guild.scrim":
		code := strings.ToUpper(strings.TrimSpace(in.Room))
		if id == "" || !roomCode.MatchString(code) {
			return matchProblem{400, "请先加入军团并输入自己的自定义房号。"}
		}
		allowed, e := queryFlag(tx, `SELECT EXISTS(SELECT 1 FROM rooms WHERE code=? AND expires>? AND json_extract(payload,'$.phase')='lobby' AND json_extract(payload,'$.host')=? AND json_extract(payload,'$.platformMatchId') IS NULL AND NOT EXISTS(SELECT 1 FROM json_each(payload,'$.seats') s WHERE json_extract(s.value,'$.kind')='human' AND NOT EXISTS(SELECT 1 FROM platform_guild_members m WHERE m.gid=? AND m.uid=json_extract(s.value,'$.owner'))))`, code, now, uid, id)
		if e != nil {
			return e
		}
		if !allowed {
			return matchProblem{403, "仅房主可将全员同军团的自定义准备房标为内战。"}
		}
		_, err = tx.ExecContext(ctx, "INSERT OR REPLACE INTO platform_guild_rooms VALUES(?,?)", code, id)
	default:
		return matchProblem{400, "未知军团操作。"}
	}
	return err
}

func (p *platform) partyAction(ctx context.Context, tx *sql.Tx, uid string, in communityCommand) error {
	var id, leader string
	var size int
	err := tx.QueryRowContext(ctx, "SELECT id,leader,size FROM platform_party_members m JOIN platform_parties p ON p.id=m.party WHERE uid=?", uid).Scan(&id, &leader, &size)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if in.Action == "party.decline" {
		_, err = tx.ExecContext(ctx, "DELETE FROM platform_party_invites WHERE target=? AND party=?", uid, in.Party)
		return err
	}
	targetParty := id
	if in.Action == "party.accept" {
		targetParty = in.Party
	}
	busy, e := queryFlag(tx, `SELECT EXISTS(SELECT 1 FROM platform_tickets WHERE uid=? OR uid IN(SELECT uid FROM platform_party_members WHERE party=?))`, uid, targetParty)
	if e != nil {
		return e
	}
	if busy {
		return matchProblem{409, "请先离开排队或待确认的对局。"}
	}
	now := time.Now()
	switch in.Action {
	case "party.create":
		if id != "" {
			return matchProblem{409, "你已经在队伍中。"}
		}
		if in.Size != 2 && in.Size != 3 {
			return matchProblem{400, "队伍容量可以为 2 或 3。"}
		}
		id = rand.Text()
		if _, err = tx.ExecContext(ctx, "INSERT INTO platform_parties VALUES(?,?,?)", id, uid, in.Size); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO platform_party_members VALUES(?,?,?)", uid, id, now.UnixMilli())
	case "party.invite":
		if leader != uid {
			return matchProblem{403, "只有队长可以邀请。"}
		}
		var peer string
		err = tx.QueryRowContext(ctx, `SELECT uid FROM platform_accounts a WHERE (uid=? OR handle=?) AND deleted=0 AND EXISTS(SELECT 1 FROM platform_friends WHERE a=min(?,a.uid) AND b=max(?,a.uid)) AND NOT EXISTS(SELECT 1 FROM platform_blocks WHERE (owner=? AND target=a.uid) OR (target=? AND owner=a.uid)) AND NOT EXISTS(SELECT 1 FROM platform_party_members WHERE uid=a.uid)`, in.Target, in.Target, uid, uid, uid, uid).Scan(&peer)
		if errors.Is(err, sql.ErrNoRows) {
			return matchProblem{404, "可邀请的好友不存在。"}
		}
		if err != nil {
			return err
		}
		full, e := queryFlag(tx, "SELECT count(*)>=? FROM platform_party_members WHERE party=?", size, id)
		if e != nil {
			return e
		}
		if full {
			return matchProblem{409, "队伍已满。"}
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO platform_party_invites VALUES(?,?,?) ON CONFLICT(party,target) DO UPDATE SET expires=excluded.expires", id, peer, now.Add(10*time.Minute).UnixMilli())
	case "party.accept":
		if id != "" {
			return matchProblem{409, "请先退出当前队伍。"}
		}
		valid, e := queryFlag(tx, `SELECT EXISTS(SELECT 1 FROM platform_party_invites i JOIN platform_parties p ON p.id=i.party WHERE i.party=? AND i.target=? AND i.expires>? AND (SELECT count(*) FROM platform_party_members m WHERE m.party=p.id)<p.size AND EXISTS(SELECT 1 FROM platform_friends WHERE a=min(?,p.leader) AND b=max(?,p.leader)) AND NOT EXISTS(SELECT 1 FROM platform_blocks WHERE (owner=? AND target=p.leader) OR (target=? AND owner=p.leader)))`, in.Party, uid, now.UnixMilli(), uid, uid, uid, uid)
		if e != nil {
			return e
		}
		if !valid {
			return matchProblem{409, "邀请失效或队伍已满。"}
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO platform_party_members VALUES(?,?,?)", uid, in.Party, now.UnixMilli()); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "DELETE FROM platform_party_invites WHERE target=?", uid)
	case "party.leave":
		if id == "" {
			return matchProblem{404, "尚未组队。"}
		}
		if leader == uid {
			_, err = tx.ExecContext(ctx, "DELETE FROM platform_parties WHERE id=?", id)
		} else {
			_, err = tx.ExecContext(ctx, "DELETE FROM platform_party_members WHERE uid=?", uid)
		}
	default:
		return matchProblem{400, "未知队伍操作。"}
	}
	return err
}
