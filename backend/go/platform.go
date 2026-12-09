package main

import (
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

type platform struct {
	audience     audienceCache
	matchChanged func(string)
	db           *sql.DB
	rules        *bridge
	hub          *roomHub
	ctx          context.Context
	auth         *accountService
	policyMu     sync.RWMutex
}

func (s *service) playerUID(r *http.Request) (string, bool) {
	if s.platform == nil {
		return cookieID(r)
	}
	return s.platform.gameUID(r)
}

func platformJSON(w http.ResponseWriter, data any) {
	noCache(w)
	_ = json.NewEncoder(w).Encode(data)
}

func platformInput(w http.ResponseWriter, r *http.Request, value any) bool {
	if !sameOrigin(r) {
		problem(w, 403, "请求来源无效。")
		return false
	}
	if strings.TrimSpace(strings.Split(r.Header.Get("Content-Type"), ";")[0]) != "application/json" {
		problem(w, 415, "需要 JSON 请求。")
		return false
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384))
	decoder.DisallowUnknownFields()
	if decoder.Decode(value) != nil || decoder.Decode(new(any)) != io.EOF {
		problem(w, 400, "请求数据格式有误。")
		return false
	}
	return true
}
func (p *platform) member(w http.ResponseWriter, r *http.Request) (string, bool) {
	uid, ok := p.accountUID(r)
	if !ok {
		problem(w, 401, "请先登录账号。")
	}
	return uid, ok
}
func platformFailure(w http.ResponseWriter) { problem(w, 503, "平台暂时无法处理请求。") }

func (p *platform) routes(mux *http.ServeMux) error {
	if err := p.accountsRoutes(mux); err != nil {
		return err
	}
	if _, err := p.db.Exec(`CREATE TABLE IF NOT EXISTS platform_rooms(code TEXT PRIMARY KEY REFERENCES rooms(code) ON DELETE CASCADE,listed INTEGER NOT NULL,access TEXT NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL);
	CREATE TABLE IF NOT EXISTS platform_friends(a TEXT NOT NULL,b TEXT NOT NULL,note_a TEXT NOT NULL DEFAULT '',note_b TEXT NOT NULL DEFAULT '',PRIMARY KEY(a,b),CHECK(a<b));
	CREATE TABLE IF NOT EXISTS platform_blocks(owner TEXT NOT NULL,target TEXT NOT NULL,PRIMARY KEY(owner,target));
	CREATE TABLE IF NOT EXISTS platform_join_limits(ip TEXT PRIMARY KEY,window INTEGER NOT NULL,attempts INTEGER NOT NULL);`); err != nil {
		return err
	}
	mux.HandleFunc("GET /api/lobby/rooms", p.listRooms)
	mux.HandleFunc("GET /api/lobby/rooms/{code}", p.roomPolicy)
	mux.HandleFunc("PUT /api/lobby/rooms/{code}", p.roomPolicy)
	if err := p.socialRoutes(mux); err != nil {
		return err
	}
	if err := p.opsRoutes(mux); err != nil {
		return err
	}
	if err := p.practiceRoutes(mux); err != nil {
		return err
	}
	if err := p.replayRoutes(mux); err != nil {
		return err
	}
	if err := p.matchRoutes(mux); err != nil {
		return err
	}
	if err := p.balanceRoutes(mux); err != nil {
		return err
	}
	if err := p.watchRoutes(mux); err != nil {
		return err
	}
	if err := p.tournamentRoutes(mux); err != nil {
		return err
	}
	if err := p.communityRoutes(mux); err != nil {
		return err
	}
	if err := p.presenceRoutes(mux); err != nil {
		return err
	}
	go func() {
		mailTick := time.NewTicker(30 * time.Second)
		defer mailTick.Stop()
		t := time.NewTicker(time.Hour)
		defer t.Stop()
		for {
			select {
			case <-p.ctx.Done():
				return
			case <-mailTick.C:
				_ = p.deliverNotices(p.ctx, time.Now())
			case <-t.C:
				_ = p.collectHeroStats(p.ctx, 128)
				p.cleanSocial(p.ctx)
				_, _ = p.db.ExecContext(p.ctx, "DELETE FROM platform_audience WHERE at<?", time.Now().Add(-24*time.Hour).UnixMilli())
				_, _ = p.db.ExecContext(p.ctx, "DELETE FROM platform_watchers WHERE seen<? AND NOT EXISTS(SELECT 1 FROM platform_matches m WHERE m.id=platform_watchers.match_id AND m.state='playing')", time.Now().Add(-24*time.Hour).UnixMilli())
				p.pruneArchives(p.ctx)
			}
		}
	}()
	return nil
}

type roomPolicyInput struct {
	Listed   bool   `json:"listed"`
	Access   string `json:"access"`
	Password string `json:"password"`
}

func passwordHash(password, salt string) string {
	digest, _ := pbkdf2.Key(sha256.New, password, []byte(salt), 210000, 32)
	return hex.EncodeToString(digest)
}

type createdRoomPolicy struct {
	Listed bool
	Access string
	Salt   string
	Hash   string
}

// parseCreatePolicy reads the optional tavern visibility fields from a create command.
// New rooms are public by default so they appear in the tavern while seats are open.
func (p *platform) parseCreatePolicy(r *http.Request, raw []byte) (createdRoomPolicy, int, string) {
	var in struct {
		Listed   *bool  `json:"listed"`
		Access   string `json:"access"`
		Password string `json:"password"`
	}
	if json.Unmarshal(raw, &in) != nil {
		return createdRoomPolicy{}, 400, "请求格式错误。"
	}
	policy := createdRoomPolicy{Listed: true, Access: "code"}
	if in.Listed != nil {
		policy.Listed = *in.Listed
	}
	if in.Access != "" {
		policy.Access = in.Access
	}
	switch policy.Access {
	case "code":
	case "password":
		if len([]rune(in.Password)) < 4 || len(in.Password) > 128 {
			return createdRoomPolicy{}, 400, "房间密码需至少 4 个字符且不超过 128 字节。"
		}
		policy.Salt = rand.Text()
		policy.Hash = passwordHash(in.Password, policy.Salt)
	case "friends":
		if _, ok := p.accountUID(r); !ok {
			return createdRoomPolicy{}, 401, "好友房需要先登录。"
		}
	default:
		return createdRoomPolicy{}, 400, "未知的准入条件。"
	}
	return policy, 0, ""
}

func (p *platform) saveCreatedRoomPolicy(ctx context.Context, body []byte, policy createdRoomPolicy) {
	var created struct {
		Room struct {
			Code string `json:"code"`
		} `json:"room"`
	}
	if json.Unmarshal(body, &created) != nil || !roomCode.MatchString(created.Room.Code) {
		return
	}
	p.policyMu.Lock()
	defer p.policyMu.Unlock()
	if _, err := p.db.ExecContext(ctx, `INSERT INTO platform_rooms(code,listed,access,salt,hash) VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET listed=excluded.listed,access=excluded.access,salt=excluded.salt,hash=excluded.hash`, created.Room.Code, policy.Listed, policy.Access, policy.Salt, policy.Hash); err != nil {
		log.Printf("save created room policy %s: %v", created.Room.Code, err)
	}
}

func (p *platform) roomPolicy(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.gameUID(r)
	if !ok {
		problem(w, 403, "请先加入房间。")
		return
	}
	code := strings.ToUpper(r.PathValue("code"))
	if !roomCode.MatchString(code) {
		problem(w, 400, "房号无效。")
		return
	}
	if status, msg := p.matchAccess(r.Context(), uid, code, "policy"); status != 0 {
		problem(w, status, msg)
		return
	}
	var in roomPolicyInput
	if r.Method == "PUT" && !platformInput(w, r, &in) {
		return
	}
	p.policyMu.Lock()
	defer p.policyMu.Unlock()
	var old roomPolicyInput
	var salt, hash, host string
	err := p.db.QueryRowContext(r.Context(), `SELECT json_extract(payload,'$.host'),coalesce(listed,0),coalesce(access,'code'),coalesce(salt,''),coalesce(hash,'') FROM rooms LEFT JOIN platform_rooms USING(code) WHERE code=? AND expires>? AND json_extract(payload,'$.phase')!='closed'`, code, time.Now().UnixMilli()).Scan(&host, &old.Listed, &old.Access, &salt, &hash)
	if errors.Is(err, sql.ErrNoRows) {
		problem(w, 404, "房间已关闭或过期。")
		return
	}
	if err != nil {
		platformFailure(w)
		return
	}
	if uid != host {
		problem(w, 403, "只有房主可以设置准入条件。")
		return
	}
	if r.Method == "GET" {
		platformJSON(w, map[string]any{"listed": old.Listed, "access": old.Access})
		return
	}
	switch in.Access {
	case "friends":
		if _, ok := p.accountUID(r); !ok {
			problem(w, 401, "好友房需要先登录。")
			return
		}
	case "password":
		if in.Password != "" {
			if len([]rune(in.Password)) < 4 || len(in.Password) > 128 {
				problem(w, 400, "房间密码需至少 4 个字符且不超过 128 字节。")
				return
			}
			salt = rand.Text()
			hash = passwordHash(in.Password, salt)
		} else if old.Access != "password" {
			problem(w, 400, "请输入房间密码。")
			return
		}
	case "code":
	default:
		problem(w, 400, "未知的准入条件。")
		return
	}
	if in.Access != "password" {
		salt = ""
		hash = ""
	}
	_, err = p.db.ExecContext(r.Context(), `INSERT INTO platform_rooms(code,listed,access,salt,hash) VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET listed=excluded.listed,access=excluded.access,salt=excluded.salt,hash=excluded.hash`, code, in.Listed, in.Access, salt, hash)
	if err != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"listed": in.Listed, "access": in.Access})
}

func (p *platform) allowCommand(r *http.Request, uid string, raw []byte) (func(), int, string) {
	noop := func() {}
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil {
		return noop, 400, "请求格式错误。"
	}
	var op, rawCode, password string
	if json.Unmarshal(fields["op"], &op) != nil {
		return noop, 400, "请求格式错误。"
	}
	if p.auth != nil {
		field := ""
		switch op {
		case "chat", "teamChat":
			field = "text"
		case "create", "join", "seat":
			field = "name"
		}
		if field != "" {
			var v string
			_ = json.Unmarshal(fields[field], &v)
			if p.auth.filtered(v) {
				return noop, 400, "请调整昵称或发言内容。"
			}
		}
	}
	kind := "account"
	if op == "chat" || op == "emote" {
		kind = "mute"
	}
	banned, err := p.sanctioned(r, uid, kind)
	if err != nil {
		return noop, 503, "暂时无法验证账号状态。"
	}
	if banned {
		return noop, 403, "当前账号受对局或发言限制。"
	}
	if op == "create" {
		on, e := p.maintenance(r.Context())
		if e != nil {
			return noop, 503, "暂时无法创建房间。"
		}
		if on {
			return noop, 503, "维护期间暂停新开房间，进行中的牌局可以继续。"
		}
		return noop, 0, ""
	}
	if json.Unmarshal(fields["code"], &rawCode) != nil {
		return noop, 400, "房号无效。"
	}
	code := strings.ToUpper(strings.TrimSpace(rawCode))
	if !roomCode.MatchString(code) {
		return noop, 400, "房号无效。"
	}
	if status, why := p.matchAccess(r.Context(), uid, code, op); status != 0 {
		return noop, status, why
	}
	if op != "join" {
		return noop, 0, ""
	}
	var guildOnly bool
	if err := p.db.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM platform_guild_rooms s WHERE s.code=? AND NOT EXISTS(SELECT 1 FROM platform_guild_members m WHERE m.gid=s.gid AND m.uid=?))`, code, uid).Scan(&guildOnly); err != nil {
		return noop, 503, "暂时无法验证军团房间。"
	}
	if guildOnly {
		return noop, 403, "此房间仅供同军团成员内战。"
	}
	_ = json.Unmarshal(fields["password"], &password)
	p.policyMu.RLock()
	denied := func(status int, why string) (func(), int, string) { p.policyMu.RUnlock(); return noop, status, why }
	var access, salt, hash, host string
	var member bool
	err = p.db.QueryRowContext(r.Context(), `SELECT access,salt,hash,json_extract(payload,'$.host'),EXISTS(SELECT 1 FROM json_each(payload,'$.members') WHERE key=?) FROM platform_rooms JOIN rooms USING(code) WHERE code=?`, uid, code).Scan(&access, &salt, &hash, &host, &member)
	if errors.Is(err, sql.ErrNoRows) {
		return p.policyMu.RUnlock, 0, ""
	}
	if err != nil {
		return denied(503, "暂时无法验证房间准入条件。")
	}
	if member {
		return p.policyMu.RUnlock, 0, ""
	}
	if access == "friends" {
		var permitted bool
		if err = p.db.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM platform_friends WHERE a=min(?,?) AND b=max(?,?))`, uid, host, uid, host).Scan(&permitted); err != nil {
			return denied(503, "暂时无法验证好友关系。")
		}
		if !permitted {
			return denied(403, "仅房主的好友可加入。")
		}
	}
	if access == "password" {
		if password == "" {
			return denied(403, "请输入房间密码。")
		}
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		var attempts int
		bucket := time.Now().Unix() / 60
		err = p.db.QueryRowContext(r.Context(), `INSERT INTO platform_join_limits VALUES(?,?,1) ON CONFLICT(ip) DO UPDATE SET attempts=CASE WHEN window=excluded.window THEN min(attempts+1,21) ELSE 1 END,window=excluded.window RETURNING attempts`, userDigest(ip), bucket).Scan(&attempts)
		if err != nil {
			return denied(503, "暂时无法验证房间密码。")
		}
		if attempts > 20 {
			return denied(429, "尝试次数过多，请稍后再试。")
		}
		if len(password) > 128 || subtle.ConstantTimeCompare([]byte(passwordHash(password, salt)), []byte(hash)) != 1 {
			return denied(403, "房间密码有误。")
		}
	}
	return p.policyMu.RUnlock, 0, ""
}

func (p *platform) listRooms(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	rows, err := p.db.QueryContext(r.Context(), `WITH visible AS (SELECT code,access,coalesce(json_extract(payload,'$.mode'),'identity') mode,json_extract(payload,'$.size') size,(SELECT count(*) FROM json_each(payload,'$.seats') WHERE json_extract(value,'$.kind')!='empty') used,(SELECT value FROM json_each(payload,'$.members') WHERE key=json_extract(payload,'$.host')) host,coalesce(json_extract(payload,'$.ruleset'),'standard') rules,expires FROM platform_rooms JOIN rooms USING(code) WHERE listed=1 AND expires>?1 AND json_extract(payload,'$.phase')='lobby') SELECT code,access,mode,size,used,host,rules FROM visible WHERE (?2='' OR mode=?2) AND (?3='' OR rules=?3) AND (?4!='1' OR used<size) AND (?5='' OR access=?5) AND (?6='' OR size=CAST(?6 AS INTEGER)) ORDER BY expires DESC LIMIT 200`, time.Now().UnixMilli(), q.Get("mode"), q.Get("ruleset"), q.Get("open"), q.Get("access"), q.Get("size"))
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var code, access, mode, host, rules string
		var size, used int
		if rows.Scan(&code, &access, &mode, &size, &used, &host, &rules) != nil {
			platformFailure(w)
			return
		}
		list = append(list, map[string]any{"code": code, "access": access, "mode": mode, "size": size, "occupied": used, "host": host, "ruleset": rules})
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"rooms": list})
}
