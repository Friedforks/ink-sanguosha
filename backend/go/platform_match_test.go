package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func mmTestPlatform(t *testing.T, file string) *platform {
	t.Helper()
	s, err := openStorage(file, filepath.Join("..", "..", "drizzle"), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	_, err = s.db.Exec(matchSchema + `CREATE TABLE IF NOT EXISTS platform_accounts(uid TEXT PRIMARY KEY,handle TEXT);CREATE TABLE IF NOT EXISTS platform_friends(a TEXT,b TEXT);
 CREATE TABLE IF NOT EXISTS platform_party_members(uid TEXT PRIMARY KEY,party TEXT);CREATE TABLE IF NOT EXISTS platform_guild_members(uid TEXT PRIMARY KEY,gid TEXT);`)
	if err != nil {
		t.Fatal(err)
	}
	p := &platform{db: s.db, ctx: context.Background()}
	if err = p.opsRoutes(http.NewServeMux()); err != nil {
		t.Fatal(err)
	}
	return p
}
func mmUsers(t *testing.T, p *platform, n int, queue string, now int64) []string {
	t.Helper()
	uids := []string{}
	for i := 0; i < n; i++ {
		uid := fmt.Sprintf("%064x", i+1)
		handle := fmt.Sprintf("验收%d", i+1)
		if _, err := p.db.Exec("INSERT OR IGNORE INTO platform_accounts(uid,handle) VALUES(?,?)", uid, handle); err != nil {
			t.Fatal(err)
		}
		if err := p.enqueue(p.ctx, uid, queue, fmt.Sprint(i), "", now); err != nil {
			t.Fatal(err)
		}
		uids = append(uids, uid)
	}
	return uids
}
func TestMatchingConfirmationClockAndCooldown(t *testing.T) {
	p := mmTestPlatform(t, ":memory:")
	now := time.Now().UnixMilli()
	users := mmUsers(t, p, 5, "casual:identity5", now)
	if err := p.scanMatchQueue(p.ctx, now); err != nil {
		t.Fatal(err)
	}
	for attempt := 0; attempt < 3; attempt++ {
		state, err := p.matchState(p.ctx, users[0], now)
		if err != nil || state.Status != "ready" || state.Deadline != now+10000 {
			t.Fatalf("ready state %+v: %v", state, err)
		}
		if err = p.ready(p.ctx, "outsider", state.ID, true, now); err == nil {
			t.Fatal("outsider accepted")
		}
		for _, member := range users[1:] {
			if err = p.ready(p.ctx, member, state.ID, true, now); err != nil {
				t.Fatal(err)
			}
		}
		if attempt == 1 {
			now += 10000
			// Keep this readiness test independent from 60s casual bot fill.
			_, err = p.db.Exec("UPDATE platform_tickets SET entered=?", now)
			if err != nil {
				t.Fatal(err)
			}
			if err = p.scanMatchQueue(p.ctx, now); err != nil {
				t.Fatal(err)
			}
		} else {
			if err = p.ready(p.ctx, users[0], state.ID, false, now); err != nil {
				t.Fatal(err)
			}
		}
		idle, err := p.matchState(p.ctx, users[0], now)
		if err != nil {
			t.Fatal(err)
		}
		want := []int64{60000, 180000, 600000}[attempt]
		if idle.Cooldown-now != want {
			t.Fatalf("cooldown = %+v", idle)
		}
		saved, err := p.matchState(p.ctx, users[1], now)
		if err != nil || saved.Status != "queued" {
			t.Fatalf("queue not restored: %+v", saved)
		}
		if err = p.enqueue(p.ctx, users[0], "casual:identity5", "1", "", now); err == nil {
			t.Fatal("cooldown bypass")
		}
		now = idle.Cooldown
		if err = p.enqueue(p.ctx, users[0], "casual:identity5", "1", "", now); err != nil {
			t.Fatal(err)
		}
		if err = p.scanMatchQueue(p.ctx, now); err != nil {
			t.Fatal(err)
		}
	}
}
func TestMatchedGameRestartsAndSettlesExactlyOnce(t *testing.T) {
	file := filepath.Join(t.TempDir(), "match.sqlite")
	p := mmTestPlatform(t, file)
	now := time.Now().UnixMilli()
	members := mmUsers(t, p, 5, "casual:identity5", now)
	if err := p.scanMatchQueue(p.ctx, now); err != nil {
		t.Fatal(err)
	}
	state, _ := p.matchState(p.ctx, members[0], now)
	for _, m := range members {
		if err := p.ready(p.ctx, m, state.ID, true, now); err != nil {
			t.Fatal(err)
		}
	}
	starts := 0
	engine := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Code    string
			Data    map[string]any
			Members []matchCandidate
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		if r.URL.Path == "/match-lobby" {
			json.NewEncoder(w).Encode(map[string]any{"room": map[string]any{"code": in.Code, "phase": "lobby"}})
			return
		}
		if in.Data["op"] != "start" {
			t.Errorf("unexpected command %v", in.Data)
			return
		}
		starts++
		if _, err := p.db.Exec("UPDATE rooms SET payload=json_set(payload,'$.phase','playing') WHERE code=?", in.Data["code"]); err != nil {
			t.Error(err)
		}
		if starts == 1 {
			w.WriteHeader(503)
			return
		} // simulate an interrupted reply after commit
		fmt.Fprint(w, "{}")
	}))
	defer engine.Close()
	p.rules = &bridge{url: engine.URL, client: engine.Client()}
	if err := p.openMatch(p.ctx, state.ID, now); err == nil {
		t.Fatal("expected interrupted startup")
	}
	p2 := mmTestPlatform(t, file)
	p2.rules = p.rules
	if err := p2.openMatch(p2.ctx, state.ID, now); err != nil {
		t.Fatal(err)
	}
	current, err := p2.matchState(p2.ctx, members[0], now)
	if err != nil || current.Room == "" || starts != 1 {
		t.Fatalf("duplicate or missing room %+v starts=%d, err=%v", current, starts, err)
	}
	if status, _ := p2.matchAccess(p2.ctx, "outsider", current.Room, "ws"); status != 403 {
		t.Fatal("nonmember view accepted")
	}
	if status, _ := p2.matchAccess(p2.ctx, members[0], current.Room, "rematch"); status != 403 {
		t.Fatal("rank room mutation accepted")
	}
	if status, _ := p2.matchAccess(p2.ctx, members[1], current.Room, "act"); status != 0 {
		t.Fatal("participant action refused")
	}
	_, err = p2.db.Exec(`UPDATE rooms SET payload=json_set(payload,'$.phase','ended','$.game',json(?)) WHERE code=?`, `{"winner":"反贼","players":[{"role":"主公"},{"role":"忠臣"},{"role":"反贼"},{"role":"反贼"},{"role":"内奸"}]}`, current.Room)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err = p2.settleFinished(p2.ctx, now+1); err != nil {
			t.Fatal(err)
		}
	}
	var wins, games int
	var mu float64
	err = p2.db.QueryRow("SELECT wins,games,mu FROM platform_ratings WHERE uid=? AND queue='casual:identity5'", members[2]).Scan(&wins, &games, &mu)
	if err != nil || wins != 1 || games != 1 || mu <= 25 {
		t.Fatalf("winner wins=%d games=%d mu=%g err=%v", wins, games, mu, err)
	}
	if visible, err := p2.ratings(p2.ctx, members[2]); err != nil || len(visible) > 0 {
		t.Fatal("casual MMR should stay hidden", visible, err)
	}
	var count int
	err = p2.db.QueryRow("SELECT count(*) FROM platform_rating_history").Scan(&count)
	if err != nil || count != 5 {
		t.Fatalf("ledger count %d / %v", count, err)
	}
}
func TestTeamRatingUsesPlacementAndSoftReset(t *testing.T) {
	// OpenSkill Weng–Lin Plackett–Luce with beta=25/6, tau=0; neutral 1v1 fixture.
	members := []rankedMember{{camp: "冷色", before: skillRating{Mu: 25, Sigma: initialSigma}}, {camp: "暖色", before: skillRating{Mu: 25, Sigma: initialSigma}}}
	rateMatch(members, "冷色", nil)
	if math.Abs(members[0].after.Mu-27.6352313835) > .0001 || math.Abs(members[1].after.Mu-22.3647686165) > .0001 {
		t.Fatal(members)
	}
	members[0].left = true
	rateMatch(members, "冷色", nil)
	if members[0].after.Mu >= 25 || members[0].won {
		t.Fatal("leaver was rewarded")
	}
	p := mmTestPlatform(t, ":memory:")
	if _, err := p.db.Exec("INSERT INTO platform_ratings VALUES('u','ranked:identity5',1,35,4,10,5,900)"); err != nil {
		t.Fatal(err)
	}
	tx, _ := p.db.BeginTx(context.Background(), &sql.TxOptions{ReadOnly: true})
	defer tx.Rollback()
	r, err := readRating(context.Background(), tx, "u", "ranked:identity5", 2)
	if err != nil || r.Mu != 32 || r.Games != 0 || r.Sigma <= 4 {
		t.Fatalf("%+v %v", r, err)
	}
	visibleRating(&r)
	if !strings.Contains(r.Rank, "定级") {
		t.Fatal(r)
	}
}

func TestMatchingKeepsConsentingPartiesTogether(t *testing.T) {
	p := mmTestPlatform(t, ":memory:")
	now := time.Now().UnixMilli()
	users := mmUsers(t, p, 4, "casual:team2v2", now)
	if _, err := p.db.Exec("DELETE FROM platform_tickets"); err != nil {
		t.Fatal(err)
	}
	for i, uid := range users {
		if _, err := p.db.Exec("INSERT INTO platform_party_members(uid,party) VALUES(?,?)", uid, fmt.Sprint(i/2)); err != nil {
			t.Fatal(err)
		}
	}
	for i, uid := range users {
		if err := p.enqueueGroup(p.ctx, uid, "casual:team2v2", "", "", fmt.Sprint(i/2), now); err != nil {
			t.Fatal(err)
		}
		if i == 2 {
			if err := p.scanMatchQueue(p.ctx, now); err != nil {
				t.Fatal(err)
			}
			s, _ := p.matchState(p.ctx, uid, now)
			if s.Status != "queued" {
				t.Fatal("incomplete party launched", s)
			}
		}
	}
	if err := p.scanMatchQueue(p.ctx, now); err != nil {
		t.Fatal(err)
	}
	s, _ := p.matchState(p.ctx, users[0], now)
	if s.Status != "ready" {
		t.Fatal(s)
	}
	for i, uid := range users {
		var seat int
		if err := p.db.QueryRow("SELECT seat FROM platform_match_players WHERE match_id=? AND uid=?", s.ID, uid).Scan(&seat); err != nil {
			t.Fatal(err)
		}
		if (seat == 0 || seat == 3) != (i < 2) {
			t.Fatal("party split", seat, i)
		}
	}
}
