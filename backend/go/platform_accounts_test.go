package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type accountHarness struct {
	t      *testing.T
	p      *platform
	server *httptest.Server
	codes  map[string]string
	now    time.Time
}

func startAccounts(t *testing.T) *accountHarness {
	t.Helper()
	for _, k := range []string{"INK_SMTP_ADDR", "INK_MAIL_DIR", "INK_AUTH_SECRET", "INK_TURNSTILE_SECRET", "INK_TURNSTILE_SITE_KEY", "INK_FILTER_WORDS", "INK_BLOCKED_MAIL_DOMAINS", "INK_SECURE_COOKIE"} {
		t.Setenv(k, "")
	}
	db, err := sql.Open("sqlite", "file:"+filepath.ToSlash(filepath.Join(t.TempDir(), "test.sqlite"))+"?_pragma=foreign_keys(ON)")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	h := &accountHarness{t: t, p: &platform{db: db}, codes: map[string]string{}, now: time.Now()}
	mux := http.NewServeMux()
	if err := h.p.accountsRoutes(mux); err != nil {
		t.Fatal(err)
	}
	h.p.auth.clock = func() time.Time { return h.now }
	h.p.auth.mail = func(_ context.Context, to, purpose, code string) error { h.codes[to+"/"+purpose] = code; return nil }
	h.server = httptest.NewServer(mux)
	t.Cleanup(func() { h.server.Close(); db.Close() })
	return h
}
func newBrowser(t *testing.T) *http.Client {
	t.Helper()
	j, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	return &http.Client{Jar: j, Timeout: 5 * time.Second}
}
func (h *accountHarness) call(client *http.Client, method, route string, body any, status int, headers ...string) map[string]any {
	h.t.Helper()
	var data io.Reader
	if body != nil {
		v, _ := json.Marshal(body)
		data = strings.NewReader(string(v))
	}
	req, err := http.NewRequest(method, h.server.URL+route, data)
	if err != nil {
		h.t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	for i := 0; i < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	res, err := client.Do(req)
	if err != nil {
		h.t.Fatal(err)
	}
	defer res.Body.Close()
	var result map[string]any
	if err = json.NewDecoder(res.Body).Decode(&result); err != nil {
		h.t.Fatal(err)
	}
	if res.StatusCode != status {
		h.t.Fatalf("%s %s got %v %v", method, route, res.StatusCode, result)
	}
	return result
}
func (h *accountHarness) register(browser *http.Client, email, handle string) string {
	h.t.Helper()
	codeResponse := h.call(browser, "POST", "/api/auth/register/code", map[string]string{"email": email}, 200)
	if len(codeResponse) != 1 || codeResponse["ok"] != true {
		h.t.Fatal("secret in public response", codeResponse)
	}
	in := map[string]string{"email": email, "handle": handle, "code": h.codes[email+"/register"], "password": "WindKingdom82!"}
	result := h.call(browser, "POST", "/api/auth/register", in, 200)
	return result["profile"].(map[string]any)["uid"].(string)
}
func TestAccountGuestBindingDeviceRotationAndReset(t *testing.T) {
	h := startAccounts(t)
	first, second := newBrowser(t), newBrowser(t)
	email := "blue@example.com"
	guest := randomID(32)
	origin, _ := http.NewRequest("GET", h.server.URL, nil)
	first.Jar.SetCookies(origin.URL, []*http.Cookie{{Name: "ink_player", Value: guest, Path: "/"}})
	uid := h.register(first, email, "蓝衣")
	if uid != userDigest(guest) {
		t.Fatal("existing room ownership lost")
	}
	req, _ := http.NewRequest("GET", h.server.URL, nil)
	req.AddCookie(&http.Cookie{Name: "ink_player", Value: guest})
	if _, ok := h.p.gameUID(req); ok {
		t.Fatal("guest cookie still controls bound rooms")
	}
	h.call(second, "POST", "/api/auth/login", map[string]string{"email": "BLUE@example.com", "password": "WindKingdom82!"}, 200)
	req, _ = http.NewRequest("GET", h.server.URL, nil)
	for _, c := range second.Jar.Cookies(req.URL) {
		req.AddCookie(c)
	}
	if got, ok := h.p.gameUID(req); !ok || got != uid {
		t.Fatal("cross-device seat unavailable")
	}
	profile := h.call(first, "PATCH", "/api/profile", map[string]any{"handle": "秋山", "signature": "牌桌见", "privacy": map[string]bool{"strangerDM": true}}, 200)
	if profile["profile"].(map[string]any)["signature"] != "牌桌见" {
		t.Fatal(profile)
	}
	h.call(first, "PATCH", "/api/profile", map[string]string{"handle": "冬山"}, 409)
	h.call(first, "PUT", "/api/settings", map[string]any{"settings": map[string]any{"volume": 0.3}}, 200)
	settings := h.call(second, "GET", "/api/settings", nil, 200)
	if settings["settings"].(map[string]any)["volume"] != 0.3 {
		t.Fatal(settings)
	}
	devices := h.call(first, "GET", "/api/auth/devices", nil, 200)["devices"].([]any)
	if len(devices) != 2 {
		t.Fatal(devices)
	}
	u, _ := http.NewRequest("GET", h.server.URL+"/api/auth/refresh", nil)
	var old string
	for _, c := range second.Jar.Cookies(u.URL) {
		if c.Name == "ink_refresh" {
			old = c.Value
		}
	}
	h.call(second, "POST", "/api/auth/refresh", nil, 200)
	h.call(newBrowser(t), "POST", "/api/auth/refresh", nil, 401, "Cookie", "ink_refresh="+old)
	h.call(second, "GET", "/api/profile", nil, 401)
	h.now = h.now.Add(61 * time.Second)
	h.call(first, "POST", "/api/auth/reset/code", map[string]string{"email": email}, 200)
	h.call(first, "POST", "/api/auth/reset", map[string]string{"email": email, "code": h.codes[email+"/reset"], "password": "CrimsonRiver582!"}, 200)
	h.call(first, "GET", "/api/profile", nil, 401)
	h.call(second, "POST", "/api/auth/login", map[string]string{"email": email, "password": "WindKingdom82!"}, 401)
	h.call(second, "POST", "/api/auth/login", map[string]string{"email": email, "password": "CrimsonRiver582!"}, 200)
}
func TestAccountCodeLimitsExpiryAndOrigin(t *testing.T) {
	h := startAccounts(t)
	browser := newBrowser(t)
	email := "other@example.com"
	request := map[string]string{"email": email}
	h.call(browser, "POST", "/api/auth/register/code", request, 403, "Origin", "https://other.example")
	h.call(browser, "POST", "/api/auth/register/code", request, 200)
	h.call(browser, "POST", "/api/auth/register/code", request, 429)
	in := map[string]string{"email": email, "handle": "丹阳", "password": "WindKingdom82!", "code": "wrong"}
	for i := 0; i < 5; i++ {
		h.call(browser, "POST", "/api/auth/register", in, 400)
	}
	in["code"] = h.codes[email+"/register"]
	h.call(browser, "POST", "/api/auth/register", in, 400)
	h.now = h.now.Add(61 * time.Second)
	h.call(browser, "POST", "/api/auth/register/code", request, 200)
	in["code"] = h.codes[email+"/register"]
	h.now = h.now.Add(601 * time.Second)
	h.call(browser, "POST", "/api/auth/register", in, 400)
	if validPassword("password123") || validPassword("1234567890") || !validPassword("我有两只猫和2个桃子") {
		t.Fatal("password policy")
	}
}
func TestAccountEmailChangeAndDeletion(t *testing.T) {
	h := startAccounts(t)
	b := newBrowser(t)
	email := "red@example.com"
	next := "maple@example.com"
	uid := h.register(b, email, "河图")
	h.now = h.now.Add(61 * time.Second)
	h.call(b, "POST", "/api/auth/old-email/code", map[string]string{"email": email}, 200)
	h.call(b, "POST", "/api/auth/new-email/code", map[string]string{"email": next}, 200)
	h.call(b, "POST", "/api/auth/email", map[string]string{"email": next, "oldCode": h.codes[email+"/old-email:"+uid], "newCode": h.codes[next+"/new-email:"+uid]}, 200)
	changed := h.call(b, "GET", "/api/profile", nil, 200)
	if changed["profile"].(map[string]any)["email"] != next {
		t.Fatal(changed)
	}
	h.call(b, "POST", "/api/auth/delete", map[string]string{"password": "WindKingdom82!"}, 200)
	h.call(b, "POST", "/api/auth/delete/cancel", nil, 200)
	h.call(b, "POST", "/api/auth/delete", map[string]string{"password": "WindKingdom82!"}, 200)
	h.now = h.now.Add(8 * 24 * time.Hour)
	if err := h.p.auth.expire(h.now.Unix()); err != nil {
		t.Fatal(err)
	}
	var address string
	var deleted bool
	if e := h.p.db.QueryRow("SELECT email,deleted FROM platform_accounts WHERE uid=?", uid).Scan(&address, &deleted); e != nil || !deleted || address != fmt.Sprintf("gone:%s", uid) {
		t.Fatal("account not anonymized", e)
	}
	h.call(b, "POST", "/api/auth/login", map[string]string{"email": next, "password": "WindKingdom82!"}, 401)
}
