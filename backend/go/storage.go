package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	_ "modernc.org/sqlite"
)

// storage owns the single SQLite connection. A batch is atomic, including the
// revision check, recorded history, replay frame and client chat receipt.
type storage struct {
	db      *sql.DB
	changed func(string)
}

func openStorage(path, migrationsDir string, changed func(string)) (*storage, error) {
	dsn := "file::memory:"
	if path != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return nil, err
		}
		file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
		if err != nil {
			return nil, err
		}
		if err = file.Close(); err != nil {
			return nil, err
		}
		absolute, err := filepath.Abs(path)
		if err != nil {
			return nil, err
		}
		// An absolute file URI also escapes literal ? or # in Unix paths.
		name := filepath.ToSlash(absolute)
		if !strings.HasPrefix(name, "/") {
			name = "/" + name
		}
		dsn = (&url.URL{Scheme: "file", Path: name}).String()
	}
	// These two pragmas are connection-local. Reapply them even if the driver
	// replaces its connection after a cancelled query.
	db, err := sql.Open("sqlite", dsn+"?_pragma=foreign_keys(ON)&_pragma=busy_timeout(5000)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &storage{db: db, changed: changed}
	if err := s.initialize(migrationsDir); err != nil {
		db.Close()
		return nil, err
	}
	return s, nil
}

func (s *storage) Close() error { return s.db.Close() }

func (s *storage) initialize(migrationsDir string) error {
	if _, err := s.db.Exec("PRAGMA journal_mode=WAL"); err != nil {
		return err
	}
	files, err := filepath.Glob(filepath.Join(migrationsDir, "*.sql"))
	if err != nil {
		return err
	}
	if len(files) == 0 {
		return errors.New("no game schema migrations found")
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("CREATE TABLE IF NOT EXISTS ink_schema_migrations(name TEXT PRIMARY KEY)"); err != nil {
		return err
	}
	if _,err=tx.Exec(ruleJournalSchema);err!=nil{return err}
	for _, file := range files {
		name := filepath.Base(file)
		var applied int
		if err := tx.QueryRow("SELECT count(*) FROM ink_schema_migrations WHERE name=?", name).Scan(&applied); err != nil {
			return err
		}
		if applied != 0 {
			continue
		}
		source, err := os.ReadFile(file)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(string(source)); err != nil {
			return fmt.Errorf("apply %s: %w", name, err)
		}
		if _, err := tx.Exec("INSERT INTO ink_schema_migrations(name) VALUES(?)", name); err != nil {
			return err
		}
	}
	// Record only actual changes. A stale compare-and-swap affects zero rows
	// and never produces a notification, including during concurrent AI jobs.
	if _, err := tx.Exec("CREATE TABLE IF NOT EXISTS ink_dirty_rooms(code TEXT PRIMARY KEY)"); err != nil {
		return err
	}
	for event, row := range map[string]string{"INSERT": "NEW", "UPDATE": "NEW", "DELETE": "OLD"} {
		query := fmt.Sprintf("CREATE TRIGGER IF NOT EXISTS ink_rooms_%s AFTER %s ON rooms BEGIN INSERT INTO ink_dirty_rooms(code) VALUES(%s.code) ON CONFLICT DO NOTHING; END", event, event, row)
		if _, err := tx.Exec(query); err != nil {
			return err
		}
	}
	return tx.Commit()
}

type sqlStatement struct {
	SQL  string `json:"sql"`
	Args []any  `json:"args"`
}

type sqlCall struct {
	Mode       string         `json:"mode"`
	Statements []sqlStatement `json:"statements"`
}

type resultMeta struct {
	Changes int64 `json:"changes"`
}

type statementResult struct {
	Results []map[string]any `json:"results,omitempty"`
	Meta    resultMeta       `json:"meta"`
}

func (stmt sqlStatement) values() ([]any, error) {
	args := make([]any, len(stmt.Args))
	for i, value := range stmt.Args {
		switch v := value.(type) {
		case nil, string, bool:
			args[i] = v
		case json.Number:
			if n, err := v.Int64(); err == nil {
				args[i] = n
			} else {
				f, err := v.Float64()
				if err != nil {
					return nil, err
				}
				args[i] = f
			}
		default:
			return nil, errors.New("invalid SQL argument")
		}
	}
	return args, nil
}

func (s *storage) read(ctx context.Context, stmt sqlStatement, first bool) (statementResult, error) {
	result := statementResult{}
	args, err := stmt.values()
	if err != nil {
		return result, err
	}
	rows, err := s.db.QueryContext(ctx, stmt.SQL, args...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	columns, err := rows.Columns()
	if err != nil {
		return result, err
	}
	for rows.Next() {
		values, addresses := make([]any, len(columns)), make([]any, len(columns))
		for i := range values {
			addresses[i] = &values[i]
		}
		if err := rows.Scan(addresses...); err != nil {
			return result, err
		}
		row := make(map[string]any, len(columns))
		for i, col := range columns {
			if blob, ok := values[i].([]byte); ok {
				row[col] = string(blob)
			} else {
				row[col] = values[i]
			}
		}
		result.Results = append(result.Results, row)
		if first {
			break
		}
	}
	return result, rows.Err()
}

func (s *storage) write(ctx context.Context, statements []sqlStatement) ([]statementResult, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	f, fenced := ctx.Value(fenceContext{}).(roomFence)
	if fenced {
		if err := verifyFence(ctx, tx, f); err != nil {
			return nil, err
		}
	}
	results := make([]statementResult, len(statements))
	for i, stmt := range statements {
		args, err := stmt.values()
		if err != nil {
			return nil, err
		}
		result, err := tx.ExecContext(ctx, stmt.SQL, args...)
		if err != nil {
			return nil, err
		}
		results[i].Meta.Changes, err = result.RowsAffected()
		if err != nil {
			return nil, err
		}
	}
	rows, err := tx.QueryContext(ctx, "DELETE FROM ink_dirty_rooms RETURNING code")
	if err != nil {
		return nil, err
	}
	var codes []string
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			rows.Close()
			return nil, err
		}
		codes = append(codes, code)
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	if s.changed != nil {
		for _, code := range codes {
			s.changed(code)
		}
	}
	return results, nil
}

// ServeHTTP is mounted only behind the gateway's authenticated loopback route.
func (s *storage) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 96<<20))
	decoder.UseNumber()
	var call sqlCall
	if err := decoder.Decode(&call); err != nil || decoder.Decode(new(any)) != io.EOF ||
		len(call.Statements) == 0 || len(call.Statements) > 2048 ||
		(call.Mode != "batch" && len(call.Statements) != 1) {
		http.Error(w, "invalid storage request", 400)
		return
	}
	var results []statementResult
	var err error
	switch call.Mode {
	case "first", "all":
		if !strings.HasPrefix(strings.ToUpper(strings.TrimSpace(call.Statements[0].SQL)), "SELECT ") {
			http.Error(w, "invalid query", 400)
			return
		}
		var result statementResult
		result, err = s.read(r.Context(), call.Statements[0], call.Mode == "first")
		results = []statementResult{result}
	case "run", "batch":
		ctx := r.Context()
		if key := r.Header.Get("X-Ink-Fence"); key != "" {
			code := r.Header.Get("X-Ink-Room")
			if !roomCode.MatchString(code) {
				http.Error(w, "invalid room fence", 400)
				return
			}
			ctx = context.WithValue(ctx, fenceContext{}, roomFence{code: code, key: key})
		}
		results, err = s.write(ctx, call.Statements)
	default:
		http.Error(w, "invalid storage mode", 400)
		return
	}
	if err != nil {
		http.Error(w, "storage operation failed", 500)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"results": results})
}
