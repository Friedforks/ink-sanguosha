package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"testing"
	"time"
)

func TestLobbyStateOnlyCountsSubscribedRooms(t *testing.T) {
	h := platformHTTPTest(t)
	p := h.p
	now := time.Now().UnixMilli()
	for _, code := range []string{"AAAAAA", "BBBBBB"} {
		if _, err := p.db.Exec(`INSERT INTO rooms(code,rev,payload,expires) VALUES(?,0,'{"phase":"playing"}',?)`, code, now+3600000); err != nil {
			t.Fatal(err)
		}
	}
	w := &watcher{}
	p.hub = &roomHub{rooms: map[string]*liveRoom{
		"AAAAAA": {watchers: map[*watcher]struct{}{w: {}}},
	}}
	rec := httptest.NewRecorder()
	p.lobbyState(rec, httptest.NewRequest("GET", "/api/lobby/state", nil))
	var got struct {
		Playing int `json:"playing"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Playing != 1 {
		t.Fatalf("playing=%d want 1 (body=%s)", got.Playing, rec.Body.String())
	}
}

func TestCreatePolicyDefaultsAndValidation(t *testing.T) {
	p := &platform{}
	r := httptest.NewRequest("POST", "/api/table", nil)
	policy, status, message := p.parseCreatePolicy(r, []byte(`{"name":"房主"}`))
	if status != 0 || !policy.Listed || policy.Access != "code" {
		t.Fatalf("defaults status=%d message=%s policy=%+v", status, message, policy)
	}
	policy, status, message = p.parseCreatePolicy(r, []byte(`{"listed":false,"access":"password","password":"guest-door"}`))
	if status != 0 || policy.Listed || policy.Access != "password" || policy.Salt == "" || policy.Hash == "" {
		t.Fatalf("password status=%d message=%s policy=%+v", status, message, policy)
	}
	if _, status, _ := p.parseCreatePolicy(r, []byte(`{"access":"password","password":"abc"}`)); status != 400 {
		t.Fatalf("short password status=%d want 400", status)
	}
	if _, status, _ := p.parseCreatePolicy(r, []byte(`{"access":"unknown"}`)); status != 400 {
		t.Fatalf("unknown access status=%d want 400", status)
	}
}

func TestSaveCreatedRoomPolicy(t *testing.T) {
	h := platformHTTPTest(t)
	p := h.p
	now := time.Now().UnixMilli()
	if _, err := p.db.Exec(`INSERT INTO rooms(code,rev,payload,expires) VALUES('CCCCCC',0,'{"phase":"lobby"}',?)`, now+3600000); err != nil {
		t.Fatal(err)
	}
	p.saveCreatedRoomPolicy(context.Background(), []byte(`{"room":{"code":"CCCCCC"}}`), createdRoomPolicy{Listed: true, Access: "code"})
	var listed int
	var access string
	if err := p.db.QueryRow(`SELECT listed,access FROM platform_rooms WHERE code='CCCCCC'`).Scan(&listed, &access); err != nil {
		t.Fatal(err)
	}
	if listed != 1 || access != "code" {
		t.Fatalf("listed=%d access=%s", listed, access)
	}
}
