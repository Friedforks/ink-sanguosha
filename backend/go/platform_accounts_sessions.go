package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"
)

type accountClaims struct {
	UID     string `json:"sub"`
	ID      string `json:"sid"`
	Expires int64  `json:"exp"`
}

var jwtB64 = base64.RawURLEncoding
var accountHeader = jwtB64.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))

func (a *accountService) encodeAccess(c accountClaims) string {
	payload, _ := json.Marshal(c)
	input := accountHeader + "." + jwtB64.EncodeToString(payload)
	return input + "." + jwtB64.EncodeToString(a.mac(input))
}
func (a *accountService) identity(r *http.Request) (accountClaims, error) {
	return a.readIdentity(r, a.db, true)
}
func (a *accountService) readIdentity(r *http.Request, db *sql.DB, touch bool) (accountClaims, error) {
	var c accountClaims
	cookie, err := r.Cookie("ink_access")
	if err != nil {
		return c, denied()
	}
	parts := strings.Split(cookie.Value, ".")
	if len(parts) != 3 || parts[0] != accountHeader || len(cookie.Value) > 800 {
		return c, denied()
	}
	sig, err := jwtB64.DecodeString(parts[2])
	if err != nil || !hmac.Equal(sig, a.mac(parts[0]+"."+parts[1])) {
		return c, denied()
	}
	raw, err := jwtB64.DecodeString(parts[1])
	now := a.clock().Unix()
	if err != nil || json.Unmarshal(raw, &c) != nil || len(c.UID) != 64 || len(c.ID) != 32 || c.Expires <= now {
		return accountClaims{}, denied()
	}
	var seen int64
	err = db.QueryRowContext(r.Context(), `SELECT s.seen FROM platform_sessions s INNER JOIN platform_accounts a ON a.uid=s.uid
        WHERE s.id=? AND s.uid=? AND s.expires>? AND a.deleted=0 AND (a.delete_at=0 OR a.delete_at>?)`, c.ID, c.UID, now, now).Scan(&seen)
	if errors.Is(err, sql.ErrNoRows) {
		return accountClaims{}, denied()
	}
	if err != nil {
		return accountClaims{}, err
	}
	if touch && now-seen >= 60 {
		_, _ = a.db.ExecContext(r.Context(), "UPDATE platform_sessions SET seen=? WHERE id=? AND seen=?", now, c.ID, seen)
	}
	return c, nil
}
func accountCookie(w http.ResponseWriter, r *http.Request, name, value string, age int) {
	path := "/"
	if name == "ink_refresh" {
		path = "/api/auth"
	}
	http.SetCookie(w, &http.Cookie{Name: name, Value: value, Path: path, MaxAge: age, HttpOnly: true, Secure: r.TLS != nil || os.Getenv("INK_SECURE_COOKIE") == "1", SameSite: http.SameSiteLaxMode})
}
func (a *accountService) cookies(w http.ResponseWriter, r *http.Request, c accountClaims, refresh string, age int) {
	accountCookie(w, r, "ink_access", a.encodeAccess(c), int(c.Expires-a.clock().Unix()))
	accountCookie(w, r, "ink_refresh", refresh, age)
}
func clearAccountCookies(w http.ResponseWriter, r *http.Request) {
	accountCookie(w, r, "ink_access", "", -1)
	accountCookie(w, r, "ink_refresh", "", -1)
}

const refreshLife = 30 * 24 * 60 * 60

func (a *accountService) newSession(tx *sql.Tx, uid string, r *http.Request) (accountClaims, string, error) {
	now := a.clock().Unix()
	device := []rune(r.UserAgent())
	if len(device) > 160 {
		device = device[:160]
	}
	c := accountClaims{uid, randomID(16), now + 900}
	refresh := randomID(32)
	_, err := tx.Exec("INSERT INTO platform_sessions(id,uid,refresh_hash,expires,seen,device,ip) VALUES(?,?,?,?,?,?,?)", c.ID, uid, userDigest(refresh), now+refreshLife, now, string(device), accountIP(r))
	return c, refresh, err
}
func (a *accountService) finishSession(tx *sql.Tx, uid string, w http.ResponseWriter, r *http.Request) error {
	c, refresh, err := a.newSession(tx, uid, r)
	if err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	a.cookies(w, r, c, refresh, refreshLife)
	return nil
}
func (a *accountService) refresh(w http.ResponseWriter, r *http.Request) {
	if !sameOrigin(r) {
		accountReply(w, nil, accountErr{403, "请求来源无效。"})
		return
	}
	cookie, err := r.Cookie("ink_refresh")
	if err != nil || len(cookie.Value) != 64 {
		accountReply(w, nil, denied())
		return
	}
	digest := userDigest(cookie.Value)
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	defer tx.Rollback()
	var uid, sid string
	var expires int64
	now := a.clock().Unix()
	err = tx.QueryRow(`SELECT s.uid,s.id,s.expires FROM platform_sessions s JOIN platform_accounts a ON a.uid=s.uid
       WHERE s.refresh_hash=? AND s.expires>? AND a.deleted=0 AND (a.delete_at=0 OR a.delete_at>?)`, digest, now, now).Scan(&uid, &sid, &expires)
	if errors.Is(err, sql.ErrNoRows) {
		// Only the exact spent token has the authority to revoke its token family.
		_, err = tx.Exec("DELETE FROM platform_sessions WHERE id IN(SELECT sid FROM platform_spent_refresh WHERE hash=?)", digest)
		if err == nil {
			err = tx.Commit()
		}
		if err == nil {
			clearAccountCookies(w, r)
			err = denied()
		}
		accountReply(w, nil, err)
		return
	}
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	refresh := randomID(32)
	if _, err = tx.Exec("INSERT INTO platform_spent_refresh(hash,sid) VALUES(?,?)", digest, sid); err == nil {
		_, err = tx.Exec("UPDATE platform_sessions SET refresh_hash=?,seen=? WHERE id=?", userDigest(refresh), now, sid)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err == nil {
		a.cookies(w, r, accountClaims{uid, sid, min(now+900, expires)}, refresh, int(expires-now))
	}
	accountReply(w, map[string]bool{"ok": true}, err)
}
func (a *accountService) logout(w http.ResponseWriter, r *http.Request) {
	if !sameOrigin(r) {
		accountReply(w, nil, accountErr{403, "请求来源无效。"})
		return
	}
	c, err := a.identity(r)
	if err == nil {
		_, err = a.db.Exec("DELETE FROM platform_sessions WHERE id=?", c.ID)
	} else if cookie, e := r.Cookie("ink_refresh"); e == nil {
		_, err = a.db.Exec("DELETE FROM platform_sessions WHERE refresh_hash=?", userDigest(cookie.Value))
	} else {
		err = nil
	}
	clearAccountCookies(w, r)
	accountReply(w, map[string]bool{"ok": true}, err)
}

type accountCredentials struct{ Email, Password, Handle, Code, CaptchaToken string }

func (a *accountService) checkBeforeHash(ctx context.Context, email, purpose, code string) error {
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = a.verifyCode(tx, email, purpose, code); err != nil {
		return checkCodes(tx, err)
	}
	return tx.Commit()
}
func (a *accountService) register(w http.ResponseWriter, r *http.Request) {
	a.passwordFromCode(w, r, "register")
}
func (a *accountService) reset(w http.ResponseWriter, r *http.Request) {
	a.passwordFromCode(w, r, "reset")
}
func (a *accountService) passwordFromCode(w http.ResponseWriter, r *http.Request, purpose string) {
	var in accountCredentials
	if err := accountInput(w, r, &in); err != nil {
		accountReply(w, nil, err)
		return
	}
	email, err := a.email(in.Email)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	if !validPassword(in.Password) {
		accountReply(w, nil, invalid("密码需有8至72个字符，包含字母和数字，并避开常见弱密码。"))
		return
	}
	if purpose == "register" && !a.handle(in.Handle) {
		accountReply(w, nil, invalid("昵称需有2至12个汉字、字母、数字、连字符或下划线。"))
		return
	}
	if a.captcha != nil && purpose == "register" && !a.captcha(r.Context(), in.CaptchaToken, accountIP(r)) {
		accountReply(w, nil, accountErr{403, "请完成人机验证。"})
		return
	}
	if err = a.checkBeforeHash(r.Context(), email, purpose, in.Code); err != nil {
		accountReply(w, nil, err)
		return
	}
	salt := make([]byte, 16)
	if _, err = rand.Read(salt); err != nil {
		accountReply(w, nil, err)
		return
	}
	password, err := a.password(r.Context(), in.Password, salt)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	defer tx.Rollback()
	if err = a.verifyCode(tx, email, purpose, in.Code); err != nil {
		accountReply(w, nil, checkCodes(tx, err))
		return
	}
	if _, err = tx.Exec("DELETE FROM platform_email_codes WHERE email=? AND purpose=?", email, purpose); err != nil {
		accountReply(w, nil, err)
		return
	}
	if purpose == "reset" {
		res, err := tx.Exec("UPDATE platform_accounts SET password=?,salt=? WHERE email=? AND deleted=0", password, salt, email)
		if err == nil {
			count, e := res.RowsAffected()
			if e != nil {
				err = e
			} else if count != 1 {
				err = invalid("验证码错误或已过期。")
			}
		}
		if err == nil {
			_, err = tx.Exec("DELETE FROM platform_sessions WHERE uid=(SELECT uid FROM platform_accounts WHERE email=?)", email)
		}
		if err == nil {
			_, err = tx.Exec("DELETE FROM platform_login_limits WHERE key=?", "email:"+email)
		}
		if err == nil {
			err = tx.Commit()
		}
		accountReply(w, map[string]bool{"ok": true}, err)
		return
	}
	uid, ok := cookieID(r)
	if !ok {
		uid = randomID(32)
	}
	var exists bool
	err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM platform_accounts WHERE email=? OR handle=? OR uid=?)", email, in.Handle, uid).Scan(&exists)
	if err == nil && exists {
		err = accountErr{409, "邮箱、昵称或游客身份已绑定账号。"}
	}
	if err == nil {
		_, err = tx.Exec("INSERT INTO platform_accounts(uid,email,handle,password,salt,created) VALUES(?,?,?,?,?,?)", uid, email, in.Handle, password, salt, a.clock().Unix())
	}
	if err == nil {
		err = a.finishSession(tx, uid, w, r)
	}
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	// Once bound, the guest cookie is no longer a credential for this seat.
	accountCookie(w, r, "ink_player", "", -1)
	a.writeProfile(w, uid)
}
func (a *accountService) login(w http.ResponseWriter, r *http.Request) {
	var in accountCredentials
	if err := accountInput(w, r, &in); err != nil {
		accountReply(w, nil, err)
		return
	}
	email, err := a.email(in.Email)
	if err != nil {
		accountReply(w, nil, denied())
		return
	}
	now := a.clock().Unix()
	ip := "ip:" + accountIP(r)
	mailKey := "email:" + email
	var failures int
	err = a.db.QueryRow("SELECT COALESCE(MAX(count),0) FROM platform_login_limits WHERE key IN (?,?) AND since>?", ip, mailKey, now-900).Scan(&failures)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	if failures >= 20 {
		accountReply(w, nil, accountErr{429, "登录失败次数过多，15分钟后重试。"})
		return
	}
	if failures >= 5 && a.captcha != nil && !a.captcha(r.Context(), in.CaptchaToken, accountIP(r)) {
		accountReply(w, nil, accountErr{403, "请完成人机验证。"})
		return
	}
	var uid string
	var password, salt []byte
	err = a.db.QueryRow("SELECT uid,password,salt FROM platform_accounts WHERE email=? AND deleted=0 AND (delete_at=0 OR delete_at>?)", email, now).Scan(&uid, &password, &salt)
	missing := errors.Is(err, sql.ErrNoRows)
	if err != nil && !missing {
		accountReply(w, nil, err)
		return
	}
	if missing {
		salt = a.mac("unknown-password")[:16]
	}
	attempt, err := a.password(r.Context(), in.Password, salt)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	defer tx.Rollback()
	if missing || !hmac.Equal(attempt, password) {
		for _, key := range []string{ip, mailKey} {
			_, err = tx.Exec(`INSERT INTO platform_login_limits(key,since,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET
               since=CASE WHEN since<=?-900 THEN excluded.since ELSE since END,count=CASE WHEN since<=?-900 THEN 1 ELSE count+1 END`, key, now, now, now)
			if err != nil {
				break
			}
		}
		if err == nil {
			err = tx.Commit()
		}
		if err == nil {
			err = accountErr{401, "邮箱或密码不正确。"}
		}
		accountReply(w, nil, err)
		return
	}
	var current bool
	err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM platform_accounts WHERE uid=? AND password=? AND deleted=0 AND (delete_at=0 OR delete_at>?))", uid, password, now).Scan(&current)
	if err == nil && !current {
		err = denied()
	}
	if err == nil {
		_, err = tx.Exec("DELETE FROM platform_login_limits WHERE key=?", mailKey)
	}
	if err == nil {
		err = a.finishSession(tx, uid, w, r)
	}
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	a.writeProfile(w, uid)
}
