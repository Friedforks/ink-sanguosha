package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gofrs/flock"
)

// A local data file has one writer process. The OS unlocks the persistent
// sidecar on exit or crash; never unlink its inode while another opener waits.
func takeDatabaseOwnership(file string) (func(), error) {
	if file == ":memory:" {
		return func() {}, nil
	}
	resolved, err := filepath.Abs(file)
	if err != nil {
		return nil, err
	}
	canonical, err := filepath.EvalSymlinks(resolved)
	if errors.Is(err, os.ErrNotExist) {
		dir, err := filepath.EvalSymlinks(filepath.Dir(resolved))
		if err != nil {
			return nil, err
		}
		canonical = filepath.Join(dir, filepath.Base(resolved))
	} else if err != nil {
		return nil, err
	}
	lock := flock.New(canonical+".owner.lock", flock.SetPermissions(0600))
	acquired, err := lock.TryLock()
	if err != nil {
		return nil, err
	}
	if !acquired {
		return nil, errors.New("another Go server already owns this SQLite database")
	}
	return func() { _ = lock.Close() }, nil
}

type drainGate struct {
	mu       sync.Mutex
	draining bool
	pending  sync.WaitGroup
}

func (g *drainGate) handler(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/internal/") || r.URL.Path == "/api/health" || r.URL.Path == "/api/ready" {
			next.ServeHTTP(w, r)
			return
		}
		g.mu.Lock()
		if g.draining {
			g.mu.Unlock()
			problem(w, 503, "服务器正在保存牌局，请重新连接。")
			return
		}
		g.pending.Add(1)
		g.mu.Unlock()
		defer g.pending.Done()
		next.ServeHTTP(w, r)
	})
}
func (g *drainGate) drain(ctx context.Context) {
	g.mu.Lock()
	g.draining = true
	g.mu.Unlock()
	done := make(chan struct{})
	go func() { g.pending.Wait(); close(done) }()
	select {
	case <-ctx.Done():
	case <-done:
	}
}
func readiness(life context.Context, db *sql.DB, rules *bridge) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if life.Err() != nil {
			problem(w, 503, "服务器正在停止。")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 1800*time.Millisecond)
		defer cancel()
		if err := db.PingContext(ctx); err != nil {
			problem(w, 503, "数据库尚未就绪。")
			return
		}
		status, _, err := rules.call(ctx, "/ready", struct{}{})
		if err != nil || status != 200 {
			problem(w, 503, "规则服务尚未就绪。")
			return
		}
		noCache(w)
		_, _ = w.Write([]byte(`{"ready":true}`))
	}
}
