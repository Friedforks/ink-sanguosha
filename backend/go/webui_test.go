package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBrowserFilesMIMEAndNoListings(t *testing.T) {
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, "assets"), 0755); err != nil {
		t.Fatal(err)
	}
	for file, body := range map[string]string{"index.html": "<title>墨阵</title>", "assets/table.js": "export const table = 1"} {
		if err := os.WriteFile(filepath.Join(dir, file), []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}
	handler, root, err := staticUI(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	for _, test := range []struct {
		path   string
		status int
		mime   string
	}{
		{"/?room=ABC234", 200, "text/html"}, {"/assets/table.js", 200, "javascript"}, {"/assets/", 404, ""}, {"/not-a-route", 404, ""},
	} {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest("GET", test.path, nil))
		if rec.Code != test.status || !strings.Contains(rec.Header().Get("Content-Type"), test.mime) {
			t.Errorf("GET %s got %d %s", test.path, rec.Code, rec.Header().Get("Content-Type"))
		}
	}
}
