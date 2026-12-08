package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"net"
	"net/http"
	"slices"
	"strings"
	"time"
)

type queueFormat struct {
	Mode string
	Size int
}

var matchFormats = map[string]queueFormat{
	"identity5": {"identity", 5}, "identity8": {"military8", 8}, "kingdoms": {"kingdoms", 8},
	"duel1v1": {"duel1v1", 2}, "team2v2": {"team2v2", 4}, "team3v3": {"team3v3", 6},
}

func matchFormat(queue string) (queueFormat, bool) {
	kind, format, found := strings.Cut(queue, ":")
	f, ok := matchFormats[format]
	return f, found && ok && (kind == "casual" || kind == "ranked" || queue == "newbie:identity5" || queue == "tournament:duel1v1")
}

const reviewCreditSchema = `CREATE TABLE IF NOT EXISTS platform_reputation(uid TEXT PRIMARY KEY,score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 100));
CREATE TABLE IF NOT EXISTS platform_review_credit(report INTEGER PRIMARY KEY,uid TEXT NOT NULL,loss INTEGER NOT NULL,balance_before INTEGER NOT NULL,restored INTEGER NOT NULL DEFAULT 0);`

const matchSchema = reviewCreditSchema + `
CREATE TABLE IF NOT EXISTS platform_season_bans(season INTEGER NOT NULL,mode TEXT NOT NULL,heroes TEXT NOT NULL,PRIMARY KEY(season,mode));
CREATE TABLE IF NOT EXISTS platform_matches(
 id TEXT PRIMARY KEY, queue TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL, deadline INTEGER NOT NULL,
 room TEXT UNIQUE, season INTEGER NOT NULL, finished INTEGER, winner TEXT);
CREATE INDEX IF NOT EXISTS match_state_idx ON platform_matches(state,deadline);
CREATE TABLE IF NOT EXISTS platform_tickets(
 uid TEXT PRIMARY KEY, handle TEXT NOT NULL, queue TEXT NOT NULL, entered INTEGER NOT NULL,
 group_ip TEXT NOT NULL, device TEXT NOT NULL, score REAL NOT NULL, match_id TEXT REFERENCES platform_matches(id));
CREATE INDEX IF NOT EXISTS ticket_queue_idx ON platform_tickets(queue,match_id,entered);
CREATE TABLE IF NOT EXISTS platform_ticket_groups(uid TEXT PRIMARY KEY REFERENCES platform_tickets(uid) ON DELETE CASCADE,party TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS platform_match_flags(match_id TEXT NOT NULL,uid TEXT NOT NULL,signal TEXT NOT NULL,report INTEGER NOT NULL,PRIMARY KEY(match_id,uid,signal));
CREATE TABLE IF NOT EXISTS platform_event_locks(uid TEXT PRIMARY KEY, event TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS platform_match_players(
 match_id TEXT NOT NULL REFERENCES platform_matches(id),uid TEXT NOT NULL,seat INTEGER NOT NULL,handle TEXT NOT NULL,
 accepted INTEGER NOT NULL DEFAULT 0,left_early INTEGER NOT NULL DEFAULT 0,camp TEXT,won INTEGER,
 PRIMARY KEY(match_id,uid), UNIQUE(match_id,seat));
CREATE INDEX IF NOT EXISTS match_player_uid ON platform_match_players(uid,match_id);
CREATE TABLE IF NOT EXISTS platform_match_presence(match_id TEXT NOT NULL,uid TEXT NOT NULL,seen INTEGER NOT NULL,PRIMARY KEY(match_id,uid),
 FOREIGN KEY(match_id,uid) REFERENCES platform_match_players(match_id,uid));
CREATE TABLE IF NOT EXISTS platform_match_bots(match_id TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(match_id,uid),
 FOREIGN KEY (match_id,uid) REFERENCES platform_match_players(match_id,uid));
CREATE TABLE IF NOT EXISTS platform_queue_declines(uid TEXT NOT NULL, at INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS match_declines_idx ON platform_queue_declines(uid,at);
CREATE TABLE IF NOT EXISTS platform_ratings(uid TEXT NOT NULL,queue TEXT NOT NULL,season INTEGER NOT NULL,
 mu REAL NOT NULL,sigma REAL NOT NULL,games INTEGER NOT NULL,wins INTEGER NOT NULL,peak INTEGER NOT NULL,PRIMARY KEY(uid,queue,season));
CREATE TABLE IF NOT EXISTS platform_rating_history(match_id TEXT NOT NULL, uid TEXT NOT NULL, queue TEXT NOT NULL, season INTEGER NOT NULL,
 mu_before REAL NOT NULL, sigma_before REAL NOT NULL,mu_after REAL NOT NULL,sigma_after REAL NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(match_id,uid));
`

type matchState struct {
	Status     string `json:"status"`
	Queue      string `json:"queue,omitempty"`
	ID         string `json:"id,omitempty"`
	Room       string `json:"room,omitempty"`
	Deadline   int64  `json:"deadline,omitempty"`
	Accepted   bool   `json:"accepted,omitempty"`
	Cooldown   int64  `json:"cooldownUntil,omitempty"`
	Bots       int    `json:"bots,omitempty"`
	Trustee    bool   `json:"trustee,omitempty"`
	Reputation int    `json:"reputation"`
}
type matchProblem struct {
	status  int
	message string
}

func (m matchProblem) Error() string { return m.message }
func matchReply(w http.ResponseWriter, v any, err error) {
	if err != nil {
		var m matchProblem
		if errors.As(err, &m) {
			problem(w, m.status, m.message)
		} else {
			log.Printf("match operation: %v", err)
			problem(w, 500, "匹配服务暂时无法完成操作。")
		}
		return
	}
	noCache(w)
	_ = json.NewEncoder(w).Encode(v)
}
func matchNetwork(remote string) string {
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		return ""
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return ""
	}
	if v := ip.To4(); v != nil {
		return userDigest(v.Mask(net.CIDRMask(24, 32)).String())
	}
	return userDigest(ip.Mask(net.CIDRMask(64, 128)).String())
}
func (p *platform) matchRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(matchSchema); err != nil {
		return err
	}
	for _, route := range []string{"GET /api/match/state", "GET /api/match/ratings", "POST /api/match/queue", "POST /api/match/ready", "POST /api/match/cancel", "POST /api/match/withdraw", "POST /api/match/reclaim"} {
		mux.HandleFunc(route, p.matchHTTP)
	}
	go func() {
		tick := time.NewTicker(time.Second)
		defer tick.Stop()
		for {
			select {
			case <-p.ctx.Done():
				return
			case now := <-tick.C:
				if err := p.matchStep(p.ctx, now.UnixMilli()); err != nil && p.ctx.Err() == nil {
					log.Printf("match scheduler: %v", err)
				}
			}
		}
	}()
	return nil
}
func (p *platform) matchHTTP(w http.ResponseWriter, r *http.Request) {
	if !sameOrigin(r) {
		problem(w, 403, "请求来源无效。")
		return
	}
	uid, ok := p.accountUID(r)
	if !ok {
		problem(w, 401, "请先登录账号。")
		return
	}
	ctx, now := r.Context(), time.Now().UnixMilli()
	if r.URL.Path == "/api/match/ratings" {
		data, err := p.ratings(ctx, uid)
		matchReply(w, map[string]any{"ratings": data}, err)
		return
	}
	if r.Method == "POST" {
		var req struct {
			Queue, ID, Device, Party string
			Accept                   *bool
		}
		if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
			problem(w, 415, "请使用 JSON。")
			return
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
			problem(w, 400, "请求格式错误。")
			return
		}
		var err error
		switch r.URL.Path {
		case "/api/match/queue":
			on, e := p.maintenance(ctx)
			if e != nil {
				platformFailure(w)
				return
			}
			if on {
				problem(w, 503, "维护期间暂停新排队。")
				return
			}
			kind := "queue"
			if strings.HasPrefix(req.Queue, "ranked:") {
				kind = "ranked"
			}
			denied, e := p.sanctioned(r, uid, kind)
			if e != nil {
				matchReply(w, nil, e)
				return
			}
			if denied {
				problem(w, 403, "当前账号受到匹配限制。")
				return
			}
			if kind == "ranked" {
				queueDenied, e := p.sanctioned(r, uid, "queue")
				if e != nil {
					matchReply(w, nil, e)
					return
				}
				if queueDenied {
					problem(w, 403, "当前账号受到匹配限制。")
					return
				}
			}
			device := req.Device
			if device != "" {
				device = userDigest(device)
			}
			if req.Queue == "casual:identity5" && req.Party == "" {
				var completed int
				err = p.db.QueryRowContext(ctx, `SELECT count(*) FROM platform_match_players mp JOIN platform_matches m ON m.id=mp.match_id WHERE mp.uid=? AND mp.left_early=0 AND m.state='ended'`, uid).Scan(&completed)
				if err != nil {
					matchReply(w, nil, err)
					return
				}
				if completed < 10 {
					req.Queue = "newbie:identity5"
				}
			}
			err = p.enqueueGroup(ctx, uid, req.Queue, matchNetwork(r.RemoteAddr), device, req.Party, now)
		case "/api/match/cancel":
			_, err = p.db.ExecContext(ctx, "DELETE FROM platform_tickets WHERE uid=? AND match_id IS NULL", uid)
		case "/api/match/ready":
			if req.Accept == nil {
				problem(w, 400, "需要选择是否接受。")
				return
			}
			err = p.ready(ctx, uid, req.ID, *req.Accept, now)
		case "/api/match/withdraw", "/api/match/reclaim":
			err = p.setMatchTrustee(ctx, req.ID, uid, r.URL.Path == "/api/match/withdraw", now)
		}
		if err != nil {
			matchReply(w, nil, err)
			return
		}
	}
	state, err := p.matchState(ctx, uid, now)
	matchReply(w, state, err)
}
func (p *platform) matchState(ctx context.Context, uid string, now int64) (s matchState, err error) {
	s.Status = "idle"
	err = p.db.QueryRowContext(ctx, `SELECT t.queue,coalesce(m.state,'queued'),coalesce(m.id,''),CASE WHEN m.state='playing' AND mp.left_early=0 THEN m.room ELSE '' END,
 CASE WHEN m.state='ready' THEN m.deadline ELSE 0 END,coalesce(mp.accepted,0) FROM platform_tickets t LEFT JOIN platform_matches m ON m.id=t.match_id LEFT JOIN platform_match_players mp ON mp.uid=t.uid AND mp.match_id=t.match_id WHERE t.uid=?`, uid).Scan(&s.Queue, &s.Status, &s.ID, &s.Room, &s.Deadline, &s.Accepted)
	if errors.Is(err, sql.ErrNoRows) {
		err = p.db.QueryRowContext(ctx, "SELECT coalesce(max(until),0) FROM platform_queue_declines WHERE uid=? AND until>?", uid, now).Scan(&s.Cooldown)
	} else if err == nil && s.ID != "" {
		err = p.db.QueryRowContext(ctx, `SELECT (SELECT count(*) FROM platform_match_bots WHERE match_id=m.id),
 coalesce(json_extract(r.payload,'$.seats['||mp.seat||'].trustee'),0) FROM platform_matches m JOIN platform_match_players mp ON mp.match_id=m.id AND mp.uid=? LEFT JOIN rooms r ON r.code=m.room WHERE m.id=?`, uid, s.ID).Scan(&s.Bots, &s.Trustee)
	}
	if err == nil {
		err = p.db.QueryRowContext(ctx, "SELECT coalesce((SELECT score FROM platform_reputation WHERE uid=?),100)", uid).Scan(&s.Reputation)
	}
	return
}
func (p *platform) enqueue(ctx context.Context, uid, queue, network, device string, now int64) error {
	return p.enqueueGroup(ctx, uid, queue, network, device, "", now)
}
func (p *platform) enqueueGroup(ctx context.Context, uid, queue, network, device, party string, now int64) error {
	if _, ok := matchFormat(queue); !ok || strings.HasPrefix(queue, "tournament:") {
		return matchProblem{400, "队列不存在。"}
	}
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if party != "" {
		f, _ := matchFormat(queue)
		if queue == "newbie:identity5" || strings.HasPrefix(queue, "ranked:") && f.Mode != "team2v2" && f.Mode != "team3v3" {
			return matchProblem{403, "该队列仅接受单排。"}
		}
		limit := f.Size
		if f.Mode == "team2v2" || f.Mode == "team3v3" {
			limit = f.Size / 2
		}
		var members int
		err = tx.QueryRowContext(ctx, `SELECT count(*) FROM platform_party_members WHERE party=? AND EXISTS(SELECT 1 FROM platform_party_members WHERE party=? AND uid=?)`, party, party, uid).Scan(&members)
		if err != nil {
			return err
		}
		if members < 2 || members > limit {
			return matchProblem{409, "队伍成员数量不适合当前队列。"}
		}
	}
	var reputation int
	if err = tx.QueryRowContext(ctx, "SELECT coalesce((SELECT score FROM platform_reputation WHERE uid=?),100)", uid).Scan(&reputation); err != nil {
		return err
	}
	if reputation < 40 || (reputation < 60 && strings.HasPrefix(queue, "ranked:")) {
		return matchProblem{403, "信誉分未达到该队列门槛。"}
	}
	var busy bool
	if err = tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM platform_event_locks WHERE uid=?)", uid).Scan(&busy); err != nil {
		return err
	}
	if busy {
		return matchProblem{409, "已签到赛事，请先完成比赛。"}
	}
	var existing, existingParty string
	err = tx.QueryRowContext(ctx, "SELECT t.queue,coalesce(g.party,'') FROM platform_tickets t LEFT JOIN platform_ticket_groups g ON g.uid=t.uid WHERE t.uid=?", uid).Scan(&existing, &existingParty)
	if err == nil {
		if existing == queue && party == existingParty {
			return nil
		}
		return matchProblem{409, "请先离开当前队列。"}
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	var wait int64
	if err = tx.QueryRowContext(ctx, "SELECT coalesce(max(until),0) FROM platform_queue_declines WHERE uid=?", uid).Scan(&wait); err != nil {
		return err
	}
	if wait > now {
		return matchProblem{429, "准备确认冷却尚未结束。"}
	}
	if strings.HasPrefix(queue, "ranked:") || queue == "newbie:identity5" {
		var completed int
		err = tx.QueryRowContext(ctx, `SELECT count(*) FROM platform_match_players mp JOIN platform_matches m ON m.id=mp.match_id WHERE mp.uid=? AND mp.left_early=0 AND m.state='ended' AND (m.queue LIKE 'casual:%' OR m.queue LIKE 'newbie:%')`, uid).Scan(&completed)
		if err != nil {
			return err
		}
		if queue == "newbie:identity5" && completed >= 10 {
			return matchProblem{403, "新手池仅面向前十局的玩家。"}
		}
		if strings.HasPrefix(queue, "ranked:") && completed < 5 {
			return matchProblem{403, "完成五场休闲匹配后开放排位。"}
		}
	}
	rate, err := readRating(ctx, tx, uid, queue, matchSeason(now))
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO platform_tickets(uid,handle,queue,entered,group_ip,device,score) SELECT uid,handle,?,?,?,?,? FROM platform_accounts WHERE uid=?`, queue, now, network, device, float64(ratingRP(rate)), uid)
	if err != nil {
		return err
	}
	if party != "" {
		if _, err = tx.ExecContext(ctx, "INSERT INTO platform_ticket_groups(uid,party) VALUES(?,?)", uid, party); err != nil {
			return err
		}
	}
	return tx.Commit()
}
func (p *platform) ready(ctx context.Context, uid, id string, accept bool, now int64) error {
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var state string
	var deadline int64
	var accepted bool
	err = tx.QueryRowContext(ctx, `SELECT m.state,m.deadline,mp.accepted FROM platform_matches m JOIN platform_match_players mp ON mp.match_id=m.id WHERE m.id=? AND mp.uid=?`, id, uid).Scan(&state, &deadline, &accepted)
	if errors.Is(err, sql.ErrNoRows) {
		return matchProblem{404, "找不到你的准备确认。"}
	}
	if err != nil {
		return err
	}
	if accepted && accept && (state == "playing" || state == "forming") {
		return nil
	}
	if state != "ready" || deadline <= now {
		return matchProblem{409, "本次准备确认已结束。"}
	}
	if !accept {
		err = cancelReady(ctx, tx, id, uid, now)
	} else {
		_, err = tx.ExecContext(ctx, "UPDATE platform_match_players SET accepted=1 WHERE match_id=? AND uid=?", id, uid)
		if err == nil {
			_, err = tx.ExecContext(ctx, `UPDATE platform_matches SET state='forming' WHERE id=? AND NOT EXISTS(SELECT 1 FROM platform_match_players WHERE match_id=? AND accepted=0)`, id, id)
		}
	}
	if err != nil {
		return err
	}
	return tx.Commit()
}
func cancelReady(ctx context.Context, tx *sql.Tx, id, declined string, now int64) error {
	// On a decline, only the decliner leaves; everyone else retains queue time.
	// On expiry, only participants who failed to confirm receive a cooldown.
	_, err := tx.ExecContext(ctx, `INSERT INTO platform_queue_declines(uid,at,until)
 SELECT uid,?,? + CASE (SELECT count(*) FROM platform_queue_declines d WHERE d.uid=mp.uid AND at>?)
 WHEN 0 THEN 60000 WHEN 1 THEN 180000 ELSE 600000 END FROM platform_match_players mp
 WHERE match_id=? AND (uid=? OR (?='' AND accepted=0))`, now, now, now-86400000, id, declined, declined)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `DELETE FROM platform_tickets WHERE match_id=? AND uid IN (SELECT uid FROM platform_match_players WHERE match_id=? AND (uid=? OR (?='' AND accepted=0)))`, id, id, declined, declined)
	if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "UPDATE platform_tickets SET match_id=NULL WHERE match_id=?", id); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "UPDATE platform_matches SET state='cancelled',finished=? WHERE id=?", now, id)
	return err
}

type matchCandidate struct {
	UID             string `json:"uid"`
	Handle          string `json:"handle"`
	Bot             bool   `json:"bot,omitempty"`
	network, device string
	entered         int64
	score           float64
	party           string
	partySize       int
}

func (p *platform) scanMatchQueue(ctx context.Context, now int64) error {
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	expired, err := matchIDs(ctx, tx, "SELECT id FROM platform_matches WHERE state='ready' AND deadline<=?", now)
	if err != nil {
		return err
	}
	for _, id := range expired {
		if err = cancelReady(ctx, tx, id, "", now); err != nil {
			return err
		}
	}
	rows, err := tx.QueryContext(ctx, `SELECT t.uid,t.handle,t.group_ip,t.device,t.entered,t.score,t.queue,coalesce(g.party,''),
 CASE WHEN g.party IS NULL THEN 0 ELSE (SELECT count(*) FROM platform_party_members pm WHERE pm.party=g.party) END
 FROM platform_tickets t LEFT JOIN platform_ticket_groups g ON t.uid=g.uid
 WHERE t.match_id IS NULL AND (g.party IS NULL OR EXISTS(SELECT 1 FROM platform_party_members pm WHERE pm.uid=t.uid AND pm.party=g.party)) ORDER BY t.entered,t.uid`)
	if err != nil {
		return err
	}
	queues := map[string][]matchCandidate{}
	for rows.Next() {
		var c matchCandidate
		var q string
		if err = rows.Scan(&c.UID, &c.Handle, &c.network, &c.device, &c.entered, &c.score, &q, &c.party, &c.partySize); err != nil {
			rows.Close()
			return err
		}
		queues[q] = append(queues[q], c)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	for queue, pool := range queues {
		hasParty := slices.ContainsFunc(pool, func(c matchCandidate) bool { return c.party != "" })
		format, ok := matchFormat(queue)
		if !ok {
			continue
		}
		for i := 0; i < len(pool); {
			anchor := pool[i]
			ranked := strings.HasPrefix(queue, "ranked:")
			limit := 800.
			if ranked {
				limit = 500
			}
			width := math.Min(limit, 100+50*float64((now-anchor.entered)/10000))
			chosen := []int{i}
			hidden := ranked && (format.Mode == "identity" || format.Mode == "military8" || format.Mode == "kingdoms")
			for j := i + 1; j < len(pool) && len(chosen) < format.Size; j++ {
				if math.Abs(pool[j].score-anchor.score) > width {
					continue
				}
				allow := true
				if hidden {
					for _, at := range chosen {
						a, b := pool[at], pool[j]
						if a.network != "" && a.network == b.network || a.device != "" && a.device == b.device {
							allow = false
							break
						}
						var clash bool
						err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM platform_friends WHERE a=min(?,?) AND b=max(?,?))
       OR EXISTS(SELECT 1 FROM platform_guild_members ga JOIN platform_guild_members gb ON ga.gid=gb.gid WHERE ga.uid=? AND gb.uid=?)
       OR (SELECT count(*) FROM platform_match_players x JOIN platform_match_players y ON x.match_id=y.match_id JOIN platform_matches m ON m.id=x.match_id WHERE x.uid=? AND y.uid=? AND m.queue IN ('ranked:identity5','ranked:identity8','ranked:kingdoms') AND m.created>? AND m.state IN ('playing','ended'))>=2`, a.UID, b.UID, a.UID, b.UID, a.UID, b.UID, a.UID, b.UID, now-1800000).Scan(&clash)
						if err != nil {
							return err
						}
						if clash {
							allow = false
							break
						}
					}
				}
				if allow {
					chosen = append(chosen, j)
				}
			}
			minHumans := format.Size
			if strings.HasPrefix(queue, "casual:") && now-anchor.entered >= 60000 {
				minHumans = (format.Size + 1) / 2
			}
			if queue == "newbie:identity5" {
				minHumans = 2
				if len(chosen) > 3 {
					chosen = chosen[:3]
				}
			}
			seats := make([]int, format.Size)
			for s := range seats {
				seats[s] = -1
			}
			copy(seats, chosen)
			if hasParty {
				seats = partySeats(pool, i, queue, format, now, minHumans, width)
				chosen = nil
				for _, index := range seats {
					if index >= 0 {
						chosen = append(chosen, index)
					}
				}
				slices.Sort(chosen)
			}
			if len(chosen) < minHumans {
				i++
				continue
			}
			id := rand.Text()
			if _, err = tx.ExecContext(ctx, "INSERT INTO platform_matches(id,queue,state,created,deadline,season) VALUES(?,?,'ready',?,?,?)", id, queue, now, now+10000, matchSeason(now)); err != nil {
				return err
			}
			for seat, j := range seats {
				if j < 0 {
					continue
				}
				c := pool[j]
				if _, err = tx.ExecContext(ctx, "INSERT INTO platform_match_players(match_id,uid,seat,handle) VALUES(?,?,?,?)", id, c.UID, seat, c.Handle); err != nil {
					return err
				}
				if _, err = tx.ExecContext(ctx, "UPDATE platform_tickets SET match_id=? WHERE uid=?", id, c.UID); err != nil {
					return err
				}
			}
			for n := len(chosen) - 1; n >= 0; n-- {
				// Remove human tickets from this scan only after their reservations exist.
				j := chosen[n]
				pool = append(pool[:j], pool[j+1:]...)
			}
			botNumber := 0
			for seat, index := range seats {
				if index >= 0 {
					continue
				}
				botNumber++
				uid := userDigest(fmt.Sprintf("%s/seat/%d", id, seat))
				name := fmt.Sprintf("[机器人] %d", botNumber)
				if _, err = tx.ExecContext(ctx, "INSERT INTO platform_match_players(match_id,uid,seat,handle,accepted) VALUES(?,?,?,?,1)", id, uid, seat, name); err != nil {
					return err
				}
				if _, err = tx.ExecContext(ctx, "INSERT INTO platform_match_bots(match_id,uid) VALUES(?,?)", id, uid); err != nil {
					return err
				}
			}
		}
	}
	return tx.Commit()
}

type matchReader interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func matchIDs(ctx context.Context, q matchReader, query string, args ...any) ([]string, error) {
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
func (p *platform) matchStep(ctx context.Context, now int64) error {
	on, err := p.maintenance(ctx)
	if err != nil {
		return err
	}
	if on {
		return p.settleFinished(ctx, now)
	}
	if err := p.scanMatchQueue(ctx, now); err != nil {
		return err
	}
	ids, err := matchIDs(ctx, p.db, "SELECT id FROM platform_matches WHERE state='forming' ORDER BY created")
	if err != nil {
		return err
	}
	var first error
	for _, id := range ids {
		if err := p.openMatch(ctx, id, now); err != nil && first == nil {
			first = err
		}
	}
	if err := p.settleFinished(ctx, now); err != nil {
		return err
	}
	return first
}
func randomMatchCode() string {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = alphabet[int(b[i])%len(alphabet)]
	}
	return string(b)
}
func (p *platform) openMatch(ctx context.Context, id string, now int64) error {
	var queue, code string
	var season int
	err := p.db.QueryRowContext(ctx, "SELECT queue,coalesce(room,''),season FROM platform_matches WHERE id=? AND state='forming'", id).Scan(&queue, &code, &season)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	members := []matchCandidate{}
	rows, err := p.db.QueryContext(ctx, `SELECT mp.uid,mp.handle,b.uid IS NOT NULL FROM platform_match_players mp LEFT JOIN platform_match_bots b ON b.match_id=mp.match_id AND b.uid=mp.uid WHERE mp.match_id=? ORDER BY mp.seat`, id)
	if err != nil {
		return err
	}
	for rows.Next() {
		var m matchCandidate
		if err = rows.Scan(&m.UID, &m.Handle, &m.Bot); err != nil {
			rows.Close()
			return err
		}
		members = append(members, m)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	format, ok := matchFormat(queue)
	if !ok || len(members) != format.Size {
		return errors.New("invalid persisted roster")
	}
	uid := members[0].UID
	if code == "" {
		code = randomMatchCode()
		setup := map[string]any{"code": code, "uid": uid, "members": members, "mode": format.Mode}
		if strings.HasPrefix(queue, "ranked:") {
			bans, err := p.seasonBans(ctx, season, format.Mode)
			if err != nil {
				return err
			}
			setup["ranked"], setup["season"], setup["bans"] = true, season, bans
		}
		status, body, err := p.rules.call(ctx, "/match-lobby", setup)
		if err != nil {
			return err
		}
		if status != 200 {
			return fmt.Errorf("make match lobby returned %d", status)
		}
		var reply struct{ Room json.RawMessage }
		if json.Unmarshal(body, &reply) != nil || len(reply.Room) == 0 {
			return errors.New("missing match lobby")
		}
		tx, err := p.db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()
		res, err := tx.ExecContext(ctx, "UPDATE platform_matches SET room=? WHERE id=? AND room IS NULL AND state='forming' AND NOT "+activeMaintenance, code, id)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil || n != 1 {
			return err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO rooms(code,rev,payload,expires) VALUES(?,0,json_set(?,'$.platformMatchId',?),?)", code, string(reply.Room), id, now+86400000); err != nil {
			return err
		}
		if err = tx.Commit(); err != nil {
			return err
		}
	}
	// If the process died immediately after start, resume the same saved room.
	var phase string
	if err = p.db.QueryRowContext(ctx, "SELECT json_extract(payload,'$.phase') FROM rooms WHERE code=?", code).Scan(&phase); err != nil {
		return err
	}
	if phase == "lobby" {
		status, _, err := p.rules.command(ctx, uid, map[string]any{"op": "start", "code": code})
		if err != nil {
			return err
		}
		if status != 200 {
			return fmt.Errorf("start matched room returned %d", status)
		}
	}
	_, err = p.db.ExecContext(ctx, `UPDATE platform_matches SET state='playing' WHERE id=? AND state='forming' AND room=? AND EXISTS(SELECT 1 FROM rooms WHERE code=? AND json_extract(payload,'$.phase') IN('playing','ended'))`, id, code, code)
	return err
}
func (p *platform) matchAccess(ctx context.Context, uid, code, op string) (int, string) {
	if code == "" || op == "create" {
		return 0, ""
	}
	var state, id string
	var member, leaver bool
	var seen int64
	err := p.db.QueryRowContext(ctx, `SELECT m.state,mp.uid IS NOT NULL,coalesce(mp.left_early,0),m.id,coalesce(last.seen,0) FROM platform_matches m JOIN rooms r ON r.code=m.room AND json_extract(r.payload,'$.platformMatchId')=m.id LEFT JOIN platform_match_players mp ON mp.uid=? AND mp.match_id=m.id LEFT JOIN platform_match_presence last ON last.uid=mp.uid AND last.match_id=m.id WHERE m.room=?`, uid, strings.ToUpper(code)).Scan(&state, &member, &leaver, &id, &seen)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ""
	}
	if err != nil {
		return 503, "匹配服务暂时不可用。"
	}
	if !member || state == "forming" {
		return 403, "此房间仅向已分配的参赛者开放。"
	}
	if leaver && state != "ended" {
		return 403, "已经退出本场比赛。"
	}
	switch op {
	case "state", "ws", "view", "act", "chat", "teamChat", "preselect", "emote", "tick", "chatTick", "replay":
		now := time.Now().UnixMilli()
		if state == "playing" && now-seen >= 3000 {
			if _, err = p.db.ExecContext(ctx, matchPresenceSQL, id, uid, now); err != nil {
				return 503, "暂时无法更新参赛席位。"
			}
		}
		return 0, ""
	}
	return 403, "匹配房由服务器管理。"
}
