package main

import (
	"context"
	"database/sql"
	"net/url"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Open read-only connections only to file-backed WAL databases. In-memory tests
// and databases using a rollback journal continue using the original connection.
func (p *platform) openWatchReader() error {
	if p.audience.reader != nil {
		return nil
	}
	var path, mode string
	if err := p.db.QueryRow("SELECT file FROM pragma_database_list WHERE name='main'").Scan(&path); err != nil {
		return err
	}
	if err := p.db.QueryRow("PRAGMA journal_mode").Scan(&mode); err != nil {
		return err
	}
	if path == "" || !strings.EqualFold(mode, "wal") {
		p.audience.reader = p.db
		return nil
	}
	name := filepath.ToSlash(path)
	if !strings.HasPrefix(name, "/") {
		name = "/" + name
	}
	u := url.URL{Scheme: "file", Path: name}
	q := url.Values{"mode": {"ro"}, "_pragma": {"query_only(ON)", "busy_timeout(5000)"}}
	u.RawQuery = q.Encode()
	reader, err := sql.Open("sqlite", u.String())
	if err != nil {
		return err
	}
	reader.SetMaxOpenConns(8)
	reader.SetMaxIdleConns(8)
	if err = reader.Ping(); err != nil {
		reader.Close()
		return err
	}
	p.audience.reader = reader
	return nil
}
func (p *platform) closeWatchReader() {
	p.audience.pulses.jobs.Wait()
	if p.audience.reader != nil && p.audience.reader != p.db {
		p.audience.reader.Close()
	}
}

type watchKey struct{ match, uid, sid string }
type watchBatch struct {
	keys map[watchKey]int64
	done chan struct{}
	err  error
}
type audienceHeartbeats struct {
	jobs    sync.WaitGroup
	mu      sync.Mutex
	seen    map[watchKey]int64
	pruneAt int64
	next    *watchBatch
}

// This cache only suppresses redundant presence writes. The session, account,
// participant exclusion, room incarnation and message blocks are checked on every read.
func (p *platform) touchAudience(ctx context.Context, match string, c accountClaims, now int64) error {
	q := &p.audience.pulses
	k := watchKey{match, c.UID, c.ID}
	q.mu.Lock()
	at, known := q.seen[k]
	if known && now >= at && now-at < 15000 {
		q.mu.Unlock()
		return nil
	}
	// The existing heartbeat counts as live for 45 seconds. Renew it in the
	// background while still live; a first arrival or stale session waits for
	// an actual commit and cannot inflate the audience on a failed write.
	renew := known && now >= at && now-at < 40000
	if q.next == nil {
		q.next = &watchBatch{keys: map[watchKey]int64{}, done: make(chan struct{})}
		window := 4 * time.Millisecond
		if renew {
			window = 50 * time.Millisecond
		}
		q.jobs.Add(1)
		time.AfterFunc(window, p.flushAudience)
	}
	b := q.next
	b.keys[k] = now
	q.mu.Unlock()
	if renew {
		return nil
	}
	select {
	case <-b.done:
		return b.err
	case <-ctx.Done():
		return ctx.Err()
	}
}
func (p *platform) flushAudience() {
	q := &p.audience.pulses
	defer q.jobs.Done()
	q.mu.Lock()
	b := q.next
	q.next = nil
	q.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	err := p.writeAudience(ctx, b)
	q.mu.Lock()
	defer q.mu.Unlock()
	if err == nil {
		now := time.Now().UnixMilli()
		if q.seen == nil {
			q.seen = map[watchKey]int64{}
		}
		if now >= q.pruneAt {
			for k, at := range q.seen {
				if now-at >= 45000 {
					delete(q.seen, k)
				}
			}
			q.pruneAt = now + 15000
		}
		for k, at := range b.keys {
			q.seen[k] = max(q.seen[k], at)
		}
	}
	b.err = err
	close(b.done)
}
func (p *platform) writeAudience(ctx context.Context, b *watchBatch) error {
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	presence, err := tx.PrepareContext(ctx, `INSERT INTO platform_watchers VALUES(?,?,?) ON CONFLICT(match_id,uid) DO UPDATE SET seen=excluded.seen WHERE seen<excluded.seen-15000`)
	if err != nil {
		return err
	}
	defer presence.Close()
	session, err := tx.PrepareContext(ctx, "UPDATE platform_sessions SET seen=? WHERE id=? AND seen<=?")
	if err != nil {
		return err
	}
	defer session.Close()
	for k, at := range b.keys {
		if _, err = presence.ExecContext(ctx, k.match, k.uid, at); err != nil {
			return err
		}
		if _, err = session.ExecContext(ctx, at/1000, k.sid, at/1000-60); err != nil {
			return err
		}
	}
	return tx.Commit()
}
