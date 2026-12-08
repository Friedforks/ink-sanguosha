package main

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestRuleJournalRealTerminalExport(t *testing.T) {
	p, ctx := mmRealRules(t)
	mux := http.NewServeMux()
	if err := p.replayRoutes(mux); err != nil {
		t.Fatal(err)
	}
	cookies := []string{strings.Repeat("a", 64), strings.Repeat("b", 64), strings.Repeat("c", 64), strings.Repeat("d", 64)}
	uids := make([]string, len(cookies))
	for i, c := range cookies {
		uids[i] = userDigest(c)
	}
	code := ""
	call := func(seat int, op string, fields map[string]any) []byte {
		t.Helper()
		fields["op"] = op
		if code != "" {
			fields["code"] = code
		}
		status, body, err := p.rules.command(ctx, uids[seat], fields)
		if status != 200 || err != nil {
			t.Fatalf("engine op %s returned %d %v", op, status, err)
		}
		return body
	}
	var created struct{ Room struct{ Code string } }
	if err := json.Unmarshal(call(0, "create", map[string]any{"size": 4, "mode": "team2v2", "name": "甲"}), &created); err != nil {
		t.Fatal(err)
	}
	code = created.Room.Code
	for i := range uids {
		if i > 0 {
			call(i, "join", map[string]any{"name": fmt.Sprintf("玩家%d", i)})
		}
		call(i, "seat", map[string]any{"index": i, "kind": "human"})
	}
	call(0, "start", map[string]any{})
	download := func(path, cookie string, want int) []byte {
		t.Helper()
		req := httptest.NewRequest("GET", path, nil)
		req.AddCookie(&http.Cookie{Name: "ink_player", Value: cookie})
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("journal HTTP %d, want %d: %s", w.Code, want, w.Body.String())
		}
		return w.Body.Bytes()
	}
	path := "/api/table/journal/" + code + "/1"
	download(path, cookies[0], 404)
	rng := rand.New(rand.NewPCG(1003, 1392))
	type dec struct {
		Seat    int
		ID      string
		Options []struct{ ID string }
	}
	var winner string
	for steps := 0; steps < 4000; steps++ {
		var decision string
		if err := p.db.QueryRowContext(ctx, `SELECT coalesce(json_extract(payload,'$.game.winner'),''),coalesce(json_extract(payload,'$.game.decision'),'{}') FROM rooms WHERE code=?`, code).Scan(&winner, &decision); err != nil {
			t.Fatal(err)
		}
		if winner != "" {
			break
		}
		var d dec
		if err := json.Unmarshal([]byte(decision), &d); err != nil || len(d.Options) == 0 {
			t.Fatalf("missing decision %v", err)
		}
		choice := d.Options[rng.IntN(len(d.Options))].ID
		call(d.Seat, "act", map[string]any{"decisionId": d.ID, "optionId": choice})
	}
	if winner == "" {
		t.Fatal("game failed to finish")
	}
	download(path, strings.Repeat("e", 64), 404)
	document := download(path, cookies[0], 200)
	var id string
	if err := p.db.QueryRow("SELECT archive FROM ink_rule_archive WHERE trace=(SELECT json_extract(payload,'$.ruleJournal.id') FROM rooms WHERE code=?)", code).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if archived := download("/api/career/journal/"+id, cookies[1], 200); string(archived) != string(document) {
		t.Fatal("archive and room journal differ")
	}
	// Frames are still available through the original endpoint. No rule actions
	// or entropy are added to the shareable visual replay payload.
	tx, err := p.db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	visual, err := replayDocument(tx, id)
	tx.Rollback()
	var replay struct {
		Format  string
		Version int
		Frames  []json.RawMessage
		Steps   []json.RawMessage
	}
	if err != nil || json.Unmarshal(visual, &replay) != nil || replay.Format != "ink-sanguosha-replay" || replay.Version != 1 || len(replay.Frames) == 0 || len(replay.Steps) != 0 {
		t.Fatal("old visual replay schema changed", err)
	}
	file := filepath.Join(t.TempDir(), "complete.json")
	if err := os.WriteFile(file, document, 0600); err != nil {
		t.Fatal(err)
	}
	cmd := exec.CommandContext(ctx, "node", "--import", "tsx", "backend/verify-rules.ts", file)
	cmd.Dir = filepath.Join("..", "..")
	output, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("journal verification: %v %s", err, output)
	}
	var verified struct {
		Winner  string
		Actions int
	}
	if err = json.Unmarshal(output, &verified); err != nil || verified.Winner != winner || verified.Actions < 5 {
		t.Fatalf("%s %v", output, err)
	}
	t.Logf("verified %d committed decisions to %s", verified.Actions, winner)
}
