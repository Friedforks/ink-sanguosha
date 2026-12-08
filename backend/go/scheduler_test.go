package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestRoomClockRunsWhileModelIsWaiting(t *testing.T) {
	// Hold the decision and chat requests open together. The same room must
	// continue running its deadline check, and synchronously release its room
	// registry entry when its last authorized watcher leaves.
	started := make(chan string, 8)
	stopJobs := make(chan struct{})
	engine := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Data struct {
				Op          string
				MatchNumber int
			}
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			return
		}
		select {
		case started <- req.Data.Op:
		case <-r.Context().Done():
			return
		}
		if req.Data.Op == "state" {
			_ = json.NewEncoder(w).Encode(map[string]any{"room": scheduleView{
				Phase: "playing", Match: 5, Model: true, Chat: true, Now: 100, Deadline: 125,
			}})
			return
		}
		if req.Data.MatchNumber != 5 {
			t.Errorf("unfenced scheduling after rematch: %d", req.Data.MatchNumber)
		}
		select {
		case <-r.Context().Done():
		case <-stopJobs:
		}
	}))
	defer engine.Close()
	defer close(stopJobs)
	rules := &bridge{url: engine.URL, token: "test", client: engine.Client()}
	hub := newRoomHub(context.Background(), rules)
	defer hub.close()
	room, _, unsub := hub.subscribe("ABC234", "seat")
	defer unsub()
	_, _, unsub2 := hub.subscribe("ABC234", "second")
	seen := map[string]int{}
	timeout := time.After(2 * time.Second)
	for seen["state"] < 2 || seen["tick"] < 1 || seen["chatTick"] < 1 {
		select {
		case op := <-started:
			seen[op]++
		case <-timeout:
			t.Fatalf("stalled scheduler: %v", seen)
		}
	}
	if seen["tick"] != 1 || seen["chatTick"] != 1 {
		t.Fatalf("duplicate simultaneous jobs %v", seen)
	}
	unsub2()
	if room.ctx.Err() != nil {
		t.Fatal("remaining watcher lost scheduling")
	}
	unsub()
	if room.ctx.Err() == nil {
		t.Fatal("empty room still scheduling")
	}
}
