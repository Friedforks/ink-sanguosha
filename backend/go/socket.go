package main

import (
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/coder/websocket"
)

var roomCode = regexp.MustCompile("^[A-Z2-9]{6}$")

func (s *service) view(ctx context.Context, code, uid string, perspective any) (map[string]any, int, string) {
	short, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	status, body, err := s.rules.call(short, "/view", map[string]any{"code": code, "uid": uid, "viewAs": perspective})
	if err != nil {
		return nil, 502, "暂时无法读取牌局。"
	}
	var result struct {
		Room  map[string]any `json:"room"`
		Error string         `json:"error"`
	}
	if json.Unmarshal(body, &result) != nil {
		return nil, 502, "无法读取牌局数据。"
	}
	if status/100 != 2 {
		if result.Error == "" {
			result.Error = "无法读取牌局。"
		}
		return nil, status, result.Error
	}
	if result.Room == nil {
		return nil, 502, "无法读取牌局数据。"
	}
	return result.Room, 200, ""
}
func sendJSON(ctx context.Context, conn *websocket.Conn, data any) error {
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	timeout, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return conn.Write(timeout, websocket.MessageText, raw)
}

func (s *service) socket(w http.ResponseWriter, r *http.Request) {
	if !sameOrigin(r) {
		problem(w, 403, "请求来源无效。")
		return
	}
	uid, ok := s.playerUID(r)
	if !ok {
		problem(w, 403, "请先输入昵称加入房间。")
		return
	}
	code := strings.ToUpper(r.URL.Query().Get("code"))
	perspective, ok := viewAs(r.URL.Query().Get("viewAs"))
	if !ok || !roomCode.MatchString(code) {
		problem(w, 400, "无效的房号或观战席位。")
		return
	}
	authorized := func() (int, string) {
		if current, ok := s.playerUID(r); !ok || current != uid {
			return 401, "会话已失效，请重新连接。"
		}
		if s.platform == nil {
			return 0, ""
		}
		denied, err := s.platform.sanctioned(r, uid, "account")
		if err != nil {
			return 503, "暂时无法验证权限。"
		}
		if denied {
			return 403, "当前账号受到限制。"
		}
		return s.platform.matchAccess(r.Context(), uid, code, "state")
	}
	if status, msg := authorized(); status != 0 {
		problem(w, status, msg)
		return
	}
	_, status, msg := s.view(r.Context(), code, uid, perspective)
	if status != 200 {
		problem(w, status, msg)
		return
	}
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer conn.CloseNow()
	live, watch, leave := s.rooms.subscribe(code, uid)
	defer leave()
	ctx, cancel := context.WithCancel(live.ctx)
	defer cancel()
	ctx = conn.CloseRead(ctx)
	ping := time.NewTicker(25 * time.Second)
	defer ping.Stop()
	var previous map[string]any
	seq := 0
	for {
		select {
		case <-ctx.Done():
			return
		case <-ping.C:
			if status, msg := authorized(); status != 0 {
				_ = sendJSON(ctx, conn, map[string]any{"type": "error", "status": status, "error": msg})
				return
			}
			bound, stop := context.WithTimeout(ctx, 5*time.Second)
			err := conn.Ping(bound)
			stop()
			if err != nil {
				return
			}
		case <-watch.dirty:
			if status, msg := authorized(); status != 0 {
				_ = sendJSON(ctx, conn, map[string]any{"type": "error", "status": status, "error": msg})
				return
			}
			next, status, msg := s.view(ctx, code, uid, perspective)
			if status != 200 {
				_ = sendJSON(ctx, conn, map[string]any{"type": "error", "status": status, "error": msg})
				return
			}
			if previous == nil {
				if sendJSON(ctx, conn, map[string]any{"type": "snapshot", "seq": 0, "room": next}) != nil {
					return
				}
			} else {
				patch := roomDelta(previous, next)
				if len(patch) == 0 {
					continue
				}
				if sendJSON(ctx, conn, map[string]any{"type": "delta", "base": seq, "seq": seq + 1, "patch": patch}) != nil {
					return
				}
				seq++
			}
			previous = next
		}
	}
}
