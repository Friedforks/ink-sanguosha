package main

import (
	"bufio"
	"context"
	"database/sql"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLocalOwnerProcess(t *testing.T) {
	if file := os.Getenv("INK_TEST_OWNER_CHILD"); file != "" {
		closeOwner, err := takeDatabaseOwnership(file)
		if err != nil {
			t.Fatal(err)
		}
		defer closeOwner()
		_, _ = os.Stdout.WriteString("OWNER_READY\n")
		_, _ = io.Copy(io.Discard, os.Stdin)
		return
	}
	file := filepath.Join(t.TempDir(), "room.sqlite")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestLocalOwnerProcess$")
	cmd.Env = append(os.Environ(), "INK_TEST_OWNER_CHILD="+file)
	hold, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	defer hold.Close()
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err = cmd.Start(); err != nil {
		t.Fatal(err)
	}
	killed := false
	defer func() {
		if !killed {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
		}
	}()
	line, err := bufio.NewReader(stdout).ReadString('\n')
	if err != nil || strings.TrimSpace(line) != "OWNER_READY" {
		t.Fatalf("child lock: %s %v", line, err)
	}
	if closeOwner, err := takeDatabaseOwnership(file); err == nil {
		closeOwner()
		t.Fatal("two game servers own same file")
	}
	if err = cmd.Process.Kill(); err != nil {
		t.Fatal(err)
	}
	_ = cmd.Wait()
	killed = true
	closeOwner, err := takeDatabaseOwnership(file)
	if err != nil {
		t.Fatal("OS failed to release crashed owner", err)
	}
	defer closeOwner()
}
func TestReadinessAndGracefulDrain(t *testing.T) {
	rules := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/ready" || r.Header.Get("Authorization") != "Bearer test" {
			t.Errorf("wrong private probe")
		}
		_, _ = io.WriteString(w, `{"ok":true}`)
	}))
	defer rules.Close()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ready := readiness(ctx, db, &bridge{url: rules.URL, token: "test", client: rules.Client()})
	query := func(want int) {
		rec := httptest.NewRecorder()
		ready(rec, httptest.NewRequest("GET", "/api/ready", nil))
		if rec.Code != want {
			t.Fatalf("readiness %d want %d", rec.Code, want)
		}
	}
	query(200)
	rules.Close()
	query(503)
	cancel()
	query(503)
	gate := &drainGate{}
	active := make(chan struct{})
	release := make(chan struct{})
	server := httptest.NewServer(gate.handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/hold" {
			close(active)
			<-release
		}
		w.WriteHeader(204)
	})))
	defer server.Close()
	go func() {
		r, err := server.Client().Get(server.URL + "/hold")
		if err == nil {
			r.Body.Close()
		}
	}()
	<-active
	done := make(chan struct{})
	go func() { gate.drain(context.Background()); close(done) }()
	deadline := time.Now().Add(time.Second)
	for {
		gate.mu.Lock()
		b := gate.draining
		gate.mu.Unlock()
		if b {
			break
		}
		if time.Now().After(deadline) {
			close(release)
			t.Fatal("failed to enter drain")
		}
		time.Sleep(time.Millisecond)
	}
	for route, want := range map[string]int{"/new": 503, "/internal/db": 204, "/api/health": 204} {
		r, err := server.Client().Get(server.URL + route)
		if err != nil {
			close(release)
			t.Fatal(err)
		}
		_ = r.Body.Close()
		if r.StatusCode != want {
			close(release)
			t.Errorf("%s %d want %d", route, r.StatusCode, want)
			return
		}
	}
	select {
	case <-done:
		close(release)
		t.Fatal("drain returned before in-flight command")
	default:
	}
	close(release)
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("drain failed to finish")
	}
}
func TestLiveBackupHashAndRestore(t *testing.T) {
	t.Setenv("ROOM_KEY_ENCRYPTION", "")
	t.Setenv("INK_AUTH_SECRET", "")
	dir := t.TempDir()
	file := filepath.Join(dir, "ink.sqlite")
	live, err := openStorage(file, "../../drizzle", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer live.Close()
	if _, err = live.db.Exec("INSERT INTO rooms(code,rev,payload,expires) VALUES('ABCDEF',7,'{}',1000)"); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(dir, "room-key"), []byte("fake room key for test"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err = accountKey(live.db); err != nil {
		t.Fatal(err)
	}
	archive := filepath.Join(dir, "backup")
	if err = databaseTool([]string{"backup", "--data", dir, "--to", archive}); err != nil {
		t.Fatal(err)
	}
	if _, err = live.db.Exec("UPDATE rooms SET rev=8 WHERE code='ABCDEF'"); err != nil {
		t.Fatal(err)
	}
	if err = databaseTool([]string{"verify-backup", "--from", archive}); err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(dir, "recovered")
	if err = databaseTool([]string{"restore", "--from", archive, "--to", target}); err != nil {
		t.Fatal(err)
	}
	recovered, err := readOnlyDB(filepath.Join(target, "ink.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	var rev int
	err = recovered.QueryRow("SELECT rev FROM rooms WHERE code='ABCDEF'").Scan(&rev)
	recovered.Close()
	if err != nil || rev != 7 {
		t.Fatal("invalid restored room", rev, err)
	}
	if err = restoreBackup(archive, target); err == nil {
		t.Fatal("restored over existing directory")
	}
	// A modified backup cannot create even a partial restored destination.
	if err = os.WriteFile(filepath.Join(archive, "room-key"), []byte("tamper"), 0600); err != nil {
		t.Fatal(err)
	}
	if err = restoreBackup(archive, filepath.Join(dir, "bad")); err == nil {
		t.Fatal("tampered key passed checksum")
	}
	if _, err = os.Stat(filepath.Join(dir, "bad")); !os.IsNotExist(err) {
		t.Fatal("partial output left")
	}
}
