package fixture

import (
	"bytes"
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
