package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestTerminalArchiveControllerSeatsAndColdDownload(t *testing.T) {
	p := mmTestPlatform(t, ":memory:")
	mux := http.NewServeMux()
	if err := p.replayRoutes(mux); err != nil {
		t.Fatal(err)
	}
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := p.db.Exec(q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("INSERT INTO rooms(code,rev,payload,expires) VALUES('ABCDEF',0,?,?)", `{"phase":"playing"}`, time.Now().Add(time.Hour).UnixMilli())
	info := `{"mode":"统率三军","match":1,"complete":false}`
	exec("INSERT INTO replay_frames(room,match,rev,info,full_frame,public_frame) VALUES('ABCDEF',1,1,?,?,?)", info, `{"rev":1,"at":1,"private":"牌序","lines":[{"kind":"log","seat":0,"text":"队聊 · 甲：私聊内容"},{"kind":"log","seat":1,"text":"观看牌堆"},{"kind":"chat","seat":0,"text":"队聊 · 公开发言"}]}`, `{"rev":1}`)
	exec("INSERT INTO replay_frames(room,match,rev,info,full_frame,public_frame) VALUES('ABCDEF',1,2,?,?,?)", strings.Replace(info, "false", "true", 1), `{"rev":2,"at":2,"winner":"暖色队"}`, `{"rev":2}`)
	exec("UPDATE rooms SET rev=2,payload=? WHERE code='ABCDEF'", `{"phase":"ended","matchNumber":1,"seats":[{"kind":"human","owner":"a"},{"kind":"human","owner":"a"},{"kind":"human","owner":"a"},{"kind":"human","owner":"b"},{"kind":"human","owner":"b"},{"kind":"human","owner":"b"}],"game":{"players":[{},{},{},{},{},{}]}}`)
	var id string
	var n, seat int
	if err := p.db.QueryRow("SELECT id,count(*),min(seat) FROM platform_results").Scan(&id, &n, &seat); err != nil || n != 2 || seat != 1 {
		t.Fatal(id, n, seat, err)
	}
	exec("INSERT INTO platform_shares VALUES('share',?,'a')", id)
	download := func(route string, want int) string {
		t.Helper()
		res := httptest.NewRecorder()
		mux.ServeHTTP(res, httptest.NewRequest("GET", route, nil))
		if res.Code != want {
			t.Fatalf("%s returned %d: %s", route, res.Code, res.Body.String())
		}
		return res.Body.String()
	}
	download("/api/career/replay/"+id, 401)
	before := download("/api/shared/share", 200)
	if strings.Contains(before, "私聊内容") || !strings.Contains(before, "观看牌堆") || !strings.Contains(before, "公开发言") {
		t.Fatal(before)
	}
	var d struct {
		Meta struct {
			Scope    string
			CardText map[string]string
		}
		Frames []struct {
			Rev     int
			Private string
		}
	}
	if json.Unmarshal([]byte(before), &d) != nil || d.Meta.Scope != "full" || d.Meta.CardText == nil || len(d.Frames) != 2 || d.Frames[0].Private != "牌序" {
		t.Fatal(before)
	}
	exec("DELETE FROM rooms")
	p.pruneArchives(context.Background())
	if err := p.db.QueryRow("SELECT count(*) FROM platform_archive_frames").Scan(&n); err != nil || n != 0 {
		t.Fatal(n, err)
	}
	if after := download("/api/shared/share", 200); after != before {
		t.Fatal("cold copy differs")
	}
	// Previously compressed archives verify their original digest and redact on download.
	legacy := strings.Replace(before, "观看牌堆", "队聊 · 乙：历史私聊", 1)
	var packed bytes.Buffer
	z := gzip.NewWriter(&packed)
	if _, err := z.Write([]byte(legacy)); err != nil {
		t.Fatal(err)
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256(packed.Bytes())
	exec("UPDATE platform_cold_replays SET archive=?,digest=?", packed.Bytes(), digest[:])
	if after := download("/api/shared/share", 200); strings.Contains(after, "历史私聊") || !strings.Contains(after, "公开发言") {
		t.Fatal(after)
	}
	exec("UPDATE platform_cold_replays SET archive=x'12'")
	download("/api/shared/share", 503)
	exec("DELETE FROM platform_shares")
	download("/api/shared/share", 404)
}

func TestRoomWorkerFailoverRejectsOldCommit(t *testing.T) {
	db, err := openStorage(":memory:", "../../drizzle", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := t.Context()
	exec := func(q string) {
		if _, err := db.db.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	exec("CREATE TABLE ink_rule_owners(code TEXT PRIMARY KEY,owner TEXT,fence TEXT)")
	first, second := "worker-a", "worker-b"
	p := rulePool{db: db.db, urls: []string{first, second}, healthy: map[string]bool{first: true, second: false}}
	old, err := p.owner(ctx, "ABCDEF")
	if err != nil {
		t.Fatal(err)
	}
	exec("CREATE TABLE moves(n INTEGER)")
	apply := func(f roomFence) error {
		_, err := db.write(context.WithValue(ctx, fenceContext{}, f), []sqlStatement{{"INSERT INTO moves VALUES(1)", nil}})
		return err
	}
	if err := apply(old); err != nil {
		t.Fatal(err)
	}
	p.healthy[first] = false
	p.healthy[second] = true
	next, err := p.owner(ctx, "ABCDEF")
	if err != nil || next.key == old.key || next.owner != second {
		t.Fatal(next, err)
	}
	if apply(old) == nil {
		t.Fatal("stale worker committed")
	}
	if err := apply(next); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := db.db.QueryRow("SELECT count(*) FROM moves").Scan(&n); err != nil || n != 2 {
		t.Fatal(n, err)
	}
}
