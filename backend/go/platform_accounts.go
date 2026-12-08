package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/mail"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

type accountService struct {
	filter  atomic.Pointer[wordFilter]
	db      *sql.DB
	key     []byte
	clock   func() time.Time
	mail    func(context.Context, string, string, string) error
	captcha func(context.Context, string, string) bool
	siteKey string
	blocked map[string]bool
	words   []string
	hashes  chan struct{}
}
type accountErr struct {
	status int
	msg    string
}

func (e accountErr) Error() string { return e.msg }
func invalid(msg string) error     { return accountErr{400, msg} }
func denied() error                { return accountErr{401, "请先登录，或重新登录已到期的会话。"} }
func accountReply(w http.ResponseWriter, v any, err error) {
	if err != nil {
		var e accountErr
		if errors.As(err, &e) {
			problem(w, e.status, e.msg)
		} else {
			problem(w, 500, "账号服务暂时不可用。")
		}
		return
	}
	noCache(w)
	_ = json.NewEncoder(w).Encode(v)
}
func accountInput(w http.ResponseWriter, r *http.Request, target any) error {
	if !sameOrigin(r) {
		return accountErr{403, "请求来源无效。"}
	}
	if strings.TrimSpace(strings.Split(r.Header.Get("Content-Type"), ";")[0]) != "application/json" {
		return accountErr{415, "需要 JSON 请求。"}
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384))
	dec.DisallowUnknownFields()
	if err := dec.Decode(target); err != nil || dec.Decode(new(any)) != io.EOF {
		return invalid("请求格式错误。")
	}
	return nil
}
func accountIP(r *http.Request) string {
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return ip
}
func randomID(n int) string {
	data := make([]byte, n)
	if _, err := rand.Read(data); err != nil {
		panic(err)
	}
	return hex.EncodeToString(data)
}
func (a *accountService) mac(s string) []byte {
	h := hmac.New(sha256.New, a.key)
	h.Write([]byte(s))
	return h.Sum(nil)
}

const accountSchema = `
CREATE TABLE IF NOT EXISTS platform_accounts(
 uid TEXT PRIMARY KEY, email TEXT COLLATE NOCASE NOT NULL UNIQUE, handle TEXT COLLATE NOCASE NOT NULL UNIQUE,
 password BLOB NOT NULL,salt BLOB NOT NULL, created INTEGER NOT NULL,renamed INTEGER NOT NULL DEFAULT 0,
 bio TEXT NOT NULL DEFAULT '{}',settings TEXT NOT NULL DEFAULT '{}',delete_at INTEGER NOT NULL DEFAULT 0,deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS platform_sessions(id TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES platform_accounts(uid),refresh_hash TEXT NOT NULL UNIQUE,expires INTEGER NOT NULL,seen INTEGER NOT NULL,device TEXT NOT NULL, ip TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS platform_device_owner ON platform_sessions(uid);
CREATE TABLE IF NOT EXISTS platform_spent_refresh(hash TEXT PRIMARY KEY,sid TEXT NOT NULL REFERENCES platform_sessions(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS platform_email_codes(email TEXT NOT NULL,purpose TEXT NOT NULL,hash BLOB NOT NULL,expires INTEGER NOT NULL,left_count INTEGER NOT NULL,PRIMARY KEY(email,purpose));
CREATE TABLE IF NOT EXISTS platform_code_limits(email TEXT NOT NULL, ip TEXT NOT NULL, sent INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS platform_mail_limit ON platform_code_limits(email,sent);
CREATE INDEX IF NOT EXISTS platform_ip_send_limit ON platform_code_limits(ip,sent);
CREATE TABLE IF NOT EXISTS platform_login_limits(key TEXT PRIMARY KEY, since INTEGER NOT NULL, count INTEGER NOT NULL);
`

func accountKey(db *sql.DB) ([]byte, error) {
	if value := os.Getenv("INK_AUTH_SECRET"); value != "" {
		key, err := base64.StdEncoding.DecodeString(value)
		if err != nil || len(key) != 32 {
			return nil, errors.New("INK_AUTH_SECRET must encode 32 bytes in base64")
		}
		return key, nil
	}
	var filename string
	if err := db.QueryRow("SELECT file FROM pragma_database_list WHERE name='main'").Scan(&filename); err != nil {
		return nil, err
	}
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, err
	}
	if filename == "" {
		return key, nil
	}
	file := filepath.Join(filepath.Dir(filename), "account-key")
	read := func() ([]byte, error) {
		key, err := os.ReadFile(file)
		if err == nil && len(key) != 32 {
			return nil, errors.New("invalid account-key length")
		}
		return key, err
	}
	if existing, err := read(); !errors.Is(err, os.ErrNotExist) {
		return existing, err
	}
	temp, err := os.CreateTemp(filepath.Dir(file), ".account-key-*")
	if err != nil {
		return nil, err
	}
	defer os.Remove(temp.Name())
	if _, err = temp.Write(key); err == nil {
		err = temp.Sync()
	}
	closeErr := temp.Close()
	if err != nil {
		return nil, err
	}
	if closeErr != nil {
		return nil, closeErr
	}
	if err = os.Link(temp.Name(), file); err != nil && !errors.Is(err, os.ErrExist) {
		return nil, err
	}
	return read()
}
func (p *platform) accountsRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(accountSchema); err != nil {
		return err
	}
	key, err := accountKey(p.db)
	if err != nil {
		return err
	}
	a := &accountService{db: p.db, key: key, clock: time.Now, hashes: make(chan struct{}, 4), blocked: map[string]bool{"mailinator.com": true, "yopmail.com": true, "guerrillamail.com": true, "10minutemail.com": true, "tempmail.com": true}}
	if err := a.configure(); err != nil {
		return err
	}
	if err := a.expire(a.clock().Unix()); err != nil {
		return err
	}
	if p.ctx != nil {
		go func() {
			tick := time.NewTicker(time.Hour)
			defer tick.Stop()
			for {
				select {
				case <-p.ctx.Done():
					return
				case <-tick.C:
					_ = a.expire(a.clock().Unix())
				}
			}
		}()
	}
	p.auth = a
	mux.HandleFunc("GET /api/auth/config", func(w http.ResponseWriter, r *http.Request) {
		accountReply(w, map[string]any{"siteKey": a.siteKey, "mailConfigured": a.mail != nil}, nil)
	})
	for _, purpose := range []string{"register", "reset", "old-email", "new-email"} {
		mux.HandleFunc("POST /api/auth/"+purpose+"/code", func(w http.ResponseWriter, r *http.Request) { a.sendCode(w, r, purpose) })
	}
	mux.HandleFunc("POST /api/auth/register", a.register)
	mux.HandleFunc("POST /api/auth/login", a.login)
	mux.HandleFunc("POST /api/auth/refresh", a.refresh)
	mux.HandleFunc("POST /api/auth/logout", a.logout)
	mux.HandleFunc("POST /api/auth/reset", a.reset)
	mux.HandleFunc("POST /api/auth/email", a.changeEmail)
	mux.HandleFunc("GET /api/auth/devices", a.devices)
	mux.HandleFunc("DELETE /api/auth/devices/{id}", a.dropDevice)
	mux.HandleFunc("GET /api/profile", a.profile)
	mux.HandleFunc("PATCH /api/profile", a.editProfile)
	mux.HandleFunc("POST /api/auth/delete", a.deleteAccount)
	mux.HandleFunc("POST /api/auth/delete/cancel", a.cancelDeletion)
	mux.HandleFunc("GET /api/settings", a.settings)
	mux.HandleFunc("PUT /api/settings", a.settings)
	mux.HandleFunc("PATCH /api/settings", a.settings)
	return nil
}

// Once a guest identity is attached to an account, possession of the old
// room cookie alone must never give another device access to the player's seat.
func (p *platform) gameUID(r *http.Request) (string, bool) {
	if uid, ok := p.accountUID(r); ok {
		return uid, true
	}
	id, ok := cookieID(r)
	if !ok {
		return "", false
	}
	var used bool
	if err := p.db.QueryRowContext(r.Context(), "SELECT EXISTS(SELECT 1 FROM platform_accounts WHERE uid=?)", id).Scan(&used); err != nil || used {
		return "", false
	}
	return id, true
}
func (p *platform) accountUID(r *http.Request) (string, bool) {
	if p == nil || p.auth == nil {
		return "", false
	}
	claims, err := p.auth.identity(r)
	return claims.UID, err == nil
}
func (a *accountService) email(raw string) (string, error) {
	raw = strings.ToLower(strings.TrimSpace(raw))
	addr, err := mail.ParseAddress(raw)
	if err != nil || addr.Address != raw || len(raw) > 254 || strings.ContainsAny(raw, "\r\n") {
		return "", invalid("请输入有效的邮箱地址。")
	}
	_, domain, _ := strings.Cut(raw, "@")
	if !strings.Contains(domain, ".") || a.blocked[domain] {
		return "", invalid("请使用可长期接收邮件的邮箱。")
	}
	return raw, nil
}
func (a *accountService) handle(s string) bool {
	n := utf8.RuneCountInString(s)
	if n < 2 || n > 12 || strings.TrimSpace(s) != s || a.filtered(s) {
		return false
	}
	for _, c := range s {
		if !unicode.IsLetter(c) && !unicode.IsDigit(c) && c != '_' && c != '-' {
			return false
		}
	}
	return true
}
func (a *accountService) filtered(s string) bool { return a.filter.Load().matches(s) }
func validPassword(s string) bool {
	n := utf8.RuneCountInString(s)
	if n < 8 || n > 72 || commonPassword(s) {
		return false
	}
	var letter, digit bool
	for _, c := range s {
		letter = letter || unicode.IsLetter(c)
		digit = digit || unicode.IsDigit(c)
	}
	return letter && digit
}
func (a *accountService) password(ctx context.Context, s string, salt []byte) ([]byte, error) {
	select {
	case a.hashes <- struct{}{}:
		defer func() { <-a.hashes }()
	case <-ctx.Done():
		return nil, ctx.Err()
	default:
		return nil, accountErr{429, "登录请求较多，请稍后重试。"}
	}
	return argon2.IDKey([]byte(s), salt, 3, 64*1024, 1, 32), nil
}
func readWords(file string) ([]string, error) {
	if file == "" {
		return nil, nil
	}
	data, err := os.ReadFile(file)
	if err != nil {
		return nil, err
	}
	var list []string
	for _, w := range strings.Split(string(data), "\n") {
		w = strings.ToLower(strings.TrimSpace(w))
		if w != "" && !strings.HasPrefix(w, "#") {
			list = append(list, w)
		}
	}
	return list, nil
}
func (a *accountService) expire(now int64) error {
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.Exec("DELETE FROM platform_sessions WHERE expires<=? OR uid IN (SELECT uid FROM platform_accounts WHERE delete_at>0 AND delete_at<=?)", now, now); err != nil {
		return err
	}
	if _, err = tx.Exec("UPDATE platform_accounts SET email='gone:'||uid,handle='~'||uid,password=x'',salt=x'',bio='{}',settings='{}',deleted=1,delete_at=0 WHERE delete_at>0 AND delete_at<=?", now); err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM platform_email_codes WHERE expires<=?", now); err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM platform_login_limits WHERE since<=?", now-900); err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM platform_code_limits WHERE sent<=?", now-86400); err != nil {
		return err
	}
	return tx.Commit()
}
func (a *accountService) codeHash(email, purpose, code string) []byte {
	return a.mac("code\x00" + email + "\x00" + purpose + "\x00" + code)
}
func (a *accountService) verifyCode(tx *sql.Tx, email, purpose, code string) error {
	var digest []byte
	var expires int64
	var left int
	err := tx.QueryRow("SELECT hash,expires,left_count FROM platform_email_codes WHERE email=? AND purpose=?", email, purpose).Scan(&digest, &expires, &left)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if errors.Is(err, sql.ErrNoRows) || expires <= a.clock().Unix() || left <= 0 {
		return invalid("验证码错误或已过期。")
	}
	if !hmac.Equal(digest, a.codeHash(email, purpose, code)) {
		if _, err := tx.Exec("UPDATE platform_email_codes SET left_count=left_count-1 WHERE email=? AND purpose=?", email, purpose); err != nil {
			return err
		}
		return invalid("验证码错误或已过期。")
	}
	return nil
}

// Failure attempts survive a rejected request. Callers check every code before
// consuming any of them or changing the account.
func checkCodes(tx *sql.Tx, err error) error {
	var e accountErr
	if errors.As(err, &e) {
		if dbErr := tx.Commit(); dbErr != nil {
			return dbErr
		}
	}
	return err
}
func (a *accountService) sendCode(w http.ResponseWriter, r *http.Request, purpose string) {
	var in struct{ Email, CaptchaToken string }
	if err := accountInput(w, r, &in); err != nil {
		accountReply(w, nil, err)
		return
	}
	mailTo, err := a.email(in.Email)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	if a.mail == nil {
		accountReply(w, nil, accountErr{503, "管理员尚未配置验证码邮件服务。"})
		return
	}
	if a.captcha != nil && !a.captcha(r.Context(), in.CaptchaToken, accountIP(r)) {
		accountReply(w, nil, accountErr{403, "请完成人机验证。"})
		return
	}
	scope := purpose
	if purpose == "old-email" || purpose == "new-email" {
		id, err := a.identity(r)
		if err != nil {
			accountReply(w, nil, err)
			return
		}
		scope += ":" + id.UID
		if purpose == "old-email" {
			var current string
			if err = a.db.QueryRow("SELECT email FROM platform_accounts WHERE uid=?", id.UID).Scan(&current); err != nil || current != mailTo {
				accountReply(w, nil, invalid("请输入当前账号邮箱。"))
				return
			}
		}
	}
	err = a.issue(r.Context(), mailTo, scope, accountIP(r))
	accountReply(w, map[string]bool{"ok": true}, err)
}
func (a *accountService) issue(ctx context.Context, email, purpose, ip string) error {
	now := a.clock().Unix()
	if err := a.expire(now); err != nil {
		return err
	}
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var minute, day, hour int
	if err = tx.QueryRow("SELECT (SELECT count(*) FROM platform_code_limits WHERE email=? AND sent>?),(SELECT count(*) FROM platform_code_limits WHERE email=? AND sent>?),(SELECT count(*) FROM platform_code_limits WHERE ip=? AND sent>?)", email, now-60, email, now-86400, ip, now-3600).Scan(&minute, &day, &hour); err != nil {
		return err
	}
	if minute >= 1 || day >= 10 || hour >= 20 {
		return accountErr{429, "验证码发送过于频繁，请稍后再试。"}
	}
	if _, err = tx.Exec("INSERT INTO platform_code_limits(email,ip,sent) VALUES(?,?,?)", email, ip, now); err != nil {
		return err
	}
	// Equal API response for existing and unknown addresses.
	var exists bool
	if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM platform_accounts WHERE email=? AND deleted=0)", email).Scan(&exists); err != nil {
		return err
	}
	if (purpose == "register" && exists) || (purpose == "reset" && !exists) || (strings.HasPrefix(purpose, "new-email:") && exists) {
		return tx.Commit()
	}
	code, err := verificationCode()
	if err != nil {
		return err
	}
	digest := a.codeHash(email, purpose, code)
	_, err = tx.Exec("INSERT OR REPLACE INTO platform_email_codes(email,purpose,hash,expires,left_count) VALUES(?,?,?,?,5)", email, purpose, digest, now+600)
	if err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	if err = a.mail(ctx, email, purpose, code); err != nil {
		_, _ = a.db.Exec("DELETE FROM platform_email_codes WHERE email=? AND purpose=? AND hash=?", email, purpose, digest)
		return accountErr{503, "验证码邮件尚未成功发送，请稍后再试。"}
	}
	return nil
}
func verificationCode() (string, error) {
	// Keep rejection sampling uniform across all six-digit codes.
	for {
		var b [3]byte
		if _, err := rand.Read(b[:]); err != nil {
			return "", err
		}
		n := int(b[0])<<16 | int(b[1])<<8 | int(b[2])
		if n < 16_000_000 {
			return fmt.Sprintf("%06d", n%1_000_000), nil
		}
	}
}
