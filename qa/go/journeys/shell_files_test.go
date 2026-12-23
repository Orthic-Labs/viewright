package journeys

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	shellFilesOriginal   = "# Keep\n\nfirst paragraph\n"
	shellFilesMarker     = "VRQA-refused-3c81d2"
	shellFilesRawSource  = `button[aria-label="Show raw Markdown source"]`
	shellFilesEditor     = `[data-vr-pane-state="active"] .cm-content`
	shellFilesLines      = `[data-vr-pane-state="active"] .cm-content .cm-line`
	shellFilesDirty      = `[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]`
	shellFilesError      = `[aria-label="Something went wrong"]`
	shellFilesCloseError = `button[aria-label="Close error"]`
)

// shellFilesText is the source editor's lines, one per line, as the page shows them.
func shellFilesText(s *vr.Session) string {
	var lines []string
	for _, m := range s.All(shellFilesLines) {
		lines = append(lines, m.Text)
	}
	return strings.Join(lines, "\n")
}

// shellFilesTypeAtEnd puts the caret at the end of the source editor with a click right of its last
// line, then types marker and waits until the editor shows it.
func shellFilesTypeAtEnd(s *vr.Session, marker string) {
	s.T.Helper()
	s.StartEditing()
	s.Eventually("source editor mounted", 30*time.Second, func() bool { return s.Exists(shellFilesEditor) })
	atEnd := func() bool {
		c := s.CaretIn(shellFilesEditor)
		return c.Inside && c.Focused
	}
	for range 3 {
		var last vr.Match
		s.Eventually("the editor has a line", 15*time.Second, func() bool {
			lines := s.All(shellFilesLines)
			if len(lines) == 0 {
				return false
			}
			last = lines[len(lines)-1]
			return true
		})
		s.ClickAt(last.Box.X+last.Box.Width-3, last.Box.Y+last.Box.Height/2, 1)
		if s.Within(5*time.Second, atEnd) {
			break
		}
	}
	s.Require(atEnd(), "caret at end of document")
	s.Type(marker)
	s.Eventually("editor shows marker", 15*time.Second, func() bool {
		return strings.Contains(shellFilesText(s), marker)
	})
}

// shellFilesRefuse makes file, and on macOS its folder, refuse writes. The returned release
// restores both; the test also restores them when it ends.
func shellFilesRefuse(t testing.TB, file string) func() {
	t.Helper()
	dir := filepath.Dir(file)
	fileInfo, err := os.Stat(file)
	if err != nil {
		t.Fatal(err)
	}
	dirInfo, err := os.Stat(dir)
	if err != nil {
		t.Fatal(err)
	}
	restore := func() {
		if runtime.GOOS == "darwin" {
			if err := os.Chmod(dir, dirInfo.Mode().Perm()); err != nil {
				t.Errorf("restore folder %s: %v", dir, err)
			}
		}
		if err := os.Chmod(file, fileInfo.Mode().Perm()); err != nil {
			t.Errorf("restore file %s: %v", file, err)
		}
	}
	if err := os.Chmod(file, fileInfo.Mode().Perm()&^0o222); err != nil {
		t.Fatalf("make %s read-only: %v", file, err)
	}
	if runtime.GOOS == "darwin" {
		if err := os.Chmod(dir, dirInfo.Mode().Perm()&^0o222); err != nil {
			t.Fatalf("make folder %s read-only: %v", dir, err)
		}
	}
	t.Cleanup(restore)
	return restore
}

// TestRefusedTextSaveKeepsThePreviousFileAndTheEdit is a text save that the file system refuses: the
// previous file stays on disk byte for byte, the error shows, the unsaved edit stays in the editor
// and the tab still shows unsaved changes. Once the file is writable again the same save reaches disk.
//
// Not covered here, still in Rust: nothing. The Rust header names the other journeys that cover the
// successful saves, the 5,000 row folder, the tab switch and the paste.
func TestRefusedTextSaveKeepsThePreviousFileAndTheEdit(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		file := s.Write("docs/keep.md", []byte(shellFilesOriginal))
		s.OpenFile(file)

		// Show raw Markdown source: the button's own press is the state, so the click is not skipped.
		s.ClickUntil("Show raw Markdown source", shellFilesRawSource, 8*time.Second, func() bool {
			return s.Attr(shellFilesRawSource, "aria-pressed") == "true"
		})
		s.Eventually("source editor shows the file text", 30*time.Second, func() bool {
			return strings.Contains(shellFilesText(s), "first paragraph")
		})
		shellFilesTypeAtEnd(s, shellFilesMarker)

		release := shellFilesRefuse(t, file)
		s.Key(vr.Mod() + "+s")
		s.WaitFor(shellFilesError, "present", 30*time.Second)

		s.Require(strings.Contains(shellFilesText(s), shellFilesMarker), "the unsaved edit stays in the editor")
		s.WaitFor(shellFilesDirty, "present", 10*time.Second)
		s.Unchanged(file, []byte(shellFilesOriginal))

		s.Click(shellFilesCloseError)
		release()
		s.Key(vr.Mod() + "+s")
		s.WaitFile("after the file is writable again the save reaches disk", file, 60*time.Second, func(b []byte) bool {
			return strings.Contains(string(b), shellFilesMarker)
		})
	})
}
