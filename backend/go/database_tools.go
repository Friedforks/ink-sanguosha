package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

type backupManifest struct {
	Version  int               `json:"version"`
	At       time.Time         `json:"createdAt"`
	Files    map[string]string `json:"sha256"`
	External map[string]string `json:"externalKeySha256,omitempty"`
}

var backupNames = []string{"ink.sqlite", "account-key", "room-key"}

func databaseTool(args []string) error {
	cmd := args[0]
	f := flag.NewFlagSet(cmd, flag.ContinueOnError)
	data := f.String("data", getenv("INK_DATA_DIR", ".ink-server"), "live data directory")
	database := f.String("database", os.Getenv("INK_DATABASE"), "live database path override")
	from := f.String("from", "", "backup directory to read")
	to := f.String("to", "", "new directory to create; must not exist")
	if err := f.Parse(args[1:]); err != nil {
		return err
	}
	if f.NArg() != 0 {
		return errors.New("unexpected argument after flags")
	}
	if *database == "" {
		*database = filepath.Join(*data, "ink.sqlite")
	}
	switch cmd {
	case "backup":
		if *to == "" {
			return errors.New("backup requires --to NEW_DIRECTORY")
		}
		return createBackup(*data, *database, *to)
	case "restore":
		if *to == "" || *from == "" {
			return errors.New("restore requires --from BACKUP --to NEW_DIRECTORY")
		}
		return restoreBackup(*from, *to)
	case "verify-backup":
		if *from == "" {
			return errors.New("verify-backup requires --from BACKUP")
		}
		_, err := verifyBackup(*from)
		return err
	default:
		return errors.New("commands: backup, verify-backup, restore")
	}
}
func readOnlyDB(file string) (*sql.DB, error) {
	absolute, err := filepath.Abs(file)
	if err != nil {
		return nil, err
	}
	name := filepath.ToSlash(absolute)
	if !strings.HasPrefix(name, "/") {
		name = "/" + name
	}
	return sql.Open("sqlite", (&url.URL{Scheme: "file", Path: name, RawQuery: "mode=ro&_pragma=busy_timeout(5000)"}).String())
}
func checkSQLite(file string) error {
	db, err := readOnlyDB(file)
	if err != nil {
		return err
	}
	defer db.Close()
	var result string
	if err = db.QueryRow("PRAGMA quick_check").Scan(&result); err != nil {
		return err
	}
	if result != "ok" {
		return errors.New("SQLite integrity check failed")
	}
	var exists bool
	if err = db.QueryRow("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='rooms')").Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return errors.New("backup does not contain a game database")
	}
	return nil
}
func copyPrivate(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if err == nil {
		err = out.Sync()
	}
	closeErr := out.Close()
	if err != nil {
		return err
	}
	return closeErr
}
func shaFile(file string) (string, error) {
	in, err := os.Open(file)
	if err != nil {
		return "", err
	}
	defer in.Close()
	digest := sha256.New()
	if _, err = io.Copy(digest, in); err != nil {
		return "", err
	}
	return hex.EncodeToString(digest.Sum(nil)), nil
}
func newBackupDirectory(dst string, write func(string) error) error {
	full, err := filepath.Abs(dst)
	if err != nil {
		return err
	}
	if _, err = os.Lstat(full); err == nil {
		return errors.New("output directory already exists")
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	tmp, err := os.MkdirTemp(filepath.Dir(full), ".ink-backup-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	if err = write(tmp); err != nil {
		return err
	}
	if _, err = os.Lstat(full); !errors.Is(err, os.ErrNotExist) {
		return errors.New("output already exists")
	}
	return os.Rename(tmp, full)
}
func createBackup(data, file, dst string) error {
	return newBackupDirectory(dst, func(tmp string) error {
		manifest := backupManifest{Version: 1, At: time.Now().UTC(), Files: map[string]string{}}
		db, err := readOnlyDB(file)
		if err != nil {
			return err
		}
		// SQLite supplies a single consistent snapshot including committed WAL pages.
		snap := filepath.Join(tmp, "ink.sqlite")
		_, err = db.Exec("VACUUM INTO ?", snap)
		_ = db.Close()
		if err != nil {
			return err
		}
		if err = os.Chmod(snap, 0600); err != nil {
			return err
		}
		if err = checkSQLite(snap); err != nil {
			return err
		}
		for _, item := range []struct{ name, env, dir string }{{"account-key", "INK_AUTH_SECRET", filepath.Dir(file)}, {"room-key", "ROOM_KEY_ENCRYPTION", data}} {
			if os.Getenv(item.env) != "" {
				if manifest.External == nil {
					manifest.External = map[string]string{}
				}
				manifest.External[item.env] = userDigest(os.Getenv(item.env))
				continue
			}
			if err = copyPrivate(filepath.Join(item.dir, item.name), filepath.Join(tmp, item.name)); err != nil {
				return fmt.Errorf("backup %s or supply %s: %w", item.name, item.env, err)
			}
		}
		for _, name := range backupNames {
			sum, err := shaFile(filepath.Join(tmp, name))
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			if err != nil {
				return err
			}
			manifest.Files[name] = sum
		}
		raw, err := json.MarshalIndent(manifest, "", "  ")
		if err != nil {
			return err
		}
		if err = os.WriteFile(filepath.Join(tmp, "manifest.json"), raw, 0600); err != nil {
			return err
		}
		_, err = verifyBackup(tmp)
		return err
	})
}
func verifyBackup(dir string) (backupManifest, error) {
	var m backupManifest
	f, err := os.Open(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return m, err
	}
	defer f.Close()
	dec := json.NewDecoder(io.LimitReader(f, 8192))
	dec.DisallowUnknownFields()
	if err = dec.Decode(&m); err != nil || dec.Decode(new(any)) != io.EOF || m.Version != 1 || m.Files["ink.sqlite"] == "" {
		return m, errors.New("invalid backup manifest")
	}
	for e, fingerprint := range m.External {
		_, invalidHex := hex.DecodeString(fingerprint)
		if (e != "INK_AUTH_SECRET" && e != "ROOM_KEY_ENCRYPTION") || invalidHex != nil || len(fingerprint) != 64 {
			return m, errors.New("unknown external backup key")
		}
	}
	for name, env := range map[string]string{"account-key": "INK_AUTH_SECRET", "room-key": "ROOM_KEY_ENCRYPTION"} {
		_, found := m.Files[name]
		_, external := m.External[env]
		if found == external {
			return m, errors.New("missing or ambiguous restoration key")
		}
	}
	for name, want := range m.Files {
		if !slices.Contains(backupNames, name) {
			return m, errors.New("unexpected backup file name")
		}
		info, err := os.Lstat(filepath.Join(dir, name))
		if err != nil {
			return m, err
		}
		if !info.Mode().IsRegular() {
			return m, errors.New("backup entry is not a regular file")
		}
		got, err := shaFile(filepath.Join(dir, name))
		if err != nil {
			return m, err
		}
		if got != want {
			return m, fmt.Errorf("SHA-256 mismatch for %s", name)
		}
	}
	return m, checkSQLite(filepath.Join(dir, "ink.sqlite"))
}
func restoreBackup(from, dst string) error {
	m, err := verifyBackup(from)
	if err != nil {
		return err
	}
	return newBackupDirectory(dst, func(tmp string) error {
		for name, sum := range m.Files {
			target := filepath.Join(tmp, name)
			if err := copyPrivate(filepath.Join(from, name), target); err != nil {
				return err
			}
			actual, err := shaFile(target)
			if err != nil {
				return err
			}
			if actual != sum {
				return errors.New("source changed while restoring")
			}
		}
		for env, fingerprint := range m.External {
			if os.Getenv(env) == "" || userDigest(os.Getenv(env)) != fingerprint {
				return fmt.Errorf("backup used external %s; provide the original secret before restoring", env)
			}
		}
		return checkSQLite(filepath.Join(tmp, "ink.sqlite"))
	})
}
