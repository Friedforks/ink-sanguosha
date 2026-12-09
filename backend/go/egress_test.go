package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestEgressGuardBlocksPrivateDestinations(t *testing.T) {
	blocked := []string{
		"127.0.0.1:443", "127.8.8.8:443", "10.0.0.1:443", "10.255.255.254:443",
		"172.16.0.1:443", "172.31.255.254:443", "192.168.1.1:443", "192.168.255.254:443",
		"169.254.10.10:443", "100.64.0.1:443", "100.127.255.254:443",
		"198.18.0.1:443", "198.19.255.254:443", "0.0.0.0:443",
		"224.0.0.1:443", "239.255.255.255:443", "240.0.0.1:443",
		"[::1]:443", "[::]:443", "[fd00::1]:443", "[fe80::1]:443", "[ff02::1]:443",
		"[::ffff:192.168.1.1]:443", "[::ffff:10.0.0.1]:443",
	}
	for _, addr := range blocked {
		if err := egressGuard("tcp", addr); err == nil {
			t.Fatalf("egressGuard(%s) allowed a private/loopback/link-local destination", addr)
		}
	}
	allowed := []string{
		"8.8.8.8:443", "1.1.1.1:443", "104.16.132.229:443",
		"[2606:4700::1111]:443", "[2001:4860:4860::8888]:443",
	}
	for _, addr := range allowed {
		if err := egressGuard("tcp", addr); err != nil {
			t.Fatalf("egressGuard(%s) blocked a public destination: %v", addr, err)
		}
	}
}

func TestEgressHandlerRejectsUnsafeInput(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /internal/fetch", egressHandler)
	server := httptest.NewServer(mux)
	defer server.Close()

	post := func(payload map[string]any) int {
		body, _ := json.Marshal(payload)
		resp, err := http.Post(server.URL+"/internal/fetch", "application/json", bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}

	if got := post(map[string]any{"url": "http://example.com/chat/completions", "method": "POST"}); got != 400 {
		t.Fatalf("non-HTTPS url status=%d want 400", got)
	}
	if got := post(map[string]any{"url": "https://user:pass@example.com/chat/completions", "method": "POST"}); got != 400 {
		t.Fatalf("userinfo url status=%d want 400", got)
	}
	if got := post(map[string]any{"url": "https://example.com/x", "method": "DELETE"}); got != 400 {
		t.Fatalf("DELETE method status=%d want 400", got)
	}
	if got := post(map[string]any{"url": "not a url", "method": "POST"}); got != 400 {
		t.Fatalf("malformed url status=%d want 400", got)
	}
	if got := post(map[string]any{"url": "https://example.com/x", "method": "POST", "body": "!!!"}); got != 400 {
		t.Fatalf("bad base64 body status=%d want 400", got)
	}
	// The dial-time guard refuses loopback even on a valid HTTPS envelope.
	if got := post(map[string]any{"url": "https://127.0.0.1:1/chat/completions", "method": "POST"}); got != 502 {
		t.Fatalf("loopback dial status=%d want 502", got)
	}
}
