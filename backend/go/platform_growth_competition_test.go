package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"testing"
	"time"
)

func TestSeasonCosmeticsRequireCompletedPlacementAndUsePeak(t *testing.T) {
	h := communityHarness(t)
	now := time.Date(2027, 7, 12, 0, 0, 0, 0, time.UTC)
	current := matchSeason(now.UnixMilli())
	uid := "wearer"
	for _, v := range []struct {
		season, games, peak int
		queue               string
	}{
		{current - 1, 7, 1810, "ranked:identity8"}, {current - 1, 6, 3110, "ranked:duel1v1"},
		{current - 2, 4, 3700, "ranked:identity8"}, {current - 3, 18, 3900, "casual:identity8"},
		{current, 8, 4100, "ranked:identity8"},
	} {
		if _, err := h.p.db.Exec("INSERT INTO platform_ratings(uid,queue,season,mu,sigma,games,wins,peak) VALUES(?,?,?,25,8,?,1,?)", uid, v.queue, v.season, v.games, v.peak); err != nil {
			t.Fatal(err)
		}
	}
	tx, err := h.p.db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	g, err := h.p.growthData(context.Background(), tx, uid, now)
	if err != nil || len(g.Styles) != 1 || g.Styles[0].ID != fmt.Sprintf("season:%d", current-1) || g.Styles[0].Name != fmt.Sprintf("S%d · 大将军 III", current-1) {
		t.Fatal(err, g.Styles)
	}
	empty, err := h.p.growthData(context.Background(), tx, "other-player", now)
	if err != nil || len(empty.Styles) != 0 {
		t.Fatal(err, empty.Styles)
	}
}

func finishCompetitionFixture(t *testing.T, db *sql.DB, code, mode string, roles []string, alive []bool, fallen [][]string, ranked bool, ts time.Time) {
	t.Helper()
	seats := []map[string]string{}
	players := []map[string]any{}
	stats := []map[string]int{}
	for i, role := range roles {
		seats = append(seats, map[string]string{"kind": "human", "owner": fmt.Sprintf("person%d", i)})
		players = append(players, map[string]any{"role": role, "alive": alive[i], "hero": fmt.Sprintf("武将%d", i)})
		stats = append(stats, map[string]int{"dealt": len(roles) - i})
	}
	body := map[string]any{"mode": mode, "phase": "playing", "seats": seats, "game": map[string]any{"mode": mode, "players": players, "stats": map[string]any{"seats": stats}, "winner": "暖色胜利", "competition": map[string]any{"fallen": fallen}}}
	if ranked {
		body["platformMatchId"] = code
		_, err := db.Exec("INSERT INTO platform_matches(id,queue,state,created,deadline,season) VALUES(?,?,'playing',0,0,1)", code, "ranked:"+mode)
		if err != nil {
			t.Fatal(err)
		}
	}
	raw, _ := json.Marshal(body)
	if _, err := db.Exec("INSERT INTO rooms VALUES(?,?,?)", code, string(raw), ts.Add(time.Hour).UnixMilli()); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO replay_frames VALUES(?,1,1,?,'{"complete":true}')`, code, fmt.Sprintf(`{"at":%d,"winner":"暖色胜利"}`, ts.UnixMilli())); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`UPDATE rooms SET payload=json_set(payload,'$.phase','ended') WHERE code=?`, code); err != nil {
		t.Fatal(err)
	}
}
func TestGrowthDuelAndVanguardGuildWeek(t *testing.T) {
	h := communityHarness(t)
	db := h.p.db
	now := time.Now()
	if _, err := db.Exec("INSERT INTO platform_guilds VALUES('g','八阵','军旗','',0);INSERT INTO platform_guild_members VALUES('person0','g','owner',0)"); err != nil {
		t.Fatal(err)
	}
	finishCompetitionFixture(t, db, "ZXA678", "duel1v1", []string{"暖色", "冷色"}, []bool{true, false}, [][]string{{}, {"甲", "乙", "丙"}}, true, now)
	finishCompetitionFixture(t, db, "ZXC678", "team3v3", []string{"冷色", "冷色", "冷色", "暖色", "暖色", "暖色"}, []bool{true, false, true, true, true, true}, [][]string{{}, {"乙"}, {}, {}, {}, {}}, true, now)
	finishCompetitionFixture(t, db, "ZXD678", "team3v3", []string{"冷色", "冷色", "冷色", "暖色", "暖色", "暖色"}, []bool{true, false, true, false, true, true}, nil, true, now)
	var sweep, wins, points int
	var gid string
	if err := db.QueryRow("SELECT sweep,won,xp,gid FROM platform_growth WHERE queue='ranked:duel1v1' AND uid='person0'").Scan(&sweep, &wins, &points, &gid); err != nil || sweep != 1 || wins != 1 || points != 40 || gid != "g" {
		t.Fatal(err, sweep, wins, points, gid)
	}
	if err := db.QueryRow("SELECT sum(vanguard) FROM platform_growth WHERE queue='ranked:team3v3' AND uid='person4'").Scan(&wins); err != nil || wins != 1 {
		t.Fatal("vanguard", err, wins)
	}
	var teamRows int
	if err := db.QueryRow("SELECT count(*),sum(sweep) FROM platform_growth WHERE queue='ranked:team3v3'").Scan(&teamRows, &sweep); err != nil || teamRows != 12 || sweep != 0 {
		t.Fatal("team seat was evaluated as a duel", err, teamRows, sweep)
	}
	if _, err := db.Exec("DELETE FROM platform_guild_members WHERE uid='person0'"); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow("SELECT sum(won) FROM platform_growth WHERE gid='g' AND ended>=? AND queue LIKE 'ranked:%'", communityWeek(now).UnixMilli()).Scan(&wins); err != nil || wins != 1 {
		t.Fatal("previous guild lost weekly result", err, wins)
	}
}
