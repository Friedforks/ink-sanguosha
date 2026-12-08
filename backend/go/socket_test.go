package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
)

type mockRules struct {
	mu      sync.Mutex
	members map[string]string
	number  int
	now     int
}

func (m *mockRules) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Bearer test-private-token" {
		problem(w, 401, "wrong bridge token")
		return
	}
	var input struct {
		UID    string
		ViewAs any
		Data   struct{ Op string }
	}
	if json.NewDecoder(r.Body).Decode(&input) != nil {
		problem(w, 400, "bad payload")
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	private, member := m.members[input.UID]
	if r.URL.Path == "/command" && input.Data.Op == "create" {
		m.members[input.UID] = "new hand"
		member = true
	}
	if !member {
		problem(w, 403, "membership revoked")
		return
	}
	m.now++
	_ = json.NewEncoder(w).Encode(map[string]any{"room": map[string]any{
		"code": "ABC234", "phase": "lobby", "matchNumber": 1, "serverNow": m.now,
		"game": map[string]any{"hand": []string{private}, "counter": m.number},
	}})
}

func surface(t *testing.T) (*mockRules, *service, *httptest.Server) {
	t.Helper()
	rules := &mockRules{members: map[string]string{userDigest(strings.Repeat("a", 64)): "seat A hand", userDigest(strings.Repeat("b", 64)): "seat B hand"}}
	engine := httptest.NewServer(rules)
	bridge := &bridge{url: engine.URL, token: "test-private-token", client: engine.Client()}
	rooms := newRoomHub(context.Background(), bridge)
	s := &service{rules: bridge, rooms: rooms}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/table", s.command)
	mux.HandleFunc("GET /api/table/ws", s.socket)
	server := httptest.NewServer(mux)
	t.Cleanup(func() { rooms.close(); server.Close(); engine.Close() })
	return rules, s, server
}

func dialRoom(t *testing.T, url, token string) *websocket.Conn {
	t.Helper()
	header := http.Header{}
	header.Set("Cookie", "ink_player="+token)
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(url, "http")+"/api/table/ws?code=abc234", &websocket.DialOptions{HTTPHeader: header})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.CloseNow() })
	return conn
}

type wsFrame struct {
	Type   string
	Seq    int
	Base   int
	Room   json.RawMessage
	Patch  []change
	Status int
}

func readFrame(t *testing.T, socket *websocket.Conn) wsFrame {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	_, data, err := socket.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var msg wsFrame
	if err := json.Unmarshal(data, &msg); err != nil {
		t.Fatal(err)
	}
	return msg
}
func TestSubscribersReceiveOnlyTheirSeatAndResync(t *testing.T) {
	rules, s, server := surface(t)
	aToken, bToken := strings.Repeat("a", 64), strings.Repeat("b", 64)
	a, b := dialRoom(t, server.URL, aToken), dialRoom(t, server.URL, bToken)
	for i, conn := range []*websocket.Conn{a, b} {
		f := readFrame(t, conn)
		own, other := "seat A hand", "seat B hand"
		if i == 1 {
			own, other = other, own
		}
		if f.Type != "snapshot" || f.Seq != 0 || !bytes.Contains(f.Room, []byte(own)) || bytes.Contains(f.Room, []byte(other)) {
			t.Fatalf("wrong initial projection %s", f.Room)
		}
	}
	rules.mu.Lock()
	rules.number = 7
	rules.members[userDigest(aToken)] = "new secret A"
	rules.mu.Unlock()
	s.rooms.changed("ABC234")
	for i, conn := range []*websocket.Conn{a, b} {
		f := readFrame(t, conn)
		patch, _ := json.Marshal(f.Patch)
		if f.Type != "delta" || f.Base != 0 || f.Seq != 1 || !bytes.Contains(patch, []byte("counter")) {
			t.Fatalf("bad delta %s", patch)
		}
		if bytes.Contains(patch, []byte("new secret A")) != (i == 0) {
			t.Fatalf("bad private delta %s", patch)
		}
	}
	// A purely private change must not advance B's sequence.
	rules.mu.Lock()
	rules.members[userDigest(aToken)] = "A updated"
	rules.mu.Unlock()
	s.rooms.changed("ABC234")
	if f := readFrame(t, a); f.Seq != 2 {
		t.Fatalf("A lost private update: %+v", f)
	}
	rules.mu.Lock()
	rules.number = 8
	delete(rules.members, userDigest(aToken))
	rules.mu.Unlock()
	s.rooms.changed("ABC234")
	if f := readFrame(t, b); f.Seq != 2 || f.Base != 1 {
		t.Fatalf("unexpected sequence at B: %+v", f)
	}
	if f := readFrame(t, a); f.Type != "error" || f.Status != 403 {
		t.Fatalf("A retained access: %+v", f)
	}
	b.CloseNow()
	next := dialRoom(t, server.URL, bToken)
	if f := readFrame(t, next); f.Type != "snapshot" || f.Seq != 0 || !bytes.Contains(f.Room, []byte(`"counter":8`)) {
		t.Fatalf("stale reconnect: %s", f.Room)
	}
}

func TestSessionOriginAndPrivateAPI(t *testing.T) {
	_, _, server := surface(t)
	request := func(op, cookie, origin string) *http.Response {
		t.Helper()
		req, _ := http.NewRequest("POST", server.URL+"/api/table", strings.NewReader(`{"op":"`+op+`"}`))
		req.Header.Set("Content-Type", "application/json")
		if cookie != "" {
			req.Header.Set("Cookie", cookie)
		}
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
		return resp
	}
	if r := request("state", "", ""); r.StatusCode != 403 {
		t.Fatalf("anonymous state was %d", r.StatusCode)
	}
	if r := request("create", "", "https://foreign.invalid"); r.StatusCode != 403 {
		t.Fatalf("cross origin was %d", r.StatusCode)
	}
	r := request("create", "", server.URL)
	if r.StatusCode != 200 || len(r.Cookies()) != 1 || r.Header.Get("X-Ink-Transport") != "websocket" {
		t.Fatalf("create %d %+v", r.StatusCode, r.Header)
	}
	cookie := r.Cookies()[0]
	if len(cookie.Value) != 64 || !cookie.HttpOnly || cookie.SameSite != http.SameSiteLaxMode {
		t.Fatalf("invalid cookie settings")
	}
	if req := request("state", cookie.Name+"="+cookie.Value, ""); req.StatusCode != 200 {
		t.Fatalf("issued cookie not accepted")
	}
	if f := readFrame(t, dialRoom(t, server.URL, cookie.Value)); f.Type != "snapshot" {
		t.Fatalf("issued cookie not usable for WS")
	}
	for _, test := range []struct {
		remote, auth string
		status       int
	}{
		{"127.0.0.1:22", "Bearer proper", 204}, {"127.0.0.1:22", "", 403}, {"192.0.2.1:22", "Bearer proper", 403},
	} {
		req := httptest.NewRequest("POST", "/internal/db", nil)
		req.RemoteAddr = test.remote
		req.Header.Set("Authorization", test.auth)
		rec := httptest.NewRecorder()
		privateDB("proper", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })).ServeHTTP(rec, req)
		if rec.Code != test.status {
			t.Fatalf("private gate %s got %d", test.remote, rec.Code)
		}
	}
}

func TestDeltaDistinguishesRemovedAndNull(t *testing.T) {
	before := map[string]any{"keep": "v", "gone": nil, "values": []any{1, 2}, "serverNow": 2}
	after := map[string]any{"keep": nil, "values": []any{1, 4}, "serverNow": 3}
	raw, _ := json.Marshal(roomDelta(before, after))
	want := `[{"op":"remove","path":["gone"]},{"op":"set","path":["keep"],"value":null},{"op":"set","path":["values","1"],"value":4},{"op":"set","path":["serverNow"],"value":3}]`
	if string(raw) != want {
		t.Fatalf("delta\n%s\n%s", raw, want)
	}
	if len(roomDelta(map[string]any{"serverNow": 1}, map[string]any{"serverNow": 2})) != 0 {
		t.Fatal("time emitted a private-only signal")
	}
}
