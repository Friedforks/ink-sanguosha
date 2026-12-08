package main

import (
	"net/http"
	"testing"
	"time"
)

func TestSettingsMergeAndPresencePrivacy(t *testing.T) {
	h := communityHarness(t)
	db := h.p.db
	mux := h.server.Config.Handler.(*http.ServeMux)
	if err := h.p.watchRoutes(mux); err != nil {
		t.Fatal(err)
	}
	if err := h.p.presenceRoutes(mux); err != nil {
		t.Fatal(err)
	}
	a, b, disconnected := newBrowser(t), newBrowser(t), newBrowser(t)
	u := h.register(a, "a@example.com", "甲客")
	v := h.register(b, "b@example.com", "乙客")
	h.register(disconnected, "c@example.com", "丙客")
	h.call(a, "PATCH", "/api/settings", map[string]any{"uid": u, "settings": map[string]string{"ink-motion": "reduce"}}, 200)
	h.call(a, "PATCH", "/api/settings", map[string]any{"uid": u, "settings": map[string]string{"ink-playback-player": "full"}}, 200)
	h.call(a, "PATCH", "/api/settings", map[string]any{"uid": v, "settings": map[string]string{"ink-motion": "full"}}, 409)
	body := h.call(a, "GET", "/api/settings", nil, 200)["settings"].(map[string]any)
	if len(body) != 2 || body["ink-motion"] != "reduce" {
		t.Fatal(body)
	}
	if _, err := db.Exec("INSERT INTO platform_friends VALUES(min(?,?),max(?,?))", u, v, u, v); err != nil {
		t.Fatal(err)
	}
	h.call(a, "POST", "/api/presence/pulse", map[string]string{"room": "TWW456"}, 200)
	read := func(client *http.Client) map[string]any { return h.call(client, "GET", "/api/presence", nil, 200) }
	status := func() map[string]any { return read(b)["friends"].([]any)[0].(map[string]any) }
	if x := status(); x["status"] != "lobby" || x["watchRoom"] != "" {
		t.Fatal(x)
	}
	if x := read(disconnected); len(x["friends"].([]any)) != 0 {
		t.Fatal("stranger saw presence")
	}
	h.persistMatch("ZXS888", u, v, "human")
	if _, err := db.Exec("DELETE FROM platform_archive"); err != nil {
		t.Fatal(err)
	}
	if x := read(a); len(x["recent"].([]any)) != 1 {
		t.Fatal("recent lost with archive", x)
	}
	if _, err := db.Exec(`INSERT INTO platform_matches(id,queue,state,created,deadline,season,room) VALUES('test','ranked:identity5','playing',0,0,1,'TWW456');
 INSERT INTO rooms VALUES ('TWW456',json_object('phase','playing','platformMatchId','test','seats',json_array(json_object('kind','human','owner',?))),?)`, u, time.Now().Add(time.Hour).UnixMilli()); err != nil {
		t.Fatal(err)
	}
	h.call(a, "PATCH", "/api/profile", map[string]any{"privacy": map[string]bool{"friendSpectate": true}}, 200)
	if x := status(); x["status"] != "playing" || x["watchRoom"] != "TWW456" {
		t.Fatal(x)
	}
	h.call(a, "PATCH", "/api/profile", map[string]any{"privacy": map[string]bool{"invisible": true, "friendSpectate": true}}, 200)
	if x := status(); x["status"] != "offline" || x["watchRoom"] != "" {
		t.Fatal("invisibility breached", x)
	}
	if _, err := db.Exec("INSERT INTO platform_blocks VALUES(?,?)", u, v); err != nil {
		t.Fatal(err)
	}
	if x := read(b); len(x["friends"].([]any)) != 0 || len(x["recent"].([]any)) != 0 {
		t.Fatal("block breached")
	}
}
