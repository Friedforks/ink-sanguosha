package main

import (
	"context"
	"encoding/json"
	"sync"
	"time"
)

type watcher struct {
	uid   string
	dirty chan struct{}
}
type liveRoom struct {
	ctx      context.Context
	cancel   context.CancelFunc
	wake     chan struct{}
	watchers map[*watcher]struct{}
}
type roomHub struct {
	mu     sync.Mutex
	ctx    context.Context
	cancel context.CancelFunc
	rules  *bridge
	rooms  map[string]*liveRoom
}

func newRoomHub(parent context.Context, rules *bridge) *roomHub {
	ctx, cancel := context.WithCancel(parent)
	return &roomHub{ctx: ctx, cancel: cancel, rules: rules, rooms: make(map[string]*liveRoom)}
}
func (h *roomHub) close() { h.cancel() }
func signalChange(ch chan struct{}) {
	select {
	case ch <- struct{}{}:
	default:
	}
}

// Subscribers get a wakeup after commit, never the committing player's data.
func (h *roomHub) changed(code string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if room := h.rooms[code]; room != nil {
		for watcher := range room.watchers {
			signalChange(watcher.dirty)
		}
		signalChange(room.wake)
	}
}
func (h *roomHub) subscribe(code, uid string) (*liveRoom, *watcher, func()) {
	h.mu.Lock()
	defer h.mu.Unlock()
	room := h.rooms[code]
	if room == nil {
		ctx, cancel := context.WithCancel(h.ctx)
		room = &liveRoom{ctx: ctx, cancel: cancel, wake: make(chan struct{}, 1), watchers: make(map[*watcher]struct{})}
		h.rooms[code] = room
		go h.drive(code, room)
	}
	w := &watcher{uid: uid, dirty: make(chan struct{}, 1)}
	room.watchers[w] = struct{}{}
	// Catch a commit between handshake authorization and this subscription.
	signalChange(w.dirty)
	return room, w, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		delete(room.watchers, w)
		if len(room.watchers) == 0 && h.rooms[code] == room {
			delete(h.rooms, code)
			room.cancel()
		}
	}
}

func (h *roomHub) active(code string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	room := h.rooms[code]
	return room != nil && len(room.watchers) > 0
}

func (h *roomHub) activeUID(room *liveRoom) string {
	h.mu.Lock()
	defer h.mu.Unlock()
	for w := range room.watchers {
		return w.uid
	}
	return ""
}

type scheduleView struct {
	Phase    string `json:"phase"`
	Model    bool   `json:"modelPending"`
	Chat     bool   `json:"chatReplyPending"`
	Match    int    `json:"matchNumber"`
	Now      int64  `json:"serverNow"`
	Deadline int64  `json:"decisionDeadline"`
}

// One clock per occupied room. Long model/chat calls run independently of
// deadline checks. A second tick can recover an expired engine lease even
// while the first call is outstanding; the engine atomically claims each job.
func (h *roomHub) drive(code string, room *liveRoom) {
	timer := time.NewTimer(0)
	defer timer.Stop()
	done := make(chan string, 4)
	inFlight := map[string]int{}
	lastStart := map[string]time.Time{}
	launch := func(uid, op string, match int) {
		if inFlight[op] >= 2 || inFlight[op] > 0 && time.Since(lastStart[op]) < 10*time.Second {
			return
		}
		inFlight[op]++
		lastStart[op] = time.Now()
		go func() {
			_, _, _ = h.rules.command(room.ctx, uid, map[string]any{"op": op, "code": code, "matchNumber": match, "visible": true})
			select {
			case done <- op:
			case <-room.ctx.Done():
			}
		}()
	}
	for {
		select {
		case <-room.ctx.Done():
			return
		case op := <-done:
			inFlight[op]--
			// Commit already wakes this loop. The periodic check covers a commit
			// seen before completion, without spinning on a private human prompt.
			continue
		case <-timer.C:
		case <-room.wake:
		}
		uid := h.activeUID(room)
		if uid == "" {
			return
		}
		ctx, cancel := context.WithTimeout(room.ctx, 5*time.Second)
		status, body, err := h.rules.command(ctx, uid, map[string]any{"op": "state", "code": code, "visible": true})
		cancel()
		delay := 5 * time.Second
		var view struct {
			Room scheduleView `json:"room"`
		}
		if err == nil && status == 200 && json.Unmarshal(body, &view) == nil {
			r := view.Room
			if r.Chat {
				launch(uid, "chatTick", r.Match)
			}
			if r.Phase == "playing" {
				// Keep the pure-AI spectator heartbeat alive even during reasoning.
				// A near deadline is checked sooner; hidden human prompts have
				// no public deadline and get a one-second watchdog.
				delay = time.Second
				if until := time.Duration(r.Deadline-r.Now) * time.Millisecond; until > 0 && until < delay {
					delay = max(50*time.Millisecond, until)
				}
				if r.Model {
					launch(uid, "tick", r.Match)
				}
			} else if !r.Chat {
				delay = 20 * time.Second
			}
		}
		timer.Reset(delay)
	}
}
