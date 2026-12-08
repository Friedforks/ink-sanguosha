package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"hash/fnv"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// Workers are trusted rule processes. On separate hosts their loopback ports
// are forwarded over a private tunnel in both directions. Only the Go
// coordinator holds the database; each reassignment creates a new writer key.
type rulePool struct {
	db      *sql.DB
	urls    []string
	mu      sync.Mutex
	healthy map[string]bool
}
type roomFence struct{ code, owner, key string }
type fenceContext struct{}

func ruleRoom(route string, body []byte) string {
	if route != "/command" && route != "/view" {
		return ""
	}
	var in struct {
		Code string
		Data struct{ Code string }
	}
	if json.Unmarshal(body, &in) != nil {
		return ""
	}
	if route == "/command" {
		in.Code = in.Data.Code
	}
	code := strings.ToUpper(strings.TrimSpace(in.Code))
	if !roomCode.MatchString(code) {
		return ""
	}
	return code
}

func configurePool(ctx context.Context, b *bridge, db *sql.DB, config string) error {
	// Revoke callbacks retained by a worker across a coordinator restart.
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS ink_rule_owners(code TEXT PRIMARY KEY,owner TEXT NOT NULL,fence TEXT NOT NULL); DELETE FROM ink_rule_owners;`); err != nil {
		return err
	}
	if strings.TrimSpace(config) == "" {
		return nil
	}
	p := &rulePool{db: db, healthy: map[string]bool{}}
	seen := map[string]bool{}
	for _, s := range append([]string{b.url}, strings.Split(config, ",")...) {
		s = strings.TrimSpace(s)
		u, err := url.Parse(s)
		if err != nil || u.Scheme != "http" || !net.ParseIP(u.Hostname()).IsLoopback() || u.Port() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
			return errors.New("INK_RULES_POOL requires explicit loopback HTTP origins")
		}
		s = "http://" + u.Host
		if !seen[s] {
			p.urls = append(p.urls, s)
			seen[s] = true
		}
	}
	b.pool = p
	probe := func() {
		var wg sync.WaitGroup
		for _, addr := range p.urls {
			wg.Go(func() {
				bounded, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
				defer cancel()
				status, data, err := b.send(bounded, addr, "/ready", []byte("{}"), roomFence{})
				var caps struct{ Fencing int }
				ok := err == nil && status == http.StatusOK && json.Unmarshal(data, &caps) == nil && caps.Fencing == 1
				p.mu.Lock()
				p.healthy[addr] = ok
				p.mu.Unlock()
			})
		}
		wg.Wait()
	}
	probe()
	go func() {
		tick := time.NewTicker(2 * time.Second)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
				probe()
			}
		}
	}()
	return nil
}

func (p *rulePool) owner(ctx context.Context, code string) (roomFence, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	f := roomFence{code: code}
	err := p.db.QueryRowContext(ctx, "SELECT owner,fence FROM ink_rule_owners WHERE code=?", code).Scan(&f.owner, &f.key)
	if err == nil && p.healthy[f.owner] {
		return f, nil
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return f, err
	}
	hash := fnv.New32a()
	_, _ = hash.Write([]byte(code))
	for i := range p.urls {
		next := p.urls[(int(uint64(hash.Sum32())%uint64(len(p.urls)))+i)%len(p.urls)]
		if !p.healthy[next] {
			continue
		}
		f.owner = next
		f.key = rand.Text()
		_, err = p.db.ExecContext(ctx, `INSERT INTO ink_rule_owners(code,owner,fence) VALUES(?,?,?) ON CONFLICT(code) DO UPDATE SET owner=excluded.owner,fence=excluded.fence`, code, next, f.key)
		return f, err
	}
	return f, errors.New("no ready rules worker")
}

// Lobby creation and stateless requests also need to survive a primary outage.
func (p *rulePool) availableWorker() (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, addr := range p.urls {
		if p.healthy[addr] {
			return addr, nil
		}
	}
	return "", errors.New("no ready rules worker")
}

func verifyFence(ctx context.Context, q interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}, f roomFence) error {
	var ok bool
	if err := q.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM ink_rule_owners WHERE code=? AND fence=?)", f.code, f.key).Scan(&ok); err != nil {
		return err
	}
	if !ok {
		return errors.New("room ownership changed")
	}
	return nil
}
