package main

import (
	"io/fs"
	"net/http"
	"os"
	"path"
)

// FileServer normally lists directories without index.html. Build directories
// may contain only public assets but their names should not be enumerable.
type indexedDirectories struct{ fs.FS }

func (f indexedDirectories) Open(name string) (fs.File, error) {
	file, err := f.FS.Open(name)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err == nil && info.IsDir() {
		var index fs.FileInfo
		index, err = fs.Stat(f.FS, path.Join(name, "index.html"))
		if err == nil && !index.Mode().IsRegular() {
			err = fs.ErrNotExist
		}
	}
	if err != nil {
		file.Close()
		return nil, err
	}
	return file, nil
}
func staticUI(dir string) (http.Handler, *os.Root, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, nil, err
	}
	return http.FileServerFS(indexedDirectories{root.FS()}), root, nil
}
