package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"
)

func communityHarness(t *testing.T) *accountHarness {
	t.Helper()
	h := startAccounts(t)
	db := h.p.db
	_, err := db.Exec(`CREATE TABLE rooms(code TEXT PRIMARY KEY,payload TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE replay_frames(room TEXT,match INTEGER,rev INTEGER,full_frame TEXT,info TEXT);
 CREATE TABLE platform_friends(a TEXT,b TEXT);CREATE TABLE platform_blocks(owner TEXT,target TEXT);` + platformArchiveSchema + matchSchema)
	if err != nil {
		t.Fatal(err)
	}
	mux := h.server.Config.Handler.(*http.ServeMux)
	if err = h.p.opsRoutes(mux); err != nil {
		t.Fatal(err)
	}
	if err = h.p.communityRoutes(mux); err != nil {
		t.Fatal(err)
	}
	return h
}
func (h *accountHarness) persistMatch(code, a, b, kind string) {
	h.t.Helper()
	now := time.Now().UnixMilli()
	db := h.p.db
	payload := map[string]any{"mode": "identity", "phase": "playing", "matchNumber": 1, "seats": []any{map[string]any{"kind": "human", "owner": a}, map[string]any{"kind": kind, "owner": b}},
		"game": map[string]any{"mode": "identity", "winner": "内奸", "players": []any{map[string]any{"role": "内奸", "hero": "于吉", "alive": true}, map[string]any{"role": "主公", "hero": "曹操", "alive": false}},
			"stats": map[string]any{"seats": []any{map[string]any{"dealt": 4, "kills": 1, "maxTurnKills": 3, "wonLordDuel": true}, map[string]any{}}}}}
	raw, _ := json.Marshal(payload)
	_, err := db.Exec("INSERT INTO rooms VALUES(?,?,?)", code, string(raw), now+3600000)
	if err != nil {
		h.t.Fatal(err)
	}
	_, err = db.Exec(`INSERT INTO replay_frames VALUES(?,1,1,?, '{"complete":true,"mode":"identity"}')`, code, fmt.Sprintf(`{"at":%d,"winner":"内奸"}`, now))
	if err != nil {
		h.t.Fatal(err)
	}
	_, err = db.Exec(`UPDATE rooms SET payload=json_set(payload,'$.phase','ended') WHERE code=?`, code)
	if err != nil {
		h.t.Fatal(err)
	}
}
func TestGrowthArchiveAndTaskClaims(t *testing.T) {
	h := communityHarness(t)
	a, b := newBrowser(t), newBrowser(t)
	u := h.register(a, "q@example.net", "青锋")
	v := h.register(b, "s@example.net", "守城")
	h.persistMatch("QWE111", u, v, "human")
	h.persistMatch("QWE112", u, v, "ai")
	path := "/api/growth"
	read := func() map[string]any { return h.call(a, "GET", path, nil, 200)["progress"].(map[string]any) }
	x := read()
	if x["games"] != float64(1) || x["xp"] != float64(20) || x["wins"] != float64(1) || len(x["achievements"].([]any)) != 2 {
		t.Fatal("bad ledger", x)
	}
	if x = h.call(b, "GET", path, nil, 200)["progress"].(map[string]any); x["xp"] != float64(7) {
		t.Fatal("custom loss", x)
	}
	q := read()["tasks"].([]any)[0].(map[string]any)
	claim := map[string]any{"action": "claim", "id": q["id"], "period": q["period"]}
	h.call(a, "POST", path, claim, 200)
	h.call(a, "POST", path, claim, 200)
	h.call(a, "POST", path, map[string]any{"action": "claim", "id": "week.games", "period": q["period"]}, 409)
	if read()["xp"] != float64(25) {
		t.Fatal("task replay changed balance")
	}
	h.call(a, "POST", path, map[string]string{"action": "equip", "id": "achievement:triple", "slot": "title"}, 200)
	h.call(b, "POST", path, map[string]string{"action": "equip", "id": "achievement:triple", "slot": "title"}, 403)
	if _, err := h.p.db.Exec("DELETE FROM platform_archive"); err != nil {
		t.Fatal(err)
	}
	if read()["xp"] != float64(25) {
		t.Fatal("archive pruning erased growth")
	}
	h.call(newBrowser(t), "GET", path, nil, 401)
}
func TestGuildPartyMembershipChannelsAndModeration(t *testing.T) {
	h := communityHarness(t)
	a, b, c := newBrowser(t), newBrowser(t), newBrowser(t)
	uid := h.register(a, "a@example.net", "军师")
	v := h.register(b, "b@example.net", "参谋")
	w := h.register(c, "c@example.net", "先锋")
	post := func(client *http.Client, op string, fields map[string]any, status int) {
		if fields == nil {
			fields = map[string]any{}
		}
		fields["action"] = op
		h.call(client, "POST", "/api/community", fields, status)
	}
	state := func(client *http.Client) map[string]any { return h.call(client, "GET", "/api/community", nil, 200) }
	create := map[string]any{"name": "八阵军团", "tag": "八阵"}
	post(a, "guild.create", create, 403)
	for i := 0; i < 5; i++ {
		h.persistMatch(fmt.Sprintf("TWW%03d", i), uid, v, "human")
	}
	post(a, "guild.create", create, 200)
	id := state(a)["myGuild"].([]any)[0].(map[string]any)["id"]
	post(b, "guild.join", map[string]any{"guild": id}, 200)
	post(b, "guild.notice", map[string]any{"text": "越权"}, 403)
	msg := map[string]string{"text": "留桃", "nonce": "one-msg-123"}
	path := "/api/channel?kind=guild"
	h.call(a, "POST", path, msg, 200)
	h.call(a, "POST", path, msg, 200)
	h.call(c, "GET", path, nil, 403)
	if n := len(h.call(b, "GET", path, nil, 200)["messages"].([]any)); n != 1 {
		t.Fatalf("got %d", n)
	}
	if _, err := h.p.db.Exec("INSERT INTO platform_blocks VALUES(?,?)", v, uid); err != nil {
		t.Fatal(err)
	}
	if n := len(h.call(b, "GET", path, nil, 200)["messages"].([]any)); n != 0 {
		t.Fatal("blocking failed")
	}
	if _, err := h.p.db.Exec("DELETE FROM platform_blocks"); err != nil {
		t.Fatal(err)
	}
	post(a, "guild.leave", nil, 409)
	post(a, "guild.transfer", map[string]any{"target": v}, 200)
	post(b, "guild.kick", map[string]any{"target": uid}, 200)
	h.call(a, "GET", path, nil, 403)
	post(a, "party.create", map[string]any{"size": 2}, 200)
	party := state(a)["party"].([]any)[0].(map[string]any)["id"]
	post(a, "party.invite", map[string]any{"target": v}, 404)
	if _, err := h.p.db.Exec("INSERT INTO platform_friends VALUES(min(?,?),max(?,?)),(min(?,?),max(?,?))", uid, v, uid, v, uid, w, uid, w); err != nil {
		t.Fatal(err)
	}
	for _, peer := range []string{v, w} {
		post(a, "party.invite", map[string]any{"target": peer}, 200)
	}
	post(b, "party.accept", map[string]any{"party": party}, 200)
	post(c, "party.accept", map[string]any{"party": party}, 409)
	h.call(b, "POST", "/api/channel?kind=party", msg, 200)
	h.call(c, "GET", "/api/channel?kind=party", nil, 403)
	post(a, "party.leave", nil, 200)
	h.call(b, "GET", "/api/channel?kind=party", nil, 403)
}
func TestCompetitionChannelRejectsOpponentSpectatorAndDead(t *testing.T) {
	h := communityHarness(t)
	clients := []*http.Client{newBrowser(t), newBrowser(t), newBrowser(t), newBrowser(t)}
	roles := []string{"暖色", "冷色", "冷色", "暖色"}
	seats := []map[string]any{}
	players := []map[string]any{}
	for i, c := range clients {
		uid := h.register(c, fmt.Sprintf("u%d@example.net", i), fmt.Sprintf("先锋%d", i))
		seats = append(seats, map[string]any{"kind": "human", "owner": uid})
		players = append(players, map[string]any{"role": roles[i], "alive": true})
	}
	room, _ := json.Marshal(map[string]any{"mode": "team2v2", "phase": "playing", "seats": seats, "game": map[string]any{"players": players}})
	_, err := h.p.db.Exec("INSERT INTO rooms VALUES('TWW456',?,?)", string(room), time.Now().Add(time.Hour).UnixMilli())
	if err != nil {
		t.Fatal(err)
	}
	path := "/api/channel?kind=team&room=TWW456"
	h.call(clients[0], "POST", path, map[string]string{"text": "留桃", "nonce": "cmd-once-1"}, 200)
	if n := len(h.call(clients[3], "GET", path, nil, 200)["messages"].([]any)); n != 1 {
		t.Fatal("ally missing message")
	}
	if n := len(h.call(clients[1], "GET", path, nil, 200)["messages"].([]any)); n != 0 {
		t.Fatal("other team saw chat")
	}
	extra := newBrowser(t)
	h.register(extra, "watch@example.net", "观战玩家")
	h.call(extra, "GET", path, nil, 403)
	if _, err = h.p.db.Exec(`UPDATE rooms SET payload=json_set(payload,'$.game.players[3].alive',0)`); err != nil {
		t.Fatal(err)
	}
	h.call(clients[3], "GET", path, nil, 403)
}
