package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"time"
)

type weekendTable struct {
	Title string `json:"title"`
	Mode  string `json:"mode"`
	Size  int    `json:"size"`
	Draft string `json:"draft"`
}

func weekendAt(now time.Time) *weekendTable {
	now = now.UTC()
	if now.Weekday() != time.Saturday && now.Weekday() != time.Sunday {
		return nil
	}
	_, week := now.ISOWeek()
	modes := []weekendTable{{"自由选将 · 军争", "identity", 8, "free"}, {"经典国战", "kingdoms", 8, "random"}, {"统率三军", "team3v3", 6, "random"}}
	return &modes[(week-1)%len(modes)]
}
func (s *service) weekendRoom(w http.ResponseWriter, r *http.Request) {
	var in struct{ Name string }
	if !platformInput(w, r, &in) {
		return
	}
	event := weekendAt(time.Now())
	if event == nil {
		problem(w, 409, "本周末活动尚未开放。")
		return
	}
	data, _ := json.Marshal(map[string]any{"op": "create", "name": in.Name, "mode": event.Mode, "size": event.Size, "ruleset": "all", "draftMode": event.Draft})
	r.Body = io.NopCloser(bytes.NewReader(data))
	r.ContentLength = int64(len(data))
	s.command(w, r)
}
func (p *platform) lobbyState(w http.ResponseWriter, r *http.Request) {
	now := time.Now()
	var playing, waiting int
	rows, err := p.db.QueryContext(r.Context(), `SELECT code FROM rooms WHERE expires>? AND json_extract(payload,'$.phase')='playing'`, now.UnixMilli())
	if err != nil {
		platformFailure(w)
		return
	}
	for rows.Next() {
		var code string
		if rows.Scan(&code) != nil {
			_ = rows.Close()
			platformFailure(w)
			return
		}
		// A playing room only counts while at least one client still holds its
		// live subscription. Abandoned test lobbies stay in SQLite until expiry.
		if p.hub == nil || p.hub.active(code) {
			playing++
		}
	}
	if rows.Err() != nil {
		_ = rows.Close()
		platformFailure(w)
		return
	}
	_ = rows.Close()
	if err := p.db.QueryRowContext(r.Context(), `SELECT count(*) FROM platform_tickets WHERE match_id IS NULL`).Scan(&waiting); err != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"playing": playing, "queued": waiting, "weekend": weekendAt(now)})
}
