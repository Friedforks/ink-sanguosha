package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"log"
	"math/bits"
	"net/http"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

const tournamentSchema = `
CREATE TABLE IF NOT EXISTS platform_tournaments(
 id TEXT PRIMARY KEY,owner TEXT NOT NULL,name TEXT NOT NULL,format TEXT NOT NULL,state TEXT NOT NULL,
 capacity INTEGER NOT NULL,rounds INTEGER NOT NULL,round INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS tournament_host_one ON platform_tournaments(owner) WHERE state IN ('registering','checkin','running');
CREATE TABLE IF NOT EXISTS platform_event_entries(
 event TEXT NOT NULL REFERENCES platform_tournaments(id),uid TEXT NOT NULL,seed INTEGER NOT NULL,checked INTEGER NOT NULL DEFAULT 0,
 score INTEGER NOT NULL DEFAULT 0,eliminated INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(event,uid),UNIQUE(event,seed));
CREATE TABLE IF NOT EXISTS platform_event_pairs(
 event TEXT NOT NULL,round INTEGER NOT NULL,board INTEGER NOT NULL,a TEXT NOT NULL,b TEXT,match_id TEXT UNIQUE REFERENCES platform_matches(id),
 result TEXT,PRIMARY KEY(event,round,board));
`

type tournament struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Format     string `json:"format"`
	State      string `json:"state"`
	Capacity   int    `json:"capacity"`
	Rounds     int    `json:"rounds"`
	Round      int    `json:"round"`
	Owner      bool   `json:"owner"`
	Registered int    `json:"registered"`
}
type tournamentEntry struct {
	UID        string `json:"-"`
	Name       string `json:"name"`
	Seed       int    `json:"seed"`
	Score      int    `json:"halfPoints"`
	Tie        int    `json:"opponentHalfPoints"`
	Checked    bool   `json:"checked"`
	Eliminated bool   `json:"eliminated"`
	Mine       bool   `json:"mine"`
}
type tournamentBoard struct {
	Round  int    `json:"round"`
	Board  int    `json:"board"`
	A      string `json:"a"`
	B      string `json:"b,omitempty"`
	Result string `json:"result,omitempty"`
	Room   string `json:"room,omitempty"`
}

func (p *platform) tournamentRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(tournamentSchema); err != nil {
		return err
	}
	mux.HandleFunc("GET /api/tournaments", p.tournamentHTTP)
	mux.HandleFunc("POST /api/tournaments", p.tournamentHTTP)
	mux.HandleFunc("GET /api/tournaments/{id}", p.tournamentHTTP)
	mux.HandleFunc("POST /api/tournaments/{id}/{op}", p.tournamentHTTP)
	go func() {
		t := time.NewTicker(2 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-p.ctx.Done():
				return
			case now := <-t.C:
				if err := p.advanceTournaments(p.ctx, now.UnixMilli()); err != nil && p.ctx.Err() == nil {
					log.Printf("tournament: %v", err)
				}
			}
		}
	}()
	return nil
}

type tournamentScanner interface{ Scan(...any) error }

func scanTournament(row tournamentScanner) (v tournament, err error) {
	err = row.Scan(&v.ID, &v.Name, &v.Format, &v.State, &v.Capacity, &v.Rounds, &v.Round, &v.Owner, &v.Registered)
	return
}

const tournamentFields = `SELECT t.id,t.name,t.format,t.state,t.capacity,t.rounds,t.round,t.owner=?,(SELECT count(*) FROM platform_event_entries e WHERE e.event=t.id) FROM platform_tournaments t `

func (p *platform) tournamentHTTP(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	id, op := r.PathValue("id"), r.PathValue("op")
	now := time.Now().UnixMilli()
	if r.Method == "POST" {
		var in struct {
			Name, Format     string
			Capacity, Rounds int
		}
		if !platformInput(w, r, &in) {
			return
		}
		var err error
		if id == "" {
			id, err = p.createTournament(ctx, uid, in.Name, in.Format, in.Capacity, in.Rounds, now)
		} else {
			err = p.tournamentAction(ctx, uid, id, op, now)
		}
		if err != nil {
			matchReply(w, nil, err)
			return
		}
	}
	if id == "" {
		rows, err := p.db.QueryContext(ctx, tournamentFields+" ORDER BY t.created DESC LIMIT 100", uid)
		if err != nil {
			matchReply(w, nil, err)
			return
		}
		defer rows.Close()
		events := []tournament{}
		for rows.Next() {
			e, err := scanTournament(rows)
			if err != nil {
				matchReply(w, nil, err)
				return
			}
			events = append(events, e)
		}
		matchReply(w, map[string]any{"events": events}, rows.Err())
		return
	}
	tx, err := p.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		matchReply(w, nil, err)
		return
	}
	defer tx.Rollback()
	ev, err := scanTournament(tx.QueryRowContext(ctx, tournamentFields+" WHERE t.id=?", uid, id))
	if errors.Is(err, sql.ErrNoRows) {
		err = matchProblem{404, "赛事不存在。"}
	}
	if err != nil {
		matchReply(w, nil, err)
		return
	}
	seats, err := eventStandings(ctx, tx, id, uid)
	if err != nil {
		matchReply(w, nil, err)
		return
	}
	rows, err := tx.QueryContext(ctx, `SELECT b.round,b.board,pa.handle,coalesce(pb.handle,''),coalesce(b.result,''),
 CASE WHEN (b.a=? OR b.b=?) AND m.state IN('playing','ended') THEN coalesce(m.room,'') ELSE '' END
 FROM platform_event_pairs b JOIN platform_accounts pa ON pa.uid=b.a LEFT JOIN platform_accounts pb ON pb.uid=b.b
 LEFT JOIN platform_matches m ON m.id=b.match_id WHERE event=? ORDER BY b.round,b.board`, uid, uid, id)
	if err != nil {
		matchReply(w, nil, err)
		return
	}
	boards := []tournamentBoard{}
	for rows.Next() {
		var b tournamentBoard
		if err = rows.Scan(&b.Round, &b.Board, &b.A, &b.B, &b.Result, &b.Room); err != nil {
			rows.Close()
			matchReply(w, nil, err)
			return
		}
		boards = append(boards, b)
	}
	err = rows.Err()
	rows.Close()
	matchReply(w, map[string]any{"event": ev, "standings": seats, "boards": boards}, err)
}
func (p *platform) createTournament(ctx context.Context, uid, name, format string, capacity, rounds int, now int64) (string, error) {
	name = strings.TrimSpace(name)
	if utf8.RuneCountInString(name) < 2 || utf8.RuneCountInString(name) > 40 || capacity < 2 || capacity > 128 {
		return "", matchProblem{400, "赛事名称需 2–40 字，人数需 2–128。"}
	}
	switch format {
	case "swiss":
		if rounds < 1 || rounds > min(12, capacity-1) {
			return "", matchProblem{400, "瑞士轮轮数无效。"}
		}
	case "single_elim":
		rounds = bits.Len(uint(capacity - 1))
	case "round_robin":
		rounds = capacity - 1 + capacity%2
	default:
		return "", matchProblem{400, "未知赛制。"}
	}
	id := rand.Text()
	res, err := p.db.ExecContext(ctx, `INSERT INTO platform_tournaments(id,owner,name,format,state,capacity,rounds,created) VALUES(?,?,?,?,'registering',?,?,?) ON CONFLICT DO NOTHING`, id, uid, name, format, capacity, rounds, now)
	if err != nil {
		return "", err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return "", matchProblem{409, "请先完成你已创建的赛事。"}
	}
	return id, nil
}
func (p *platform) tournamentAction(ctx context.Context, uid, id, op string, now int64) error {
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var state, owner, format string
	var cap, rounds int
	err = tx.QueryRowContext(ctx, "SELECT state,owner,capacity,format,rounds FROM platform_tournaments WHERE id=?", id).Scan(&state, &owner, &cap, &format, &rounds)
	if errors.Is(err, sql.ErrNoRows) {
		return matchProblem{404, "赛事不存在。"}
	}
	if err != nil {
		return err
	}
	switch op {
	case "register":
		if state != "registering" {
			return matchProblem{409, "报名已截止。"}
		}
		var already bool
		var n int
		if err = tx.QueryRowContext(ctx, "SELECT count(*),coalesce(max(uid=?),0) FROM platform_event_entries WHERE event=?", uid, id).Scan(&n, &already); err != nil {
			return err
		}
		if already {
			return nil
		}
		if n >= cap {
			return matchProblem{409, "赛事报名已满。"}
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO platform_event_entries(event,uid,seed) SELECT ?,?,coalesce(max(seed),0)+1 FROM platform_event_entries WHERE event=?`, id, uid, id)
	case "checkin":
		if state != "checkin" {
			return matchProblem{409, "签到尚未开放或已结束。"}
		}
		var available bool
		err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM platform_event_entries WHERE event=? AND uid=?) AND NOT EXISTS(SELECT 1 FROM platform_tickets WHERE uid=?) AND NOT EXISTS(SELECT 1 FROM platform_event_locks WHERE uid=? AND event!=?)`, id, uid, uid, uid, id).Scan(&available)
		if err != nil {
			return err
		}
		if !available {
			return matchProblem{409, "请先报名并离开其他匹配或赛事。"}
		}
		if _, err = tx.ExecContext(ctx, "INSERT OR IGNORE INTO platform_event_locks(uid,event) VALUES(?,?)", uid, id); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE platform_event_entries SET checked=1 WHERE event=? AND uid=?", id, uid)
	case "withdraw":
		if state != "registering" && state != "checkin" {
			return matchProblem{409, "比赛开始后不能撤销签到。"}
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM platform_event_locks WHERE uid=? AND event=?", uid, id); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "DELETE FROM platform_event_entries WHERE uid=? AND event=?", uid, id)
	case "open-checkin", "start", "cancel":
		if owner != uid {
			return matchProblem{403, "只有赛事组织者可执行此操作。"}
		}
		switch op {
		case "open-checkin":
			if state != "registering" {
				return matchProblem{409, "当前不能开放签到。"}
			}
			_, err = tx.ExecContext(ctx, "UPDATE platform_tournaments SET state='checkin' WHERE id=?", id)
		case "cancel":
			if state != "registering" && state != "checkin" {
				return matchProblem{409, "比赛开始后不能取消。"}
			}
			if _, err = tx.ExecContext(ctx, "DELETE FROM platform_event_locks WHERE event=?", id); err != nil {
				return err
			}
			_, err = tx.ExecContext(ctx, "UPDATE platform_tournaments SET state='cancelled' WHERE id=?", id)
		case "start":
			if state != "checkin" {
				return matchProblem{409, "请先开放签到。"}
			}
			var n int
			if err = tx.QueryRowContext(ctx, "SELECT count(*) FROM platform_event_entries WHERE event=? AND checked=1", id).Scan(&n); err != nil {
				return err
			}
			if n < 2 {
				return matchProblem{409, "至少需要两人签到。"}
			}
			if format == "round_robin" {
				rounds = n - 1 + n%2
			} else if format == "single_elim" {
				rounds = bits.Len(uint(n - 1))
			} else {
				rounds = min(rounds, n-1)
			}
			_, err = tx.ExecContext(ctx, "UPDATE platform_tournaments SET state='running',rounds=? WHERE id=?", rounds, id)
			if err == nil {
				err = scheduleRound(ctx, tx, id, format, 1, now)
			}
		}
	default:
		return matchProblem{404, "未知赛事操作。"}
	}
	if err != nil {
		return err
	}
	return tx.Commit()
}
func eventStandings(ctx context.Context, tx *sql.Tx, id, uid string) ([]tournamentEntry, error) {
	rows, err := tx.QueryContext(ctx, `SELECT e.uid,a.handle,e.seed,e.score,e.checked,e.eliminated,e.uid=?,
 coalesce((SELECT sum(opp.score) FROM platform_event_pairs g JOIN platform_event_entries opp ON opp.event=g.event AND opp.uid=CASE WHEN g.a=e.uid THEN g.b ELSE g.a END WHERE g.event=e.event AND (g.a=e.uid OR g.b=e.uid) AND g.b IS NOT NULL AND g.result IS NOT NULL),0) AS strength
 FROM platform_event_entries e JOIN platform_accounts a ON a.uid=e.uid WHERE e.event=? ORDER BY e.checked DESC,e.eliminated,e.score DESC,strength DESC,e.seed`, uid, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entries := []tournamentEntry{}
	for rows.Next() {
		var e tournamentEntry
		if err := rows.Scan(&e.UID, &e.Name, &e.Seed, &e.Score, &e.Checked, &e.Eliminated, &e.Mine, &e.Tie); err != nil {
			return nil, err
		}
		entries = append(entries, e)
	}
	return entries, rows.Err()
}

type eventPair struct{ a, b tournamentEntry }

func scheduledPairs(format string, round int, players []tournamentEntry, history map[[2]string]bool) []eventPair {
	key := func(a, b string) [2]string {
		if a > b {
			a, b = b, a
		}
		return [2]string{a, b}
	}
	out := []eventPair{}
	if format == "round_robin" {
		sort.Slice(players, func(i, j int) bool { return players[i].Seed < players[j].Seed })
		if len(players)%2 != 0 {
			players = append(players, tournamentEntry{})
		}
		for i := 1; i < round; i++ {
			last := players[len(players)-1]
			copy(players[2:], players[1:len(players)-1])
			players[1] = last
		}
		for i := 0; i < len(players)/2; i++ {
			a, b := players[i], players[len(players)-1-i]
			if a.UID == "" {
				a, b = b, a
			}
			out = append(out, eventPair{a, b})
		}
		return out
	}
	if len(players)%2 != 0 {
		at := len(players) - 1
		if format == "swiss" {
			for i := at; i >= 0; i-- {
				if !history[key(players[i].UID, "")] {
					at = i
					break
				}
			}
		}
		out = append(out, eventPair{a: players[at]})
		players = append(players[:at], players[at+1:]...)
	}
	for len(players) > 0 {
		pick := 1
		if format == "swiss" {
			for i := 1; i < len(players); i++ {
				if !history[key(players[0].UID, players[i].UID)] {
					pick = i
					break
				}
			}
		}
		out = append(out, eventPair{players[0], players[pick]})
		players = append(players[1:pick], players[pick+1:]...)
	}
	return out
}
func scheduleRound(ctx context.Context, tx *sql.Tx, id, format string, round int, now int64) error {
	standings, err := eventStandings(ctx, tx, id, "")
	if err != nil {
		return err
	}
	players := []tournamentEntry{}
	for _, e := range standings {
		if e.Checked && !e.Eliminated {
			players = append(players, e)
		}
	}
	rows, err := tx.QueryContext(ctx, "SELECT a,coalesce(b,'') FROM platform_event_pairs WHERE event=?", id)
	if err != nil {
		return err
	}
	history := map[[2]string]bool{}
	for rows.Next() {
		var a, b string
		if err = rows.Scan(&a, &b); err != nil {
			rows.Close()
			return err
		}
		if a > b {
			a, b = b, a
		}
		history[[2]string{a, b}] = true
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	for i, pair := range scheduledPairs(format, round, players, history) {
		a, b := pair.a, pair.b
		if b.UID == "" {
			if _, err = tx.ExecContext(ctx, "INSERT INTO platform_event_pairs(event,round,board,a,result) VALUES(?,?,?,?,'bye')", id, round, i+1, a.UID); err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, "UPDATE platform_event_entries SET score=score+2 WHERE event=? AND uid=?", id, a.UID); err != nil {
				return err
			}
			continue
		}
		mid := rand.Text()
		if _, err = tx.ExecContext(ctx, `INSERT INTO platform_matches(id,queue,state,created,deadline,season) VALUES(?,'tournament:duel1v1','forming',?,0,?)`, mid, now, matchSeason(now)); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO platform_event_pairs(event,round,board,a,b,match_id) VALUES(?,?,?,?,?,?)`, id, round, i+1, a.UID, b.UID, mid); err != nil {
			return err
		}
		for seat, e := range []tournamentEntry{a, b} {
			if _, err = tx.ExecContext(ctx, "INSERT INTO platform_match_players(match_id,uid,seat,handle,accepted) VALUES(?,?,?,?,1)", mid, e.UID, seat, e.Name); err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, `INSERT INTO platform_tickets(uid,handle,queue,entered,group_ip,device,score,match_id) VALUES(?,?,'tournament:duel1v1',?,'','',0,?)`, e.UID, e.Name, now, mid); err != nil {
				return err
			}
		}
	}
	_, err = tx.ExecContext(ctx, "UPDATE platform_tournaments SET round=? WHERE id=?", round, id)
	return err
}
func (p *platform) advanceTournaments(ctx context.Context, now int64) error {
	ids, err := matchIDs(ctx, p.db, "SELECT id FROM platform_tournaments WHERE state='running'")
	if err != nil {
		return err
	}
	for _, id := range ids {
		if err = p.advanceTournament(ctx, id, now); err != nil {
			return err
		}
	}
	return nil
}
func (p *platform) advanceTournament(ctx context.Context, id string, now int64) error {
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var format string
	var round, rounds int
	err = tx.QueryRowContext(ctx, "SELECT format,round,rounds FROM platform_tournaments WHERE id=? AND state='running'", id).Scan(&format, &round, &rounds)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	rows, err := tx.QueryContext(ctx, `SELECT g.board,g.a,g.b,m.state,pa.won,pb.won,e1.seed,e2.seed FROM platform_event_pairs g JOIN platform_matches m ON m.id=g.match_id
 JOIN platform_match_players pa ON pa.match_id=m.id AND pa.uid=g.a JOIN platform_match_players pb ON pb.match_id=m.id AND pb.uid=g.b
 JOIN platform_event_entries e1 ON e1.event=g.event AND e1.uid=g.a JOIN platform_event_entries e2 ON e2.event=g.event AND e2.uid=g.b
 WHERE g.event=? AND g.round=? AND g.result IS NULL`, id, round)
	if err != nil {
		return err
	}
	type ended struct {
		board, as, bs int
		a, b, result  string
		wa, wb        sql.NullBool
	}
	games := []ended{}
	pending := false
	for rows.Next() {
		var g ended
		var state string
		if err = rows.Scan(&g.board, &g.a, &g.b, &state, &g.wa, &g.wb, &g.as, &g.bs); err != nil {
			rows.Close()
			return err
		}
		if state != "ended" && state != "abandoned" {
			pending = true
			continue
		}
		games = append(games, g)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	for _, g := range games {
		sa, sb, result := 1, 1, "draw"
		eliminated := ""
		if g.wa.Bool {
			sa, sb, result, eliminated = 2, 0, "a", g.b
		} else if g.wb.Bool {
			sa, sb, result, eliminated = 0, 2, "b", g.a
		} else if format == "single_elim" {
			// The published seed breaks draws; no organiser can inject a result.
			eliminated = g.b
			if g.as > g.bs {
				eliminated = g.a
			}
			result = "draw-seed"
		}
		if format != "single_elim" {
			eliminated = ""
		}
		if _, err = tx.ExecContext(ctx, "UPDATE platform_event_pairs SET result=? WHERE event=? AND round=? AND board=?", result, id, round, g.board); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `UPDATE platform_event_entries SET score=score+CASE WHEN uid=? THEN ? ELSE ? END, eliminated=(uid=?) WHERE event=? AND uid IN(?,?)`, g.a, sa, sb, eliminated, id, g.a, g.b); err != nil {
			return err
		}
	}
	if !pending {
		if round >= rounds {
			if _, err = tx.ExecContext(ctx, "UPDATE platform_tournaments SET state='ended' WHERE id=?", id); err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, "DELETE FROM platform_event_locks WHERE event=?", id); err != nil {
				return err
			}
		} else if err = scheduleRound(ctx, tx, id, format, round+1, now); err != nil {
			return err
		}
	}
	return tx.Commit()
}
