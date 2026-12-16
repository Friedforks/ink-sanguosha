package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
)

const initialSigma = 25.0 / 3
const seasonMillis = int64(70 * 24 * time.Hour / time.Millisecond)

func matchSeason(now int64) int {
	epoch := time.Date(2026, 1, 5, 0, 0, 0, 0, time.UTC).UnixMilli()
	return max(1, 1+int((now-epoch)/seasonMillis))
}

type skillRating struct {
	Queue  string  `json:"queue"`
	Season int     `json:"season"`
	Mu     float64 `json:"mu"`
	Sigma  float64 `json:"sigma"`
	Games  int     `json:"games"`
	Wins   int     `json:"wins"`
	RP     int     `json:"rp"`
	Rank   string  `json:"rank"`
}

func ratingRP(r skillRating) int { return max(0, int(math.Round(100*(r.Mu-3*r.Sigma)))) }
func visibleRating(r *skillRating) {
	r.RP = ratingRP(*r)
	if strings.HasPrefix(r.Queue, "casual:") || strings.HasPrefix(r.Queue, "newbie:") {
		r.Rank = "休闲"
		return
	}
	if r.Games < 5 {
		r.Rank = "定级中"
		return
	}
	tiers := []string{"士卒", "伍长", "什长", "校尉", "都尉", "中郎将", "将军", "大将军", "大都督"}
	levels := []int{0, 600, 1000, 1400, 1800, 2200, 2600, 3100, 3600}
	tier := len(levels) - 1
	for tier > 0 && r.RP < levels[tier] {
		tier--
	}
	r.Rank = tiers[tier]
	if tier < len(tiers)-1 {
		part := min(2, (r.RP-levels[tier])*3/(levels[tier+1]-levels[tier]))
		r.Rank += []string{" III", " II", " I"}[part]
	}
}
func readRating(ctx context.Context, tx *sql.Tx, uid, queue string, season int) (skillRating, error) {
	r := skillRating{Queue: queue, Season: season, Mu: 25, Sigma: initialSigma}
	var previous int
	err := tx.QueryRowContext(ctx, `SELECT season,mu,sigma,games,wins FROM platform_ratings WHERE uid=? AND queue=? AND season<=? ORDER BY season DESC LIMIT 1`, uid, queue, season).Scan(&previous, &r.Mu, &r.Sigma, &r.Games, &r.Wins)
	if errors.Is(err, sql.ErrNoRows) {
		return r, nil
	}
	if err != nil {
		return r, err
	}
	if previous < season {
		gap := float64(season - previous)
		r.Mu = 25 + math.Pow(.7, gap)*(r.Mu-25)
		r.Sigma = math.Min(initialSigma, math.Sqrt(r.Sigma*r.Sigma+6.25*gap))
		r.Games = 0
		r.Wins = 0
	}
	return r, nil
}
func (p *platform) ratings(ctx context.Context, uid string) ([]skillRating, error) {
	rows, err := p.db.QueryContext(ctx, `SELECT queue,season,mu,sigma,games,wins FROM platform_ratings WHERE uid=? AND queue LIKE 'ranked:%' ORDER BY season DESC,queue`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []skillRating{}
	for rows.Next() {
		var r skillRating
		if err := rows.Scan(&r.Queue, &r.Season, &r.Mu, &r.Sigma, &r.Games, &r.Wins); err != nil {
			return nil, err
		}
		visibleRating(&r)
		out = append(out, r)
	}
	return out, rows.Err()
}

type rankedMember struct {
	uid, camp      string
	left, won, bot bool
	before, after  skillRating
}
type ratingTeam struct {
	camp                   string
	mu, variance, strength float64
	rank                   int
}

// Weng–Lin Plackett–Luce full pairing, with equal ranks for losing camps.
// A virtual camp member offsets asymmetric team sizes. The optional calibrated
// prior is a fixed log-odds offset in units of mu and is never awarded points.
func rateMatch(members []rankedMember, winner string, prior map[string]float64) {
	teams := []ratingTeam{}
	indices := map[string]int{}
	for i := range members {
		m := &members[i]
		m.after = m.before
		m.after.Games++
		m.won = m.camp == winner && !m.left
		if m.won {
			m.after.Wins++
		}
		at, ok := indices[m.camp]
		if !ok {
			at = len(teams)
			indices[m.camp] = at
			t := ratingTeam{camp: m.camp, rank: 1, mu: prior[m.camp]}
			if winner == "和局" || m.camp == winner {
				t.rank = 0
			}
			teams = append(teams, t)
		}
		// Center team contributions around the common prior mean so an untested
		// five-player side and a single renegade start with equal base strength.
		teams[at].mu += m.before.Mu - 25
		teams[at].variance += m.before.Sigma * m.before.Sigma
	}
	var total float64
	for _, t := range teams {
		total += t.variance + math.Pow(25.0/6, 2)
	}
	c := math.Sqrt(total)
	for i := range teams {
		teams[i].strength = math.Exp(teams[i].mu / c)
	}
	for _, t := range teams {
		var gradient, curvature float64
		for _, q := range teams {
			if q.rank > t.rank {
				continue
			}
			denom := 0.
			ties := 0.
			for _, k := range teams {
				if k.rank >= q.rank {
					denom += k.strength
				}
				if k.rank == q.rank {
					ties++
				}
			}
			prob := t.strength / denom
			observed := 0.
			if t.camp == q.camp {
				observed = 1
			}
			gradient += (observed - prob) / ties
			curvature += prob * (1 - prob) / ties
		}
		for i := range members {
			m := &members[i]
			if m.camp != t.camp {
				continue
			}
			v := m.before.Sigma * m.before.Sigma
			m.after.Mu = m.before.Mu + v/c*gradient
			m.after.Sigma = m.before.Sigma * math.Sqrt(math.Max(1-v/(c*c)*math.Sqrt(t.variance)/c*curvature, .0001))
			if m.left {
				m.after.Mu = math.Min(m.after.Mu, m.before.Mu) - 1.5
			}
			visibleRating(&m.after)
		}
	}
}
func (p *platform) settleFinished(ctx context.Context, now int64) error {
	if err := p.takeOfflineSeats(ctx, now); err != nil {
		return err
	}
	// Take only terminal rooms found by the durable signal; also recover after
	// a crash, including when a decision timed out while all clients were away.
	rows, err := p.db.QueryContext(ctx, `SELECT m.id,m.room,mp.uid,json_extract(r.payload,'$.phase'),coalesce(json_extract(r.payload,'$.timer.expires'),0),r.expires,
 coalesce((SELECT json_extract(s.value,'$.ai.provider') IN ('matchbot','ink-v16') OR json_extract(s.value,'$.trustee')=1 FROM json_each(r.payload,'$.seats') s WHERE s.key=json_extract(r.payload,'$.game.decision.seat')),0)
 FROM platform_matches m JOIN platform_match_players mp ON mp.match_id=m.id AND mp.seat=0 LEFT JOIN rooms r ON r.code=m.room WHERE m.state='playing'`)
	if err != nil {
		return err
	}
	type candidate struct {
		id, room, uid string
		phase         sql.NullString
		deadline      int64
		expires       sql.NullInt64
		auto          bool
	}
	pending := []candidate{}
	for rows.Next() {
		var c candidate
		if err := rows.Scan(&c.id, &c.room, &c.uid, &c.phase, &c.deadline, &c.expires, &c.auto); err != nil {
			rows.Close()
			return err
		}
		if !c.phase.Valid || c.phase.String == "ended" || c.expires.Int64 <= now || c.auto || (c.deadline > 0 && c.deadline <= now) {
			pending = append(pending, c)
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	for _, c := range pending {
		if c.phase.String == "ended" {
			if err := p.settleOne(ctx, c.id, now); err != nil {
				return err
			}
			continue
		}
		if !c.phase.Valid || c.expires.Int64 <= now {
			tx, err := p.db.BeginTx(ctx, nil)
			if err != nil {
				return err
			}
			_, err = tx.ExecContext(ctx, "UPDATE platform_matches SET state='abandoned',finished=? WHERE id=? AND state='playing'", now, c.id)
			if err == nil {
				_, err = tx.ExecContext(ctx, "DELETE FROM platform_tickets WHERE match_id=?", c.id)
			}
			if err != nil {
				tx.Rollback()
				return err
			}
			if err = tx.Commit(); err != nil {
				return err
			}
			continue
		}
		// state uses the existing authoritative timer and CAS; simultaneous client
		// or WS heartbeat cannot spend a second stored decision.
		op := "state"
		if c.auto {
			op = "tick"
		}
		if _, _, err := p.rules.command(ctx, c.uid, map[string]any{"op": op, "code": c.room, "visible": c.auto}); err != nil {
			return err
		}
	}
	return nil
}
func (p *platform) settleOne(ctx context.Context, id string, now int64) error {
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var queue, winner, raw string
	var season int
	err = tx.QueryRowContext(ctx, `SELECT m.queue,m.season,json_extract(r.payload,'$.game.winner'),json_extract(r.payload,'$.game.players')
 FROM platform_matches m JOIN rooms r ON r.code=m.room WHERE m.id=? AND m.state='playing'
 AND json_extract(r.payload,'$.phase')='ended' AND json_extract(r.payload,'$.platformMatchId')=m.id`, id).Scan(&queue, &season, &winner, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var players []struct{ Role, Faction string }
	if err = json.Unmarshal([]byte(raw), &players); err != nil {
		return err
	}
	f, ok := matchFormat(queue)
	if !ok || len(players) != f.Size || winner == "" {
		return errors.New("invalid engine match result")
	}
	winner = strings.TrimSuffix(winner, "胜利")
	rows, err := tx.QueryContext(ctx, `SELECT mp.uid,mp.seat,mp.left_early,b.uid IS NOT NULL FROM platform_match_players mp LEFT JOIN platform_match_bots b ON b.match_id=mp.match_id AND b.uid=mp.uid WHERE mp.match_id=? ORDER BY mp.seat`, id)
	if err != nil {
		return err
	}
	members := []rankedMember{}
	for rows.Next() {
		var m rankedMember
		var seat int
		if err = rows.Scan(&m.uid, &seat, &m.left, &m.bot); err != nil {
			rows.Close()
			return err
		}
		if seat < 0 || seat >= len(players) {
			rows.Close()
			return errors.New("invalid seat")
		}
		m.camp = players[seat].Role
		if m.camp == "主公" || m.camp == "忠臣" {
			m.camp = "主公与忠臣"
		}
		if m.camp == "" && f.Mode == "kingdoms" {
			m.camp = players[seat].Faction
		}
		if m.camp == "" && winner == "和局" {
			m.camp = fmt.Sprintf("席位%d", seat)
		}
		members = append(members, m)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	if len(members) != len(players) {
		return errors.New("incomplete match roster")
	}
	foundWinner := winner == "和局"
	for i := range members {
		m := &members[i]
		if m.camp == winner {
			foundWinner = true
		}
		m.before, err = readRating(ctx, tx, m.uid, queue, season)
		if err != nil {
			return err
		}
	}
	if !foundWinner {
		return errors.New("winner missing from match roster")
	}
	priors := map[string]float64{}
	if f.Mode == "identity" || f.Mode == "military8" || f.Mode == "kingdoms" {
		// Weekly calibration, using only prior completed matches and Laplace
		// smoothing. A given camp counts once per match regardless of seat count.
		cutoff := now - (now % (7 * 86400000))
		history, err := tx.QueryContext(ctx, `SELECT camp,count(*),sum(won) FROM (SELECT mp.camp camp,max(mp.won) won FROM platform_match_players mp JOIN platform_matches m ON m.id=mp.match_id WHERE m.queue=? AND m.state='ended' AND m.finished BETWEEN ? AND ? AND mp.camp IS NOT NULL AND m.winner!='和局' GROUP BY mp.match_id,mp.camp) GROUP BY camp`, queue, cutoff-30*86400000, cutoff)
		if err != nil {
			return err
		}
		for history.Next() {
			var camp string
			var n, w float64
			if err = history.Scan(&camp, &n, &w); err != nil {
				history.Close()
				return err
			}
			if n >= 20 {
				priors[camp] = 4 * math.Log((w+1)/(n-w+1))
			}
		}
		err = history.Err()
		history.Close()
		if err != nil {
			return err
		}
	}
	rateMatch(members, winner, priors)
	for _, m := range members {
		if !m.bot && !m.left {
			if _, err = tx.ExecContext(ctx, "INSERT INTO platform_reputation(uid,score) VALUES(?,100) ON CONFLICT(uid) DO UPDATE SET score=min(100,score+1)", m.uid); err != nil {
				return err
			}
		}
		if !m.bot && !strings.HasPrefix(queue, "tournament:") {
			if _, err = tx.ExecContext(ctx, `INSERT INTO platform_ratings(uid,queue,season,mu,sigma,games,wins,peak) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(uid,queue,season) DO UPDATE SET mu=excluded.mu,sigma=excluded.sigma,games=excluded.games,wins=excluded.wins,peak=max(platform_ratings.peak,excluded.peak)`, m.uid, queue, season, m.after.Mu, m.after.Sigma, m.after.Games, m.after.Wins, m.after.RP); err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, `INSERT INTO platform_rating_history(match_id,uid,queue,season,mu_before,sigma_before,mu_after,sigma_after,at)VALUES(?,?,?,?,?,?,?,?,?)`, id, m.uid, queue, season, m.before.Mu, m.before.Sigma, m.after.Mu, m.after.Sigma, now); err != nil {
				return err
			}
		}
		if _, err = tx.ExecContext(ctx, "UPDATE platform_match_players SET camp=?,won=? WHERE match_id=? AND uid=?", m.camp, m.won, id, m.uid); err != nil {
			return err
		}
	}
	if err = flagMatch(ctx, tx, id, queue, now); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "UPDATE platform_matches SET state='ended',finished=?,winner=? WHERE id=?", now, winner, id); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM platform_tickets WHERE match_id=?", id); err != nil {
		return err
	}
	return tx.Commit()
}
