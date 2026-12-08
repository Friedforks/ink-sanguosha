package main

import (
	"database/sql"
	"fmt"
	"testing"
	"time"
)

func TestMatchCluesRequireHumanReview(t *testing.T) {
	p := mmTestPlatform(t, ":memory:")
	now := time.Now().UnixMilli()
	tx, err := p.db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(q, args...); err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < 4; i++ {
		id := fmt.Sprintf("m%d", i)
		state := "ended"
		var room any
		if i == 3 {
			state = "playing"
			room = "ABCDE2"
		}
		exec("INSERT INTO platform_matches(id,queue,state,created,deadline,room,season,finished,winner) VALUES(?,'ranked:identity5',?, ?,0,?,1,?,'反贼')", id, state, now-86400000, room, now-86400000)
		for j, uid := range []string{"a", "b", "c", "d", "e"} {
			camp := []string{"主公与忠臣", "主公与忠臣", "反贼", "反贼", "内奸"}[j]
			exec("INSERT INTO platform_match_players(match_id,uid,seat,handle,accepted,left_early,camp,won) VALUES(?,?,?,?,1,?,?,?)", id, uid, j, uid, i == 3 && j == 1, camp, camp == "反贼")
		}
	}
	exec(`INSERT INTO rooms(code,rev,payload,expires) VALUES('ABCDE2',5,'{"platformMatchId":"m3","phase":"ended","seats":[{"timeoutCount":4},{},{},{},{}],"game":{"stats":{"pairs":[{"from":0,"to":1,"damage":5},{"from":0,"to":0,"damage":10},{"from":2,"to":0,"damage":7}]}}}',?)`, now+5000)
	for i := 0; i < 2; i++ {
		if err := flagMatch(p.ctx, tx, "m3", "ranked:identity5", now); err != nil {
			t.Fatal(err)
		}
	}
	var reports, audit, penalties int
	if err = tx.QueryRow("SELECT (SELECT count(*) FROM platform_reports),(SELECT count(*) FROM platform_audit),(SELECT count(*) FROM platform_sanctions)").Scan(&reports, &audit, &penalties); err != nil || reports != 23 || reports != audit || penalties != 0 {
		t.Fatal(reports, audit, penalties, err)
	}
	var rid int
	if err = tx.QueryRow("SELECT report FROM platform_match_flags WHERE uid='a' AND signal='friendly'").Scan(&rid); err != nil {
		t.Fatal(err)
	}
	if err = reviewReputation(p.ctx, tx, rid, 12); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO platform_sanctions(id,uid,kind,reason,until,report) VALUES(2,'a','ranked','复核成立',?,?)", now+60000, rid)
	var score int
	if err = tx.QueryRow("SELECT score FROM platform_reputation WHERE uid='a'").Scan(&score); err != nil || score != 88 {
		t.Fatal(score, err)
	}
	for i := 0; i < 2; i++ {
		if err = restoreReviewCredit(p.ctx, tx, 2); err != nil {
			t.Fatal(err)
		}
	}
	if err = tx.QueryRow("SELECT score FROM platform_reputation WHERE uid='a'").Scan(&score); err != nil || score != 100 {
		t.Fatal(score, err)
	}
	if err = tx.QueryRow("SELECT score FROM platform_reputation WHERE uid='b'").Scan(&score); err != sql.ErrNoRows {
		t.Fatal("flag alone affected the accused")
	}
}

func TestMatchingPartyParityAndSizeDifference(t *testing.T) {
	pool := []matchCandidate{{party: "one", partySize: 2, score: 400}, {party: "one", partySize: 2, score: 410}, {score: 400}, {score: 425}}
	f := matchFormats["team2v2"]
	if got := partySeats(pool, 0, "ranked:team2v2", f, 29999, 4, 200); got != nil {
		t.Fatal("premature singles match", got)
	}
	if got := partySeats(pool, 0, "ranked:team2v2", f, 30000, 4, 200); len(got) != 4 || got[0] != 0 || got[3] != 1 {
		t.Fatal("late solo matching", got)
	}
	pool[2].party = "two"
	pool[3].party = "two"
	pool[2].partySize = 2
	pool[3].partySize = 2
	if got := partySeats(pool, 0, "ranked:team2v2", f, 0, 4, 200); len(got) != 4 || got[3] != 1 {
		t.Fatal("equal parties rejected", got)
	}
	pool[1].score = 2600
	if got := partySeats(pool, 0, "ranked:team2v2", f, 60001, 4, 4000); got != nil {
		t.Fatal("rank gap ignored", got)
	}
}
