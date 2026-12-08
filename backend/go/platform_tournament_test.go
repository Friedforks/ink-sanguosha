package main

import (
	"fmt"
	"testing"
	"time"
)

func TestTournamentSwissRoundsWith32Players(t *testing.T) {
	p := mmTestPlatform(t, ":memory:")
	if _, err := p.db.Exec(tournamentSchema); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UnixMilli()
	id, err := p.createTournament(p.ctx, "host", "春季擂台", "swiss", 32, 3, now)
	if err != nil {
		t.Fatal(err)
	}
	users := []string{}
	for i := 0; i < 32; i++ {
		uid := fmt.Sprintf("%064x", i+1)
		users = append(users, uid)
		if _, err = p.db.Exec("INSERT INTO platform_accounts VALUES(?,?)", uid, fmt.Sprint(i)); err != nil {
			t.Fatal(err)
		}
		if err = p.tournamentAction(p.ctx, uid, id, "register", now); err != nil {
			t.Fatal(err)
		}
	}
	if err = p.tournamentAction(p.ctx, users[1], id, "open-checkin", now); err == nil {
		t.Fatal("non-organizer changed state")
	}
	if err = p.tournamentAction(p.ctx, "host", id, "open-checkin", now); err != nil {
		t.Fatal(err)
	}
	for _, uid := range users {
		if err = p.tournamentAction(p.ctx, uid, id, "checkin", now); err != nil {
			t.Fatal(err)
		}
	}
	if err = p.enqueue(p.ctx, users[0], "casual:identity5", "", "", now); err == nil {
		t.Fatal("concurrent competition admitted")
	}
	if err = p.tournamentAction(p.ctx, "host", id, "start", now); err != nil {
		t.Fatal(err)
	}
	for round := 1; round <= 3; round++ {
		var count int
		p.db.QueryRow("SELECT count(*) FROM platform_event_pairs WHERE event=? AND round=?", id, round).Scan(&count)
		if count != 16 {
			t.Fatalf("round %d got %d boards", round, count)
		}
		// Feed the same trusted terminal match ledger that the ordinary room worker writes.
		if _, err = p.db.Exec("UPDATE platform_match_players SET won=(seat=0) WHERE match_id IN(SELECT match_id FROM platform_event_pairs WHERE event=? AND round=?)", id, round); err != nil {
			t.Fatal(err)
		}
		if _, err = p.db.Exec("UPDATE platform_matches SET state='ended' WHERE id IN(SELECT match_id FROM platform_event_pairs WHERE event=? AND round=?)", id, round); err != nil {
			t.Fatal(err)
		}
		if _, err = p.db.Exec("DELETE FROM platform_tickets WHERE match_id IN(SELECT match_id FROM platform_event_pairs WHERE event=? AND round=?)", id, round); err != nil {
			t.Fatal(err)
		}
		if err = p.advanceTournaments(p.ctx, now); err != nil {
			t.Fatal(err)
		}
		if err = p.advanceTournaments(p.ctx, now); err != nil {
			t.Fatal(err)
		}
	}
	var total, locks, dupes int
	var state string
	p.db.QueryRow("SELECT sum(score) FROM platform_event_entries").Scan(&total)
	p.db.QueryRow("SELECT count(*) FROM platform_event_locks").Scan(&locks)
	p.db.QueryRow("SELECT state FROM platform_tournaments WHERE id=?", id).Scan(&state)
	p.db.QueryRow("SELECT count(*) FROM (SELECT 1 FROM platform_event_pairs GROUP BY min(a,b),max(a,b) HAVING count(*)>1)").Scan(&dupes)
	if total != 96 || locks != 0 || dupes != 0 || state != "ended" {
		t.Fatalf("total %d locks %d dupes %d state %s", total, locks, dupes, state)
	}
}
func TestRoundRobinOpponentsAndByes(t *testing.T) {
	for _, size := range []int{4, 5, 16} {
		seen := map[[2]string]int{}
		for rd := 1; rd <= size-1+size%2; rd++ {
			p := []tournamentEntry{}
			for i := 1; i <= size; i++ {
				p = append(p, tournamentEntry{UID: fmt.Sprint(i), Seed: i})
			}
			for _, b := range scheduledPairs("round_robin", rd, p, nil) {
				a, c := b.a.UID, b.b.UID
				if a > c {
					a, c = c, a
				}
				seen[[2]string{a, c}]++
			}
		}
		for pair, n := range seen {
			if n != 1 {
				t.Fatalf("%v repeated %d", pair, n)
			}
		}
		if len(seen) != size*(size-1)/2+(size%2)*size {
			t.Fatal(size, len(seen))
		}
	}
}
