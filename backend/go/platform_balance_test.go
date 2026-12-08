package main

import (
	"encoding/base32"
	"strings"
	"testing"
	"time"
)

func TestBalanceStatsBansAndRealRankedDraft(t *testing.T) {
	h := platformHTTPTest(t)
	live, ctx := mmRealRules(t)
	h.p.rules = live.rules
	adminBrowser := newBrowser(t)
	uid := h.register(adminBrowser, "balance@example.org", "赛季管理员")
	key := []byte("0123456789abcdefghijklmn")
	t.Setenv("INK_ADMIN_HOST", strings.TrimPrefix(h.server.URL, "http://"))
	t.Setenv("INK_ADMIN_UIDS", uid)
	t.Setenv("INK_ADMIN_TOTP", base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(key))
	otp := []string{"X-Ink-Admin-Code", timeCode(key, time.Now().Unix()/30)}
	now := time.Now().UnixMilli()
	season := matchSeason(now)
	route := "/api/admin/balance?mode=duel1v1"
	input := map[string]any{"season": season, "heroes": []string{"曹操"}}
	h.call(newBrowser(t), "PUT", route, input, 401)
	h.call(adminBrowser, "PUT", route, input, 403)
	h.call(adminBrowser, "PUT", route, map[string]any{"season": season, "heroes": []string{"不存在"}}, 400, otp...)
	h.call(adminBrowser, "PUT", route, input, 200, otp...)
	pool := h.call(newBrowser(t), "GET", "/api/balance/bans?mode=duel1v1", nil, 200)
	if pool["heroes"].([]any)[0] != "曹操" {
		t.Fatal(pool)
	}
	var audit int
	if err := h.p.db.QueryRow("SELECT count(*) FROM platform_audit WHERE action='season_bans'").Scan(&audit); err != nil || audit != 1 {
		t.Fatal(audit, err)
	}
	// Exercise Go's actual ranked room allocator and its RPC to the TypeScript engine.
	_, err := live.db.Exec("INSERT INTO platform_season_bans VALUES(?,?,?)", season, "duel1v1", `["曹操"]`)
	if err != nil {
		t.Fatal(err)
	}
	// Qualify both dedicated test players through five completed casual results.
	if _, err = live.db.Exec(`WITH matches(i) AS (VALUES(1),(2),(3),(4),(5))
	INSERT INTO platform_matches(id,queue,state,created,deadline,season) SELECT 'qual-'||i,'casual:duel1v1','ended',0,0,1 FROM matches;
	INSERT INTO platform_match_players(match_id,uid,seat,handle)
	SELECT m.id,printf('%064x',s.i),s.i-1,'测试' FROM platform_matches m CROSS JOIN (SELECT 1 i UNION SELECT 2) s WHERE m.id LIKE 'qual-%';`); err != nil {
		t.Fatal(err)
	}
	users := mmUsers(t, live, 2, "ranked:duel1v1", now)
	if err = live.scanMatchQueue(ctx, now); err != nil {
		t.Fatal(err)
	}
	state, err := live.matchState(ctx, users[0], now)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range users {
		if err = live.ready(ctx, id, state.ID, true, now); err != nil {
			t.Fatal(err)
		}
	}
	if err = live.openMatch(ctx, state.ID, now); err != nil {
		t.Fatal(err)
	}
	state, _ = live.matchState(ctx, users[0], now)
	var banned string
	var missing int
	err = live.db.QueryRow("SELECT json_extract(payload,'$.game.seasonPool.heroes[0]'),(SELECT count(*) FROM json_each(payload,'$.game.competition.pool') WHERE json_extract(value,'$.hero')='曹操') FROM rooms WHERE code=?", state.Room).Scan(&banned, &missing)
	if err != nil || banned != "曹操" || missing != 0 {
		t.Fatal(banned, missing, err)
	}
	// Replay years/seat counts are read only from the terminal authoritative record.
	_, err = h.p.db.Exec(`INSERT INTO platform_archive VALUES('d-1','d','BATTLE',1,'{"mode":"单挑擂台"}',?,'暖色胜利');
 INSERT INTO platform_archive_frames VALUES('d-1',8,'{"winner":"暖色胜利","players":[{"hero":"马超","role":"暖色","deployed":["赵云","马超"]},{"hero":"夏侯惇","role":"冷色","deployed":["夏侯惇"]}]}');`, now)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		result := h.call(newBrowser(t), "GET", "/api/balance?mode=duel1v1&size=2&hero=赵云", nil, 200)
		rows := result["rows"].([]any)
		if len(rows) != 1 {
			t.Fatal(result)
		}
		r := rows[0].(map[string]any)
		if r["wins"] != float64(1) || r["games"] != float64(1) || r["plays"] != float64(1) || r["low"].(float64) >= 1 {
			t.Fatal(r)
		}
	}
	h.call(newBrowser(t), "GET", "/api/balance?hours=0", nil, 400)
}
