package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPortraitAlias(t *testing.T) {
	for name, want := range map[string]string{
		"界·孙权":   "界孙权",
		"界·徐盛":   "徐盛",
		"SP孙尚香":  "SP孙尚香",
		"SP贾诩":   "贾诩",
		"sp庞统":   "sp庞统",
		"陈武董袭·旧": "陈武董袭旧",
		"国战黄月英":  "黄月英",
		"国战于禁":   "国战于禁",
		"仲帝袁术":   "袁术",
		"谋·诸葛亮":  "谋诸葛亮",
	} {
		if got := portraitAlias(name); got != want {
			t.Errorf("portraitAlias(%s) = %s, want %s", name, got, want)
		}
	}
}

func TestProfilePortraitServedAssets(t *testing.T) {
	t.Chdir(t.TempDir())
	create := func(root, file string) {
		dir := filepath.Join(root, "assets", "heroes")
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, file), nil, 0600); err != nil {
			t.Fatal(err)
		}
	}
	a := &accountService{}
	t.Setenv("INK_UI_DIR", "")
	create("public", "5b59-6743.svg")
	if !a.hero("孙权") || a.hero("界孙权") {
		t.Fatal("local portraits must distinguish dedicated editions")
	}
	ui := t.TempDir()
	t.Setenv("INK_UI_DIR", ui)
	create(ui, "754c-5b59-6743.webp")
	create(ui, "4f55-8fdb.webp")
	create(ui, "5173-7fbd.webp")
	if !a.hero("界·孙权") || !a.hero("何进") || !a.hero("国战关羽") {
		t.Fatal("built UI portraits unavailable")
	}
	for _, name := range []string{"孙权", "·", "", "SP", "界", "../何进", "何进.webp", "何进/"} {
		if a.hero(name) {
			t.Errorf("unexpected portrait accepted: %q", name)
		}
	}
}
