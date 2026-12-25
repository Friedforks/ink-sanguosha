package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestRulesBridgeBurstReuseAndExpiry(t *testing.T) {
	const width = 20
	// Block every HTTP/1 request until the entire burst is in flight. A
	// sequential server could otherwise pass with just one idle connection.
	gates := [...]chan struct{}{make(chan struct{}), make(chan struct{}), make(chan struct{})}
	var seen, opened atomic.Int32
	closed := make(chan struct{}, len(gates)*width)
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		n := int(seen.Add(1))
		if n > width*len(gates) || r.Method != http.MethodPost {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		gate := gates[(n-1)/width]
		if n%width == 0 {
			close(gate)
		}
		select {
		case <-gate:
			_, _ = io.WriteString(w, "{}")
		case <-r.Context().Done():
		}
	}))
	server.Config.ConnState = func(_ net.Conn, state http.ConnState) {
		switch state {
		case http.StateNew:
			opened.Add(1)
		case http.StateClosed:
			select {
			case closed <- struct{}{}:
			default:
			}
		}
	}
	server.Start()
	defer server.Close()
	b := &bridge{url: server.URL, token: "test", client: newRulesClient()}
	defer b.client.CloseIdleConnections()
	burst := func(round, wantOpened int) {
		t.Helper()
		ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
		defer cancel()
		var work sync.WaitGroup
		for range width {
			work.Go(func() {
				status, data, err := b.call(ctx, "/view", struct{}{})
				if err != nil || status != http.StatusOK || string(data) != "{}" {
					t.Errorf("round %d: unexpected bridge response (status %d, error %v)", round, status, err)
				}
			})
		}
		work.Wait()
		t.Logf("round %d: total POSTs %d, total TCP connections %d", round, seen.Load(), opened.Load())
		if int(seen.Load()) != width*round || int(opened.Load()) != wantOpened {
			t.Fatalf("expected %d requests over %d connections", width*round, wantOpened)
		}
	}
	burst(1, width)
	burst(2, width)
	// Wait for the real idle timer, not a forced CloseIdleConnections call.
	timeout := time.NewTimer(8 * time.Second)
	defer timeout.Stop()
	for i := range width {
		select {
		case <-closed:
		case <-timeout.C:
			t.Fatalf("only %d/%d idle connections expired", i, width)
		}
	}
	burst(3, 2*width)
}

func TestRulesBridgeCommandDisconnectNotReplayed(t *testing.T) {
	var commands, opened atomic.Int32
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		if r.URL.Path == "/command" && commands.Add(1) == 1 {
			// The worker has already consumed the command. Drop the response
			// on a reused connection to simulate an ambiguous commit.
			conn, _, err := w.(http.Hijacker).Hijack()
			if err != nil {
				t.Errorf("hijack: %v", err)
				return
			}
			_ = conn.Close()
			return
		}
		_, _ = io.WriteString(w, "{}")
	}))
	server.Config.ConnState = func(_ net.Conn, state http.ConnState) {
		if state == http.StateNew {
			opened.Add(1)
		}
	}
	server.Start()
	defer server.Close()
	b := &bridge{url: server.URL, token: "test", client: newRulesClient()}
	defer b.client.CloseIdleConnections()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	if status, _, err := b.call(ctx, "/ready", struct{}{}); err != nil || status != http.StatusOK {
		t.Fatal("failed to prime the connection")
	}
	status, _, err := b.command(ctx, "test-user", map[string]string{"op": "play"})
	if err == nil || status != 0 || commands.Load() != 1 || opened.Load() != 1 {
		t.Fatalf("disconnect: status %d, error %v, commands %d, connections %d", status, err, commands.Load(), opened.Load())
	}
}

func TestRulesBridgeTransportIsPrivateAndRejectsRedirects(t *testing.T) {
	shared := http.DefaultTransport.(*http.Transport)
	oldHost, oldTotal, oldIdle := shared.MaxIdleConnsPerHost, shared.MaxIdleConns, shared.IdleConnTimeout
	client := newRulesClient()
	defer client.CloseIdleConnections()
	tr := client.Transport.(*http.Transport)
	if tr == shared || http.DefaultTransport != shared || shared.MaxIdleConnsPerHost != oldHost || shared.MaxIdleConns != oldTotal || shared.IdleConnTimeout != oldIdle {
		t.Fatal("bridge altered the shared transport")
	}
	if tr.MaxIdleConnsPerHost != 32 || tr.MaxIdleConns != 128 || tr.IdleConnTimeout != 3*time.Second || client.Timeout != 185*time.Second {
		t.Fatal("unexpected bridge connection or request limits")
	}
	var hits atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		http.Redirect(w, r, "/must-not-follow", http.StatusTemporaryRedirect)
	}))
	defer server.Close()
	b := &bridge{url: server.URL, token: "test", client: client}
	status, _, err := b.command(t.Context(), "test-user", struct{}{})
	if err != nil || status != http.StatusTemporaryRedirect || hits.Load() != 1 {
		t.Fatalf("redirect: status %d, error %v, calls %d", status, err, hits.Load())
	}
}
