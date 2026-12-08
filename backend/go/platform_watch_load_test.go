package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"sync"
	"testing"
	"time"
)

const audienceFixtureCode = "TWW456"
const audienceFixtureID = "warm-watch-table"

type audienceFixture struct {
	p          *platform
	server     *httptest.Server
	client     *http.Client
	transports map[string]*http.Client
	cookies    []string
	uids       []string
	start      int64
}

func newAudienceFixture(t *testing.T, count int) *audienceFixture {
	t.Helper()
	for _, key := range []string{"INK_AUTH_SECRET", "INK_MAIL_DIR", "INK_SMTP_ADDR", "INK_FILTER_WORDS", "INK_BLOCKED_MAIL_DOMAINS", "INK_TURNSTILE_SECRET", "INK_TURNSTILE_SITE_KEY"} {
		t.Setenv(key, "")
	}
	store, err := openStorage(filepath.Join(t.TempDir(), "audience.sqlite"), filepath.Join("..", "..", "drizzle"), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	p := &platform{db: store.db}
	mux := http.NewServeMux()
	if err = p.accountsRoutes(mux); err != nil {
		t.Fatal(err)
	}
	if _, err = p.db.Exec(matchSchema + "CREATE TABLE platform_blocks(owner TEXT,target TEXT)"); err != nil {
		t.Fatal(err)
	}
	if err = p.watchRoutes(mux); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.closeWatchReader)
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	tr := &http.Transport{MaxIdleConns: count + 5, MaxIdleConnsPerHost: count + 5, MaxConnsPerHost: count + 5, IdleConnTimeout: time.Minute}
	t.Cleanup(tr.CloseIdleConnections)
	f := &audienceFixture{p: p, server: server, client: &http.Client{Transport: tr, Timeout: 30 * time.Second}, transports: map[string]*http.Client{}, start: time.Now().UnixMilli()}
	tx, err := p.db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	_, err = tx.Exec(`INSERT INTO rooms VALUES(?,1,'{"platformMatchId":"warm-watch-table","phase":"playing","members":{},"seats":[]}',?)`, audienceFixtureCode, f.start+3600000)
	if err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(`INSERT INTO platform_matches(id,queue,state,created,deadline,room,season) VALUES(?,'ranked:identity8','playing',?,0,?,1)`, audienceFixtureID, f.start-300000, audienceFixtureCode)
	if err != nil {
		t.Fatal(err)
	}
	// Production session issuer, expiration, account lookup and HMAC cookie checks.
	// Set up fixture accounts without measuring password hashing, captcha or email.
	for i := 0; i < count; i++ {
		uid := randomID(32)
		f.uids = append(f.uids, uid)
		_, err = tx.Exec("INSERT INTO platform_accounts(uid,email,handle,password,salt,created) VALUES(?,?,?,x'',x'',?)", uid, fmt.Sprintf("watch%d@example.net", i), fmt.Sprintf("观众%d", i), f.start/1000)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest("POST", "/api/auth/login", nil)
		claims, _, e := p.auth.newSession(tx, uid, req)
		if e != nil {
			t.Fatal(e)
		}
		f.cookies = append(f.cookies, p.auth.encodeAccess(claims))
	}
	for i := 1; i <= 128; i++ {
		f.frame(t, tx, i, f.start-220000+int64(i)*1000)
	}
	// A perfectly valid newer public frame is withheld until the 90-second cutoff.
	f.frame(t, tx, 129, f.start-30000)
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	return f
}
func (f *audienceFixture) frame(t *testing.T, tx *sql.Tx, rev int, at int64) {
	t.Helper()
	players := []map[string]any{}
	for s := range 8 {
		players = append(players, map[string]any{"seat": s, "name": fmt.Sprintf("玩家%d", s+1), "hero": "赵云", "faction": "蜀", "hp": 3, "maxHp": 4, "alive": true, "handCount": 5, "equip": []string{}, "judge": []string{}, "skills": []string{"龙胆"}, "statuses": []string{}})
	}
	doc := map[string]any{"players": players, "rev": rev, "round": 3, "at": at, "active": 0, "pending": 1, "phase": "出牌阶段", "winner": nil, "deckCount": 84, "discardCount": 9, "last": nil, "resolution": []string{}, "shown": []string{}, "lines": []any{map[string]any{"kind": "log", "text": "赵云使用了【杀】。"}}}
	raw, _ := json.Marshal(doc)
	players[0]["role"] = "内奸"
	players[0]["hand"] = []any{map[string]any{"id": 1, "name": "PRIVATE_SEAT_MARKER", "rank": 4, "suit": "梅花"}}
	full, _ := json.Marshal(doc)
	if _, err := tx.Exec("INSERT INTO replay_frames VALUES(?,1,?,'{}',?,?)", audienceFixtureCode, rev, string(raw), string(full)); err != nil {
		t.Fatal(err)
	}
}
func (f *audienceFixture) watch(cookie string, expected int) (int, error) {
	req, err := http.NewRequest("GET", f.server.URL+"/api/watch/"+audienceFixtureCode, nil)
	if err != nil {
		return 0, err
	}
	if cookie != "" {
		req.AddCookie(&http.Cookie{Name: "ink_access", Value: cookie})
	}
	client := f.transports[cookie]
	if client == nil {
		client = f.client
	}
	res, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		return 0, err
	}
	if res.StatusCode != expected {
		return 0, fmt.Errorf("status %d, expected %d", res.StatusCode, expected)
	}
	if bytes.Contains(raw, []byte("PRIVATE_SEAT_MARKER")) {
		return 0, fmt.Errorf("private frame in audience response")
	}
	if expected == 200 {
		var v struct {
			Delay int
			Frame struct {
				At      int64
				Rev     int
				Players []json.RawMessage
			}
		}
		if err = json.Unmarshal(raw, &v); err != nil {
			return 0, err
		}
		if v.Delay != 90 || v.Frame.At > time.Now().Add(-90*time.Second).UnixMilli() || v.Frame.Rev != 128 || len(v.Frame.Players) != 8 {
			return 0, fmt.Errorf("unexpected public frame rev=%d delay=%d", v.Frame.Rev, v.Delay)
		}
	}
	return len(raw), nil
}
func TestHotWatchUsesPublicCutoffAndRechecksEachViewer(t *testing.T) {
	f := newAudienceFixture(t, 5)
	for _, cookie := range f.cookies {
		if _, e := f.watch(cookie, 200); e != nil {
			t.Fatal(e)
		}
	}
	if _, e := f.watch("", 401); e != nil {
		t.Fatal(e)
	}
	// Personalized audience comments must stay outside the shared frame cache.
	if _, err := f.p.db.Exec("INSERT INTO platform_audience(match_id,uid,handle,body,at) VALUES(?,?,'观众','留下的留言',?)", audienceFixtureID, f.uids[0], f.start); err != nil {
		t.Fatal(err)
	}
	readMessages := func() int {
		req, _ := http.NewRequest("GET", f.server.URL+"/api/watch/"+audienceFixtureCode, nil)
		req.AddCookie(&http.Cookie{Name: "ink_access", Value: f.cookies[1]})
		res, err := f.client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var data struct{ Messages []json.RawMessage }
		if err = json.NewDecoder(res.Body).Decode(&data); err != nil || res.StatusCode != 200 {
			t.Fatal(err, res.StatusCode)
		}
		return len(data.Messages)
	}
	if readMessages() != 1 {
		t.Fatal("missing public comment")
	}
	if _, err := f.p.db.Exec("INSERT INTO platform_blocks VALUES(?,?)", f.uids[0], f.uids[1]); err != nil {
		t.Fatal(err)
	}
	if readMessages() != 0 {
		t.Fatal("sender block ignored in hot room")
	}
	if _, err := f.p.db.Exec("INSERT INTO platform_match_players(match_id,uid,seat,handle) VALUES(?,?,1,'参赛者')", audienceFixtureID, f.uids[0]); err != nil {
		t.Fatal(err)
	}
	if _, e := f.watch(f.cookies[0], 404); e != nil {
		t.Fatal(e)
	}
	if _, err := f.p.db.Exec("DELETE FROM platform_sessions WHERE uid=?", f.uids[1]); err != nil {
		t.Fatal(err)
	}
	if _, e := f.watch(f.cookies[1], 401); e != nil {
		t.Fatal(e)
	}
	// Simulate replacement of this room while its previous incarnation remains hot.
	if _, err := f.p.db.Exec("UPDATE rooms SET payload=json_set(payload,'$.platformMatchId','other') WHERE code=?", audienceFixtureCode); err != nil {
		t.Fatal(err)
	}
	if _, e := f.watch(f.cookies[2], 404); e != nil {
		t.Fatal(e)
	}
}

func TestWatchHeartbeatsCommitBeforeAdmissionAndRetry(t *testing.T) {
	f := newAudienceFixture(t, 1)
	if _, err := f.p.db.Exec("CREATE TRIGGER test_block_write BEFORE INSERT ON platform_watchers BEGIN SELECT raise(ABORT,'fixture outage'); END"); err != nil {
		t.Fatal(err)
	}
	if _, err := f.watch(f.cookies[0], 503); err != nil {
		t.Fatal(err)
	}
	if _, err := f.p.db.Exec("DROP TRIGGER test_block_write"); err != nil {
		t.Fatal(err)
	}
	if _, err := f.watch(f.cookies[0], 200); err != nil {
		t.Fatal(err)
	}
	q := &f.p.audience.pulses
	q.mu.Lock()
	if len(q.seen) != 1 {
		q.mu.Unlock()
		t.Fatal("admission missing")
	}
	then := time.Now().Add(-18 * time.Second).UnixMilli()
	for k := range q.seen {
		q.seen[k] = then
	}
	q.mu.Unlock()
	if _, err := f.p.db.Exec("UPDATE platform_watchers SET seen=?", then); err != nil {
		t.Fatal(err)
	}
	if _, err := f.watch(f.cookies[0], 200); err != nil {
		t.Fatal(err)
	}
	q.jobs.Wait()
	var seen int64
	if err := f.p.db.QueryRow("SELECT seen FROM platform_watchers WHERE uid=?", f.uids[0]).Scan(&seen); err != nil || seen <= then {
		t.Fatal("live heartbeat not renewed", seen, err)
	}
}

func TestWatch500AuthenticatedViewers(t *testing.T) {
	if os.Getenv("INK_WATCH_LOAD") != "1" {
		t.Skip("set INK_WATCH_LOAD=1 to run the 500-viewer load measurement")
	}
	const viewers = 500
	const rounds = 10
	f := newAudienceFixture(t, viewers)
	// Browser sessions have independent keep-alive pools. Opening the lobby
	// first mirrors the real UI while all 500 first watch requests still coincide.
	cold := os.Getenv("INK_WATCH_COLD") == "1"
	stagger := os.Getenv("INK_WATCH_STAGGER") == "1"
	for _, cookie := range f.cookies {
		tr := &http.Transport{MaxIdleConns: 1, MaxIdleConnsPerHost: 1, IdleConnTimeout: time.Minute}
		t.Cleanup(tr.CloseIdleConnections)
		client := &http.Client{Transport: tr, Timeout: 30 * time.Second}
		f.transports[cookie] = client
		if !cold {
			resp, e := client.Get(f.server.URL + "/api/auth/config")
			if e != nil {
				t.Fatal(e)
			}
			_, e = io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
			if e != nil || resp.StatusCode != 200 {
				t.Fatal("opening lobby socket", resp.StatusCode, e)
			}
		}
	}
	t.Logf("500 independent TCP pools, cold_connect=%t, staggered=%t", cold, stagger)
	all := []time.Duration{}
	var steady []time.Duration
	var totalBytes int64
	started := time.Now()
	var lastEnd time.Time
	for round := range rounds {
		start := make(chan struct{})
		var ready, done sync.WaitGroup
		ready.Add(viewers)
		done.Add(viewers)
		responses := make([]time.Duration, viewers)
		sizes := make([]int, viewers)
		errs := make([]error, viewers)
		for i := range viewers {
			go func() {
				defer done.Done()
				ready.Done()
				<-start
				if stagger {
					time.Sleep(time.Duration(i) * 5 * time.Millisecond)
				}
				at := time.Now()
				sizes[i], errs[i] = f.watch(f.cookies[i], 200)
				responses[i] = time.Since(at)
			}()
		}
		ready.Wait()
		next := started.Add(time.Duration(round) * 2500 * time.Millisecond)
		if remaining := time.Until(next); remaining > 0 {
			time.Sleep(remaining)
		}
		at := time.Now()
		close(start)
		done.Wait()
		lastEnd = time.Now()
		var failures int
		var firstError error
		for i, e := range errs {
			if e != nil {
				failures++
				if firstError == nil {
					firstError = e
				}
				continue
			}
			totalBytes += int64(sizes[i])
		}
		if failures != 0 {
			t.Fatalf("wave %d failures %d/%d, first: %v", round+1, failures, viewers, firstError)
		}
		if round == 0 {
			t.Logf("first wave p50=%.1f p95=%.1f p99=%.1f ms; wall=%s", watchPercentile(responses, .5), watchPercentile(responses, .95), watchPercentile(responses, .99), time.Since(at).Round(time.Millisecond))
		} else {
			steady = append(steady, responses...)
		}
		all = append(all, responses...)
	}
	var unique, roomMembers int
	if err := f.p.db.QueryRow("SELECT count(*) FROM platform_watchers WHERE match_id=?", audienceFixtureID).Scan(&unique); err != nil {
		t.Fatal(err)
	}
	if err := f.p.db.QueryRow("SELECT count(*) FROM rooms r,json_each(r.payload,'$.members') WHERE code=?", audienceFixtureCode).Scan(&roomMembers); err != nil {
		t.Fatal(err)
	}
	if unique != viewers || roomMembers != 0 {
		t.Fatalf("viewers=%d room_members=%d", unique, roomMembers)
	}
	t.Logf("%s GOMAXPROCS=%d; %d viewers x %d waves at 2.5s; samples=%d, viewer_rows=%d, custom_room_members=%d, errors=0; body=%d bytes/request; elapsed=%s achieved=%.1f req/s",
		runtime.Version(), runtime.GOMAXPROCS(0), viewers, rounds, len(all), unique, roomMembers, totalBytes/int64(len(all)), lastEnd.Sub(started).Round(time.Millisecond), float64(len(all))/lastEnd.Sub(started).Seconds())
	t.Logf("all RTT p50/p95/p99/max %.1f/%.1f/%.1f/%.1f ms; waves 2-10 p50/p95/p99 %.1f/%.1f/%.1f ms", watchPercentile(all, .5), watchPercentile(all, .95), watchPercentile(all, .99), watchPercentile(all, 1), watchPercentile(steady, .5), watchPercentile(steady, .95), watchPercentile(steady, .99))
}
func watchPercentile(samples []time.Duration, ratio float64) float64 {
	x := append([]time.Duration(nil), samples...)
	sort.Slice(x, func(i, j int) bool { return x[i] < x[j] })
	return float64(x[int(math.Ceil(ratio*float64(len(x))))-1]) / float64(time.Millisecond)
}
