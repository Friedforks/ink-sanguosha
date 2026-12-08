package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestWeeklyLeaderboardRejectsClientScoresAndKeepsBest(t *testing.T) {
	h := startAccounts(t)
	if err := h.p.practiceRoutes(h.server.Config.Handler.(*http.ServeMux)); err != nil {
		t.Fatal(err)
	}
	browser := newBrowser(t)
	week := weekMonday(time.Now())
	body := map[string]any{"week": week, "choices": []string{"solve"}}
	h.call(browser, "POST", "/api/practice/weekly", body, 401)
	user := h.register(browser, "practice@example.com", "练兵")
	rules := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var row struct {
			UID     string
			Week    string
			Choices []string
		}
		if err := json.NewDecoder(r.Body).Decode(&row); err != nil || row.UID != user || r.URL.Path != "/validate-puzzle" || row.Week != week {
			http.Error(w, "bridge", 500)
			return
		}
		if row.Choices[0] != "solve" {
			http.Error(w, "invalid", 422)
			return
		}
		platformJSON(w, weeklyScore{Turns: 1, HPLoss: 0, Actions: len(row.Choices)})
	}))
	defer rules.Close()
	h.p.rules = &bridge{url: rules.URL, token: "test", client: rules.Client()}
	h.call(browser, "POST", "/api/practice/weekly", map[string]any{"week": week, "turns": 1}, 400)
	h.call(browser, "POST", "/api/practice/weekly", map[string]any{"week": "2000-01-03", "choices": []string{"solve"}}, 400)
	h.call(browser, "POST", "/api/practice/weekly", map[string]any{"week": week, "choices": []string{"forged"}}, 422)
	h.call(browser, "POST", "/api/practice/weekly", body, 200)
	h.call(browser, "POST", "/api/practice/weekly", body, 200)
	h.call(browser, "POST", "/api/practice/weekly", map[string]any{"week": week, "choices": []string{"solve", "redundant"}}, 200)
	result := h.call(newBrowser(t), "GET", "/api/practice/weekly", nil, 200)
	entries := result["entries"].([]any)
	if len(entries) != 1 || entries[0].(map[string]any)["actions"] != float64(1) || entries[0].(map[string]any)["handle"] != "练兵" {
		t.Fatal(result)
	}
	if weekMonday(time.Date(2027, 1, 3, 23, 59, 59, 0, time.UTC)) != "2026-12-28" {
		t.Fatal("week boundary")
	}
}
