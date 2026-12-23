package fixture

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

// TestLargeTextIsTheStoredContent makes the text file in memory, with no download and no app, and
// checks its size, its line count and its SHA-256 against the values the shell-files page states.
func TestLargeTextIsTheStoredContent(t *testing.T) {
	data := LargeText()
	if len(data) != LargeTextBytes {
		t.Fatalf("large text is %d bytes, want %d", len(data), LargeTextBytes)
	}
	if lines := bytes.Count(data, []byte("\n")); lines != LargeTextLines {
		t.Fatalf("large text has %d lines, want %d", lines, LargeTextLines)
	}
	if err := checkDigest("large text", data, LargeTextBytes, LargeTextSHA256); err != nil {
		t.Fatal(err)
	}
}

// TestCheckDigestRefusesAChangedByte shows that the check fails when one byte differs, so the
// writers cannot put a wrong file in place.
func TestCheckDigestRefusesAChangedByte(t *testing.T) {
	data := LargeText()
	data[len(data)-2] ^= 1
	if err := checkDigest("large text", data, LargeTextBytes, LargeTextSHA256); err == nil {
		t.Fatal("a changed byte passed the SHA-256 check")
	}
}

// TestWriteBigFolderTwice makes the folder, then makes it again over the first one.
func TestWriteBigFolderTwice(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "big")
	for run := 1; run <= 2; run++ {
		if err := WriteBigFolder(dir); err != nil {
			t.Fatalf("run %d: %v", run, err)
		}
	}
}

// TestWriteBigFolderRefusesAnotherLoop: something else named loop is reported, not taken for the link.
func TestWriteBigFolderRefusesAnotherLoop(t *testing.T) {
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, "loop"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := WriteBigFolder(dir); err == nil {
		t.Fatal("a folder named loop passed as the self link")
	}
}
