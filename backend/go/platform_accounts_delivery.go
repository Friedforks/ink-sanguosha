package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/mail"
	"net/smtp"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
)

//go:embed accountdata/common.sha256
var accountCommon []byte

func commonPassword(s string) bool {
	switch strings.ToLower(s) {
	case "password123", "password1234", "password123!", "p@ssw0rd!", "qwerty123456":
		return true
	}
	h := sha256.Sum256([]byte(strings.ToLower(s)))
	n := len(accountCommon) / 32
	at := sort.Search(n, func(i int) bool { return bytes.Compare(accountCommon[i*32:(i+1)*32], h[:]) >= 0 })
	return at < n && bytes.Equal(accountCommon[at*32:(at+1)*32], h[:])
}
// Keep the filename aliases in sync with app/game-ui/public-portrait.ts.
// The uppercase SP editions and the lowercase sp editions are distinct.
func portraitAlias(name string) string {
	name = strings.ReplaceAll(name, "·", "")
	switch name {
	case "SP孙尚香", "界孙权":
		return name
	case "仲帝袁术":
		return "袁术"
	case "国战关羽", "国战黄月英", "国战许褚":
		return strings.TrimPrefix(name, "国战")
	}
	if strings.HasPrefix(name, "界") {
		return strings.TrimPrefix(name, "界")
	}
	return strings.TrimPrefix(name, "SP")
}

func (a *accountService) hero(name string) bool {
	runes := []rune(name)
	if len(runes) < 1 || len(runes) > 24 {
		return false
	}
	for _, r := range runes {
		if !unicode.IsLetter(r) && r != '·' {
			return false
		}
	}
	name = portraitAlias(name)
	if name == "" {
		return false
	}
	var points []string
	for _, r := range name {
		points = append(points, strconv.FormatInt(int64(r), 16))
	}
	stem := strings.Join(points, "-")
	// Docker ships the built UI without the source public/ directory.
	root := getenv("INK_UI_DIR", "public")
	for _, ext := range []string{".webp", ".svg", ".png"} {
		stat, err := os.Stat(filepath.Join(root, "assets", "heroes", stem+ext))
		if err == nil && stat.Mode().IsRegular() {
			return true
		}
	}
	return false
}
func (a *accountService) configure() error {
	var err error
	a.words, err = readWords(os.Getenv("INK_FILTER_WORDS"))
	if err != nil {
		return err
	}
	a.filter.Store(compileWords(a.words))
	blocked, err := readWords(os.Getenv("INK_BLOCKED_MAIL_DOMAINS"))
	if err != nil {
		return err
	}
	for _, d := range blocked {
		a.blocked[d] = true
	}
	if addr := os.Getenv("INK_SMTP_ADDR"); addr != "" {
		host, _, err := net.SplitHostPort(addr)
		if err != nil {
			return errors.New("INK_SMTP_ADDR must include host and port")
		}
		from := os.Getenv("INK_SMTP_FROM")
		parsed, err := mail.ParseAddress(from)
		if err != nil || parsed.Address != from {
			return errors.New("invalid INK_SMTP_FROM")
		}
		user, password := os.Getenv("INK_SMTP_USER"), os.Getenv("INK_SMTP_PASSWORD")
		if (user == "") != (password == "") {
			return errors.New("configure both SMTP username and password")
		}
		mode := getenv("INK_SMTP_TLS", "starttls")
		if mode != "starttls" && mode != "implicit" {
			return errors.New("INK_SMTP_TLS must be starttls or implicit")
		}
		a.mail = func(ctx context.Context, to, purpose, code string) error {
			conn, err := (&net.Dialer{Timeout: 10 * time.Second}).DialContext(ctx, "tcp", addr)
			if err != nil {
				return err
			}
			defer conn.Close()
			deadline := time.Now().Add(15 * time.Second)
			if cd, ok := ctx.Deadline(); ok && cd.Before(deadline) {
				deadline = cd
			}
			_ = conn.SetDeadline(deadline)
			cfg := &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}
			if mode == "implicit" {
				conn = tls.Client(conn, cfg)
			}
			client, err := smtp.NewClient(conn, host)
			if err != nil {
				return err
			}
			defer client.Close()
			if mode == "starttls" {
				if err = client.StartTLS(cfg); err != nil {
					return err
				}
			}
			if user != "" {
				if err = client.Auth(smtp.PlainAuth("", user, password, host)); err != nil {
					return err
				}
			}
			if err = client.Mail(from); err != nil {
				return err
			}
			if err = client.Rcpt(to); err != nil {
				return err
			}
			w, err := client.Data()
			if err != nil {
				return err
			}
			_, err = io.WriteString(w, accountMail(from, to, purpose, code))
			if err != nil {
				return err
			}
			// A 250 after DATA is delivery acceptance. A later QUIT error cannot undo it.
			if err = w.Close(); err != nil {
				return err
			}
			_ = client.Quit()
			return nil
		}
	} else if dir := os.Getenv("INK_MAIL_DIR"); dir != "" {
		if err = os.MkdirAll(dir, 0700); err != nil {
			return err
		}
		a.mail = func(_ context.Context, to, purpose, code string) error {
			// Test mailbox is outside the public document root and is never an HTTP route.
			f, err := os.OpenFile(filepath.Join(dir, randomID(16)+".eml"), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
			if err != nil {
				return err
			}
			_, err = f.WriteString(accountMail("ink@localhost", to, purpose, code))
			closeErr := f.Close()
			if err != nil {
				return err
			}
			return closeErr
		}
	}
	secret := os.Getenv("INK_TURNSTILE_SECRET")
	a.siteKey = os.Getenv("INK_TURNSTILE_SITE_KEY")
	if (secret == "") != (a.siteKey == "") {
		return errors.New("configure both Turnstile secret and public site key")
	}
	if secret != "" {
		client := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
		a.captcha = func(ctx context.Context, token, ip string) bool {
			if token == "" || len(token) > 4096 {
				return false
			}
			form := url.Values{"secret": {secret}, "response": {token}, "remoteip": {ip}}
			req, err := http.NewRequestWithContext(ctx, "POST", "https://challenges.cloudflare.com/turnstile/v0/siteverify", strings.NewReader(form.Encode()))
			if err != nil {
				return false
			}
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			res, err := client.Do(req)
			if err != nil {
				return false
			}
			defer res.Body.Close()
			var body struct{ Success bool }
			return res.StatusCode == 200 && json.NewDecoder(io.LimitReader(res.Body, 16384)).Decode(&body) == nil && body.Success
		}
	}
	return nil
}
func accountMail(from, to, purpose, code string) string {
	if purpose == "review" {
		return fmt.Sprintf("From: %s\r\nTo: %s\r\nDate: %s\r\nSubject: Ink Sanguosha review\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n%s\r\n", from, to, time.Now().UTC().Format(time.RFC1123Z), code)
	}
	what := map[string]string{"register": "注册账号", "reset": "重置密码", "old-email": "确认原邮箱", "new-email": "确认新邮箱"}[strings.Split(purpose, ":")[0]]
	return fmt.Sprintf("From: %s\r\nTo: %s\r\nDate: %s\r\nSubject: Ink Sanguosha verification\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n墨阵三国杀 · %s\r\n验证码 %s，10 分钟有效。\r\n", from, to, time.Now().UTC().Format(time.RFC1123Z), what, code)
}
