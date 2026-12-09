package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"syscall"
	"time"
)

// egressGuard is the authoritative SSRF boundary for custom model endpoints.
// It inspects the address the transport is actually about to dial, inside
// DialContext.Control, so a DNS rebind between a pre-check and the connect
// is blocked here rather than after the connection exists.
func egressGuard(network, address string) error {
	host, _, err := net.SplitHostPort(address)
	if err != nil {
		return err
	}
	ip := net.ParseIP(strings.Trim(host, "[]"))
	if ip == nil {
		return errors.New("无法解析目标地址")
	}
	if ip4 := ip.To4(); ip4 != nil {
		a, b := ip4[0], ip4[1]
		switch {
		case a == 0 || a == 10 || a == 127:
			return errors.New("禁止访问回环或私有地址")
		case a == 100 && b >= 64 && b <= 127:
			return errors.New("禁止访问运营商级 NAT 地址")
		case a == 169 && b == 254:
			return errors.New("禁止访问链路本地地址")
		case a == 172 && b >= 16 && b <= 31:
			return errors.New("禁止访问私有地址")
		case a == 192 && (b == 168 || b == 0):
			return errors.New("禁止访问私有地址")
		case a == 198 && (b == 18 || b == 19):
			return errors.New("禁止访问基准测试地址")
		case a >= 224:
			return errors.New("禁止访问组播地址")
		}
		return nil
	}
	switch {
	case ip.IsLoopback() || ip.IsUnspecified() || ip.IsMulticast():
		return errors.New("禁止访问回环或组播地址")
	case ip.IsPrivate(): // fc00::/7 ULA (and mapped RFC1918 via To4 above)
		return errors.New("禁止访问私有地址")
	case ip.IsLinkLocalUnicast(): // fe80::/10
		return errors.New("禁止访问链路本地地址")
	}
	return nil
}

// egressClient dials through egressGuard, ignores environment proxies and
// never follows redirects, so no hop can smuggle a private destination.
// (http.Transport no longer carries CheckRedirect; it lives on the Client.)
func egressClient() *http.Client {
	dialer := &net.Dialer{
		Timeout: 10 * time.Second,
		Control: func(network, address string, _ syscall.RawConn) error {
			return egressGuard(network, address)
		},
	}
	return &http.Client{
		Transport: &http.Transport{Proxy: nil, DialContext: dialer.DialContext},
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

type egressRequest struct {
	URL     string            `json:"url"`
	Method  string            `json:"method"`
	Headers map[string]string `json:"headers"`
	Body    string            `json:"body"` // base64
	Timeout int               `json:"timeoutMs"`
}

var egressAllowedHeaders = map[string]bool{
	"Authorization":  true,
	"Content-Type":   true,
	"Accept":         true,
	"X-Goog-Api-Key": true,
}

// egressHandler serves POST /internal/fetch. It is mounted behind the same
// loopback + bearer guard as /internal/db, so only the local rules engine
// can route custom-model requests through it.
func egressHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		problem(w, 405, "请求方法无效。")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	var in egressRequest
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		problem(w, 400, "请求格式错误。")
		return
	}
	u, err := url.Parse(in.URL)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.Fragment != "" {
		problem(w, 400, "仅允许无凭据的 HTTPS 地址。")
		return
	}
	if in.Method == "" {
		in.Method = http.MethodPost
	}
	if in.Method != http.MethodPost && in.Method != http.MethodGet {
		problem(w, 400, "请求方法无效。")
		return
	}
	body, err := base64.StdEncoding.DecodeString(in.Body)
	if err != nil {
		problem(w, 400, "请求体编码无效。")
		return
	}
	req, err := http.NewRequestWithContext(r.Context(), in.Method, u.String(), bytes.NewReader(body))
	if err != nil {
		problem(w, 400, "请求地址无效。")
		return
	}
	for name, value := range in.Headers {
		if egressAllowedHeaders[name] && value != "" {
			req.Header.Set(name, value)
		}
	}
	timeout := in.Timeout
	if timeout <= 0 || timeout > 180_000 {
		timeout = 60_000
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Duration(timeout)*time.Millisecond)
	defer cancel()
	resp, err := egressClient().Do(req.WithContext(ctx))
	if err != nil {
		problem(w, 502, "出口请求失败。")
		return
	}
	defer resp.Body.Close()
	payload, err := io.ReadAll(io.LimitReader(resp.Body, 512<<10))
	if err != nil {
		problem(w, 502, "读取响应失败。")
		return
	}
	outHeaders := map[string]string{}
	for _, name := range []string{"Content-Type"} {
		if value := resp.Header.Get(name); value != "" {
			outHeaders[name] = value
		}
	}
	platformJSON(w, map[string]any{
		"status":  resp.StatusCode,
		"headers": outHeaders,
		"body":    base64.StdEncoding.EncodeToString(payload),
	})
}
