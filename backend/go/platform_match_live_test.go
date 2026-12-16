package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Exercise the production RPC and the same D1-compatible SQLite interface as
// the launcher. Pure Go deployments can still run the rest of the suite.
func mmRealRules(t *testing.T) (*platform, context.Context) {
	t.Helper()
	root, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "node_modules", "tsx")); err != nil {
		t.Skip("install project Node dependencies to test rule bridge")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
	t.Cleanup(cancel)
	p := mmTestPlatform(t, ":memory:")
	token := strings.Repeat("x", 48)
	store := &storage{db: p.db}
	mux := http.NewServeMux()
	mux.Handle("POST /internal/db", privateDB(token, store))
	db := httptest.NewServer(mux)
	t.Cleanup(db.Close)
	cmd := exec.CommandContext(ctx, "node", "--import", "tsx", "backend/engine.ts")
	cmd.Dir = root
	cmd.Env = append(os.Environ(), "INK_BACKEND_URL="+db.URL, "INK_ENGINE_PORT=0", "INK_BRIDGE_TOKEN="+token, "ROOM_KEY_ENCRYPTION=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	cmd.Stderr = os.Stderr
	if err = cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { cancel(); _ = cmd.Wait() })
	ready := bufio.NewScanner(stdout)
	if !ready.Scan() || !strings.HasPrefix(ready.Text(), "READY ") {
		t.Fatal("rule engine failed to start")
	}
	p.rules = &bridge{url: "http://127.0.0.1:" + strings.TrimPrefix(ready.Text(), "READY "), token: token, client: &http.Client{Timeout: 10 * time.Second}}
	return p, ctx
}

func TestMatchStartsRealRuleEngine(t *testing.T) {
	p, ctx := mmRealRules(t)
	var err error
	now := time.Now().UnixMilli()
	users := mmUsers(t, p, 5, "casual:identity5", now)
	if err = p.scanMatchQueue(ctx, now); err != nil {
		t.Fatal(err)
	}
	state, _ := p.matchState(ctx, users[0], now)
	for _, uid := range users {
		if err = p.ready(ctx, uid, state.ID, true, now); err != nil {
			t.Fatal(err)
		}
	}
	if err = p.openMatch(ctx, state.ID, now); err != nil {
		t.Fatal(err)
	}
	state, _ = p.matchState(ctx, users[1], now)
	if state.Room == "" || state.Status != "playing" {
		t.Fatal(state)
	}
	for step := 0; step < 6; step++ {
		acted := false
		for _, uid := range users {
			status, body, err := p.rules.command(ctx, uid, map[string]any{"op": "state", "code": state.Room})
			if err != nil || status != 200 {
				t.Fatalf("state %d %v", status, err)
			}
			var view struct {
				Room struct {
					Decision *struct {
						ID      string
						Options []struct{ ID string }
					}
				}
			}
			if err = json.Unmarshal(body, &view); err != nil {
				t.Fatal(err)
			}
			if view.Room.Decision == nil {
				continue
			}
			d := view.Room.Decision
			if step < 5 && !strings.HasPrefix(d.Options[0].ID, "hero:") {
				t.Fatalf("unexpected draft %d %s", step, d.Options[0].ID)
			}
			status, body, err = p.rules.command(ctx, uid, map[string]any{"op": "act", "code": state.Room, "decisionId": d.ID, "optionId": d.Options[0].ID})
			if status != 200 || err != nil {
				t.Fatalf("act %d %s %v", status, string(body), err)
			}
			acted = true
			break
		}
		if !acted {
			t.Fatalf("no legal actor at step %d", step)
		}
	}
	var frames int
	if err = p.db.QueryRowContext(ctx, "SELECT count(*) FROM replay_frames WHERE room=?", state.Room).Scan(&frames); err != nil || frames < 6 {
		t.Fatalf("saved frames %d %v", frames, err)
	}
	var seatCount int
	if err = p.db.QueryRowContext(ctx, "SELECT json_array_length(payload,'$.seats') FROM rooms WHERE code=?", state.Room).Scan(&seatCount); err != nil || seatCount != len(users) {
		t.Fatal(fmt.Sprint(seatCount), err)
	}
}

func TestSecondaryWorkerCreatesRoomsAndMaintenancePreservesMatches(t *testing.T) {
	p, ctx := mmRealRules(t)
	secondary := p.rules.url
	offline := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	t.Cleanup(offline.Close)
	p.rules.url = offline.URL
	if err := configurePool(ctx, p.rules, p.db, secondary); err != nil {
		t.Fatal(err)
	}
	status, reply, err := p.rules.command(ctx, strings.Repeat("a", 64), map[string]any{"op": "create", "name": "友人", "size": 5})
	if err != nil || status != http.StatusOK {
		t.Fatalf("secondary failed to create casual room: %d %s %v", status, reply, err)
	}
	now := time.Now().UnixMilli()
	users := mmUsers(t, p, 2, "casual:duel1v1", now)
	if err = p.scanMatchQueue(ctx, now); err != nil {
		t.Fatal(err)
	}
	state, _ := p.matchState(ctx, users[0], now)
	for _, uid := range users {
		if err = p.ready(ctx, uid, state.ID, true, now); err != nil {
			t.Fatal(err)
		}
	}
	setMaintenance := func(value string) {
		t.Helper()
		if _, err := p.db.ExecContext(ctx, "INSERT OR REPLACE INTO platform_flags VALUES('maintenance',?)", value); err != nil {
			t.Fatal(err)
		}
	}
	setMaintenance("on")
	if err = p.matchStep(ctx, now); err != nil {
		t.Fatal(err)
	}
	state, _ = p.matchState(ctx, users[0], now)
	if state.Room != "" || state.Status != "forming" {
		t.Fatalf("confirmed match opened during maintenance: %+v", state)
	}
	setMaintenance("off")
	if err = p.matchStep(ctx, now); err != nil {
		t.Fatal(err)
	}
	state, _ = p.matchState(ctx, users[0], now)
	if state.Room == "" || state.Status != "playing" {
		t.Fatal(state)
	}
	setMaintenance("on")
	r := httptest.NewRequest("POST", "/api/table", nil)
	body, _ := json.Marshal(map[string]string{"op": "state", "code": state.Room})
	done, denied, _ := p.allowCommand(r, users[0], body)
	done()
	if denied != 0 {
		t.Fatalf("maintenance blocked existing player: %d", denied)
	}
	status, _, err = p.rules.command(ctx, users[0], map[string]any{"op": "state", "code": state.Room})
	if status != http.StatusOK || err != nil {
		t.Fatalf("existing match failed on secondary: %d %v", status, err)
	}
}

func TestMatchBotFillTimeoutAndReclaim(t *testing.T) {
	p, ctx := mmRealRules(t)
	now := time.Now().UnixMilli()
	users := mmUsers(t, p, 3, "casual:identity5", now-60000)
	if err := p.scanMatchQueue(ctx, now-1); err != nil {
		t.Fatal(err)
	}
	state, _ := p.matchState(ctx, users[0], now)
	if state.Status != "queued" {
		t.Fatal("early bot fill", state)
	}
	if err := p.scanMatchQueue(ctx, now); err != nil {
		t.Fatal(err)
	}
	state, _ = p.matchState(ctx, users[0], now)
	if state.Bots != 2 {
		t.Fatal(state)
	}
	for _, uid := range users {
		if err := p.ready(ctx, uid, state.ID, true, now); err != nil {
			t.Fatal(err)
		}
	}
	if err := p.openMatch(ctx, state.ID, now); err != nil {
		t.Fatal(err)
	}
	state, _ = p.matchState(ctx, users[0], now)
	code := state.Room
	var bots, players, rev int
	if err := p.db.QueryRow("SELECT count(*) FROM rooms,json_each(payload,'$.seats') WHERE code=? AND json_extract(value,'$.ai.provider')='ink-v16' AND json_extract(value,'$.ai.cipher')=''", code).Scan(&bots); err != nil || bots != 2 {
		t.Fatal(bots, err)
	}
	if err := p.db.QueryRow("SELECT count(*) FROM platform_tickets WHERE match_id=?", state.ID).Scan(&players); err != nil || players != 3 {
		t.Fatal(players, err)
	}
	botActed, auto := false, ""
	for step := 0; step < 36 && (!botActed || auto == ""); step++ {
		var next int
		var before int
		if err := p.db.QueryRow("SELECT json_extract(payload,'$.game.decision.seat'),rev FROM rooms WHERE code=?", code).Scan(&next, &before); err != nil {
			t.Fatal(err)
		}
		if next < 3 {
			// Shorten the real stored deadline without changing the decision ID.
			if _, err := p.db.Exec("UPDATE rooms SET payload=json_set(payload,'$.timer.expires',?),rev=rev+1 WHERE code=?", now-1, code); err != nil {
				t.Fatal(err)
			}
		}
		if err := p.settleFinished(ctx, time.Now().UnixMilli()); err != nil {
			t.Fatal(err)
		}
		if err := p.db.QueryRow("SELECT rev FROM rooms WHERE code=?", code).Scan(&rev); err != nil {
			t.Fatal(err)
		}
		if next >= 3 && rev > before {
			botActed = true
		}
		for _, uid := range users {
			s, err := p.matchState(ctx, uid, now)
			if err != nil {
				t.Fatal(err)
			}
			if s.Trustee {
				auto = uid
				break
			}
		}
	}
	if !botActed || auto == "" {
		t.Fatalf("automatic bot=%v, two timeouts=%v", botActed, auto != "")
	}
	if err := p.setMatchTrustee(ctx, state.ID, auto, false, now); err != nil {
		t.Fatal(err)
	}
	state, _ = p.matchState(ctx, auto, now)
	if state.Trustee {
		t.Fatal("returning player did not reclaim")
	}
	if err := p.setMatchTrustee(ctx, state.ID, auto, true, now); err != nil {
		t.Fatal(err)
	}
	if err := p.setMatchTrustee(ctx, state.ID, auto, true, now); err != nil {
		t.Fatal(err)
	}
	if err := p.setMatchTrustee(ctx, state.ID, auto, false, now); err == nil {
		t.Fatal("leaver reclaimed")
	}
	if status, _ := p.matchAccess(ctx, auto, code, "act"); status != 403 {
		t.Fatal("leaver acted")
	}
	var reputation int
	if err := p.db.QueryRow("SELECT score FROM platform_reputation WHERE uid=?", auto).Scan(&reputation); err != nil || reputation != 90 {
		t.Fatal(reputation, err)
	}
}
