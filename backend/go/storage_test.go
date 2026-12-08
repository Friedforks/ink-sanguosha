package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
)

func storageCall(t *testing.T, db *storage, want int, mode string, statements ...sqlStatement) []statementResult {
	t.Helper()
	data, err := json.Marshal(sqlCall{Mode: mode, Statements: statements})
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	db.ServeHTTP(rec, httptest.NewRequest("POST", "/internal/db", bytes.NewReader(data)))
	if rec.Code != want {
		t.Fatalf("storage %s status=%d, want %d: %s", mode, rec.Code, want, rec.Body.String())
	}
	if want != 200 {
		return nil
	}
	var result struct {
		Results []statementResult `json:"results"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result.Results
}

func TestSQLiteCommitRestartAndCAS(t *testing.T) {
	path := filepath.Join(t.TempDir(), "game.db")
	migrations := filepath.Join("..", "..", "drizzle")
	var events atomic.Int32
	changed := func(code string) {
		if code != "ABCDEF" {
			t.Errorf("unexpected invalidation: %q", code)
		}
		events.Add(1)
	}
	first, err := openStorage(path, migrations, changed)
	if err != nil {
		t.Fatal(err)
	}
	create := sqlStatement{"INSERT OR IGNORE INTO rooms(code,rev,payload,expires) VALUES(?,0,?,?)", []any{"ABCDEF", "first", 5000}}
	save := sqlStatement{"UPDATE rooms SET rev=rev+1,payload=? WHERE code=? AND rev=?", []any{"saved", "ABCDEF", 0}}
	receipt := sqlStatement{"INSERT INTO chat_requests(room,member,request) SELECT code,?,? FROM rooms WHERE code=? AND rev=?", []any{"uid", "send1", "ABCDEF", 0}}
	get := sqlStatement{"SELECT rev,payload FROM rooms WHERE code=?", []any{"ABCDEF"}}
	storageCall(t, first, 200, "run", create)
	storageCall(t, first, 200, "run", create)
	storageCall(t, first, 500, "batch", save, sqlStatement{"INSERT INTO absent VALUES(1)", nil})
	before := storageCall(t, first, 200, "first", get)[0].Results[0]
	if before["payload"] != "first" || events.Load() != 1 {
		t.Fatalf("failed transaction changed state or emitted event: %v, %d", before, events.Load())
	}

	var committed atomic.Int32
	var group sync.WaitGroup
	for i := 0; i < 12; i++ {
		group.Go(func() {
			result := storageCall(t, first, 200, "batch", receipt, save)
			if result[1].Meta.Changes == 1 {
				committed.Add(1)
			}
		})
	}
	group.Wait()
	if committed.Load() != 1 || events.Load() != 2 {
		t.Fatalf("commits=%d, notifications=%d", committed.Load(), events.Load())
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}

	second, err := openStorage(path, migrations, changed)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	after := storageCall(t, second, 200, "first", get)[0].Results[0]
	if after["payload"] != "saved" || after["rev"] != float64(1) {
		t.Fatalf("recovered row: %v", after)
	}
	receipts := sqlStatement{"SELECT member,request FROM chat_requests WHERE room=?", []any{"ABCDEF"}}
	if rows := storageCall(t, second, 200, "all", receipts)[0].Results; len(rows) != 1 || rows[0]["request"] != "send1" {
		t.Fatalf("receipts: %v", rows)
	}
	storageCall(t, second, 200, "run", sqlStatement{"DELETE FROM rooms WHERE expires<=?", []any{5000}})
	if rows := storageCall(t, second, 200, "all", receipts)[0].Results; len(rows) != 0 || events.Load() != 3 {
		t.Fatalf("expiry rows=%v notifications=%d", rows, events.Load())
	}
}
