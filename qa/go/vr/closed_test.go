package vr

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestFileClosedDetectsAnOpenHandle(t *testing.T) {
	if runtime.GOOS != "darwin" && runtime.GOOS != "windows" {
		t.Skip("desktop hosts only")
	}
	path := filepath.Join(t.TempDir(), "document.txt")
	if err := os.WriteFile(path, []byte("document"), 0600); err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := filesClosed([]string{path}); err == nil {
		t.Error("open file reported closed")
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	if err := filesClosed([]string{path}); err != nil {
		t.Fatalf("closed file: %v", err)
	}
}
