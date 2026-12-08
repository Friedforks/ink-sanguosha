package main

import (
	"context"
	"encoding/base32"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func platformHTTPTest(t *testing.T) *accountHarness {
	t.Helper()
	for _, key := range []string{"INK_SMTP_ADDR", "INK_MAIL_DIR", "INK_AUTH_SECRET", "INK_TURNSTILE_SECRET", "INK_TURNSTILE_SITE_KEY", "INK_FILTER_WORDS", "INK_SECURE_COOKIE"} {
		t.Setenv(key, "")
	}
	store, err := openStorage(filepath.Join(t.TempDir(), "p.db"), "../../drizzle", nil)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	p := &platform{db: store.db, ctx: ctx}
	mux := http.NewServeMux()
	if err := p.routes(mux); err != nil {
		t.Fatal(err)
	}
	cancel()
	h := &accountHarness{t: t, p: p, server: httptest.NewServer(mux), codes: map[string]string{}, now: time.Now()}
	p.auth.mail = func(_ context.Context, to, purpose, code string) error { h.codes[to+"/"+purpose] = code; return nil }
	t.Cleanup(func() {
		h.server.Close()
		p.closeWatchReader()
		store.Close()
	})
	return h
}
func TestPlatformReportAppealRoomAccessAndWatchPrivacy(t *testing.T) {
	h := platformHTTPTest(t)
	p := h.p
	a, b, c := newBrowser(t), newBrowser(t), newBrowser(t)
	admin := h.register(a, "a@example.org", "房主甲")
	target := h.register(b, "b@example.org", "选手乙")
	stranger := h.register(c, "c@example.org", "观众丙")
	key := []byte("0123456789abcdefghijklmn")
	t.Setenv("INK_ADMIN_HOST", strings.TrimPrefix(h.server.URL, "http://"))
	t.Setenv("INK_ADMIN_UIDS", admin)
	t.Setenv("INK_ADMIN_TOTP", base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(key))
	otp := []string{"X-Ink-Admin-Code", timeCode(key, time.Now().Unix()/30)}
	now := time.Now().UnixMilli()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := p.db.Exec(q, args...); err != nil {
			t.Fatal(err)
		}
	}
	payload := map[string]any{"phase": "lobby", "size": 5, "mode": "identity", "ruleset": "standard", "host": admin, "seats": []any{map[string]any{"kind": "human", "owner": admin}, map[string]any{"kind": "human", "owner": target}}, "members": map[string]string{admin: "房主甲", target: "选手乙"}}
	raw, _ := json.Marshal(payload)
	exec("INSERT INTO rooms(code,rev,payload,expires) VALUES('ABCDEF',1,?,?)", string(raw), now+3600000)
	h.call(b, "PUT", "/api/lobby/rooms/ABCDEF", map[string]any{"listed": true, "access": "code"}, 403)
	h.call(a, "PUT", "/api/lobby/rooms/ABCDEF", map[string]any{"listed": true, "access": "password", "password": "guest-door"}, 200)
	if v := h.call(c, "GET", "/api/lobby/rooms", nil, 200); len(v["rooms"].([]any)) != 1 {
		t.Fatal(v)
	}
	check := func(password string, want int) {
		req := httptest.NewRequest("POST", "/api/table", nil)
		raw, _ := json.Marshal(map[string]string{"op": "join", "code": "ABCDEF", "password": password})
		release, status, _ := p.allowCommand(req, stranger, raw)
		defer release()
		if status != want {
			t.Fatalf("admission=%d want %d", status, want)
		}
	}
	check("", 403)
	check("wrong", 403)
	check("guest-door", 0)
	h.call(a, "PUT", "/api/lobby/rooms/ABCDEF", map[string]any{"access": "friends"}, 200)
	check("", 403)
	h.call(c, "POST", "/api/social", map[string]string{"op": "request", "user": admin}, 200)
	h.call(a, "POST", "/api/social", map[string]string{"op": "accept", "user": stranger}, 200)
	check("", 0)
	exec("UPDATE rooms SET payload=json_set(payload,'$.phase','playing','$.platformMatchId','private')")
	exec("INSERT INTO platform_matches(id,queue,state,created,deadline,room,season) VALUES('private','tournament:duel1v1','playing',?,0,'ABCDEF',1)", now-150000)
	exec("INSERT INTO platform_match_players(match_id,uid,seat,handle) VALUES('private',?,0,'甲'),('private',?,1,'乙')", admin, target)
	exec("INSERT INTO replay_frames(room,match,rev,info,public_frame,full_frame) VALUES('ABCDEF',1,1,'{}',json_object('at',?,'visible','past'),'{\"hidden\":true}'),('ABCDEF',1,2,'{}',json_object('at',?,'visible','future'),'{\"hidden\":true}')", now-91000, now-31000)
	h.call(a, "GET", "/api/watch/ABCDEF", nil, 404)
	h.call(c, "GET", "/api/admin/watch/ABCDEF", nil, 403)
	h.call(a, "GET", "/api/admin/watch/ABCDEF", nil, 404, otp...)
	watching := h.call(c, "GET", "/api/watch/ABCDEF", nil, 200)
	frame := watching["frame"].(map[string]any)
	if frame["visible"] != "past" || frame["hidden"] != nil || watching["delay"] != 90.0 {
		t.Fatal(watching)
	}
	h.call(c, "POST", "/api/social", map[string]string{"op": "message", "user": admin, "text": "私聊", "clientID": "1"}, 403)
	h.call(c, "POST", "/api/watch/ABCDEF", map[string]string{"text": "加油"}, 200)
	h.call(a, "POST", "/api/watch/ABCDEF", map[string]string{"text": "越席"}, 404)
	h.call(a, "POST", "/api/reports", map[string]any{"code": "ABCDEF", "match": 1, "rev": 1, "seat": 1, "category": "abuse", "detail": "发言"}, 200)
	h.call(c, "GET", "/api/admin/reports/1/evidence", nil, 403)
	if e := h.call(a, "GET", "/api/admin/reports/1/evidence", nil, 200, otp...); e["visible"] != "past" || e["hidden"] != nil {
		t.Fatal(e)
	}
	h.call(a, "POST", "/api/admin/review", map[string]any{"action": "sanction", "id": 1, "kind": "mute", "hours": 1, "reason": "复核通过"}, 200, otp...)
	h.call(b, "POST", "/api/appeals", map[string]any{"id": 1, "detail": "请复核"}, 200)
	h.call(a, "POST", "/api/admin/review", map[string]any{"action": "approveAppeal", "id": 1, "reason": "解除"}, 200, otp...)
	if err := p.deliverNotices(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(h.codes["b@example.org/review"], "申诉通过") {
		t.Fatal("appeal outcome missing from mail channel")
	}
	h.call(a, "POST", "/api/admin/status", map[string]any{"action": "filter", "text": "ABC ABAB 重复词"}, 200, otp...)
	if !p.auth.filtered("XabABC") || !p.auth.filtered("含重复词") || p.auth.filtered("ABAZ") {
		t.Fatal("updated word filter")
	}
	h.call(a, "POST", "/api/admin/status", map[string]any{"action": "maintenance", "enabled": true}, 200, otp...)
	if on, _ := p.maintenance(t.Context()); !on {
		t.Fatal("maintenance not recorded")
	}
}
