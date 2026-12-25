// Command inkserver serves the browser table API and its private WebSocket projections.
package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

type bridge struct {
	pool   *rulePool
	url    string
	token  string
	client *http.Client
}

// A single loopback worker serves bursts of simultaneous room projections.
// Keep those connections available across bursts, retiring them before the
// rules worker's five-second idle timeout. Never change the platform transport.
func newRulesClient() *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.MaxIdleConnsPerHost = 32
	transport.MaxIdleConns = 128
	transport.IdleConnTimeout = 3 * time.Second
	return &http.Client{
		Transport: transport,
		Timeout:   185 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

func (b *bridge) call(ctx context.Context, route string, payload any) (int, []byte, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return 0, nil, err
	}
	dest := b.url
	var f roomFence
	if b.pool != nil {
		if code := ruleRoom(route, body); code != "" {
			f, err = b.pool.owner(ctx, code)
			dest = f.owner
		} else {
			dest, err = b.pool.availableWorker()
		}
		if err != nil {
			return 0, nil, err
		}
	}
	status, data, err := b.send(ctx, dest, route, body, f)
	if err == nil && f.key != "" {
		err = verifyFence(ctx, b.pool.db, f)
	}
	return status, data, err
}

func (b *bridge) send(ctx context.Context, dest, route string, body []byte, f roomFence) (int, []byte, error) {
	req, err := http.NewRequestWithContext(ctx, "POST", dest+route, bytes.NewReader(body))
	if err != nil {
		return 0, nil, err
	}
	if f.key != "" {
		req.Header.Set("X-Ink-Room", f.code)
		req.Header.Set("X-Ink-Fence", f.key)
	}
	req.Header.Set("Authorization", "Bearer "+b.token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := b.client.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	return resp.StatusCode, data, err
}

func (b *bridge) command(ctx context.Context, uid string, data any) (int, []byte, error) {
	return b.call(ctx, "/command", map[string]any{"uid": uid, "data": data})
}

type service struct {
	platform     *platform
	rules        *bridge
	rooms        *roomHub
	secureCookie bool
}

func noCache(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
}
func problem(w http.ResponseWriter, status int, msg string) {
	noCache(w)
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func sameOrigin(r *http.Request) bool {
	if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		return false
	}
	raw := r.Header.Get("Origin")
	if raw == "" {
		return true
	}
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && strings.EqualFold(u.Host, r.Host)
}

func cookieID(r *http.Request) (string, bool) {
	c, err := r.Cookie("ink_player")
	if err != nil || len(c.Value) != 64 {
		return "", false
	}
	if _, err := hex.DecodeString(c.Value); err != nil || strings.ToLower(c.Value) != c.Value {
		return "", false
	}
	return userDigest(c.Value), true
}
func userDigest(token string) string {
	digest := sha256.Sum256([]byte(token))
	return hex.EncodeToString(digest[:])
}

func (s *service) command(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Ink-Transport", "websocket")
	if !sameOrigin(r) {
		problem(w, 403, "请求来源无效。")
		return
	}
	if strings.Split(r.Header.Get("Content-Type"), ";")[0] != "application/json" {
		problem(w, 415, "需要 JSON 请求。")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 10000)
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		problem(w, 413, "请求太长。")
		return
	}
	var info struct {
		Op string `json:"op"`
	}
	if json.Unmarshal(raw, &info) != nil || len(bytes.TrimSpace(raw)) == 0 || bytes.TrimSpace(raw)[0] != '{' {
		problem(w, 400, "请求格式错误。")
		return
	}
	uid, found := s.playerUID(r)
	var fresh string
	if !found {
		if info.Op != "create" && info.Op != "join" {
			problem(w, 403, "请先输入昵称加入房间。")
			return
		}
		var secret [32]byte
		if _, err := rand.Read(secret[:]); err != nil {
			problem(w, 500, "暂时无法创建会话。")
			return
		}
		fresh = hex.EncodeToString(secret[:])
		uid = userDigest(fresh)
	}
	if s.platform != nil {
		release, status, message := s.platform.allowCommand(r, uid, raw)
		if status != 0 {
			problem(w, status, message)
			return
		}
		defer release()
	}
	var createPolicy *createdRoomPolicy
	if s.platform != nil && info.Op == "create" {
		policy, status, message := s.platform.parseCreatePolicy(r, raw)
		if status != 0 {
			problem(w, status, message)
			return
		}
		createPolicy = &policy
	}
	status, body, err := s.rules.command(r.Context(), uid, json.RawMessage(raw))
	if err != nil {
		problem(w, 502, "暂时无法连接牌局规则服务。")
		return
	}
	if createPolicy != nil && status/100 == 2 {
		s.platform.saveCreatedRoomPolicy(r.Context(), body, *createPolicy)
	}
	if fresh != "" && status/100 == 2 {
		http.SetCookie(w, &http.Cookie{Name: "ink_player", Value: fresh, Path: "/", HttpOnly: true, Secure: r.TLS != nil || s.secureCookie, SameSite: http.SameSiteLaxMode, MaxAge: 30 * 24 * 60 * 60})
	}
	noCache(w)
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

func privateDB(token string, db http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil || !net.ParseIP(host).IsLoopback() || subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+token)) != 1 {
			problem(w, 403, "内部接口拒绝访问。")
			return
		}
		db.ServeHTTP(w, r)
	})
}

func getenv(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func run() error {
	token := os.Getenv("INK_BRIDGE_TOKEN")
	if len(token) < 32 {
		return errors.New("set INK_BRIDGE_TOKEN to a random token of at least 32 characters")
	}
	engine, err := url.Parse(getenv("INK_ENGINE_URL", "http://127.0.0.1:3181"))
	if err != nil || engine.Scheme != "http" || engine.User != nil || !(engine.Hostname() == "localhost" || net.ParseIP(engine.Hostname()).IsLoopback()) {
		return errors.New("INK_ENGINE_URL must be a loopback HTTP URL")
	}
	rules := &bridge{url: strings.TrimRight(engine.String(), "/"), token: token, client: newRulesClient()}
	defer rules.client.CloseIdleConnections()
	lifetime, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	rooms := newRoomHub(lifetime, rules)
	defer rooms.close()
	filename := getenv("INK_DATABASE", filepath.Join("data", "ink.sqlite"))
	if err := os.MkdirAll(filepath.Dir(filename), 0700); err != nil {
		return err
	}
	owner, err := takeDatabaseOwnership(filename)
	if err != nil {
		return err
	}
	defer owner()
	db, err := openStorage(filename, getenv("INK_MIGRATIONS_DIR", "drizzle"), rooms.changed)
	if err != nil {
		return fmt.Errorf("open room storage: %w", err)
	}
	defer db.Close()
	if err := configurePool(lifetime, rules, db.db, os.Getenv("INK_RULES_POOL")); err != nil {
		return err
	}
	secure := os.Getenv("INK_SECURE_COOKIE") == "1"
	s := &service{rules: rules, rooms: rooms, secureCookie: secure}
	mux := http.NewServeMux()
	p := &platform{db: db.db, rules: rules, hub: rooms, ctx: lifetime, matchChanged: rooms.changed}
	defer p.closeWatchReader()
	if err := p.routes(mux); err != nil {
		return fmt.Errorf("initialize platform: %w", err)
	}
	s.platform = p
	gate := &drainGate{}
	mux.HandleFunc("GET /api/ready", readiness(lifetime, db.db, rules))
	mux.Handle("POST /internal/drain", privateDB(token, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
		stop()
	})))
	mux.HandleFunc("GET /api/lobby/state", p.lobbyState)
	mux.HandleFunc("POST /api/lobby/weekend", s.weekendRoom)
	mux.HandleFunc("POST /api/table", s.command)
	mux.HandleFunc("GET /api/table/ws", s.socket)
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		noCache(w)
		_, _ = io.WriteString(w, `{"ok":true,"backend":"go","transport":"websocket"}`)
	})
	mux.Handle("POST /internal/db", privateDB(token, db))
	mux.HandleFunc("/internal/", http.NotFound)
	mux.HandleFunc("/api/", http.NotFound)
	ui := os.Getenv("INK_UI_URL")
	if ui != "" {
		u, e := url.Parse(ui)
		if e != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil {
			return errors.New("invalid INK_UI_URL")
		}
		proxy := httputil.NewSingleHostReverseProxy(u)
		mux.Handle("/", proxy)
	} else if dir := os.Getenv("INK_UI_DIR"); dir != "" {
		files, root, err := staticUI(dir)
		if err != nil {
			return fmt.Errorf("open browser UI: %w", err)
		}
		defer root.Close()
		mux.Handle("/", files)
	} else {
		mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
			fmt.Fprintln(w, "墨阵 Go 牌桌服务已启动。设置 INK_UI_DIR 可同时提供游戏页面。")
		})
	}
	listener, err := net.Listen("tcp", getenv("INK_LISTEN", "127.0.0.1:3180"))
	if err != nil {
		return err
	}
	srv := &http.Server{Handler: gate.handler(mux), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 75 * time.Second}
	drained := make(chan struct{})
	go func() {
		<-lifetime.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		gate.drain(ctx)
		if err := srv.Shutdown(ctx); err != nil {
			_ = srv.Close()
		}
		close(drained)
	}()
	fmt.Println("READY http://" + listener.Addr().String())
	err = srv.Serve(listener)
	if errors.Is(err, http.ErrServerClosed) {
		<-drained
		return nil
	}
	return err
}
func main() {
	command := run
	if len(os.Args) > 1 {
		command = func() error { return databaseTool(os.Args[1:]) }
	}
	if err := command(); err != nil {
		log.Fatal(err)
	}
}

// viewAs accepts the same public observer choices as POST /api/table.
func viewAs(v string) (any, bool) {
	if v == "" {
		return nil, true
	}
	if v == "all" {
		return v, true
	}
	n, err := strconv.Atoi(v)
	return n, err == nil && n >= 0 && n < 8 && strconv.Itoa(n) == v
}
