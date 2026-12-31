package journeys

import (
	"bytes"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

func TestMarkdownSaveReopenPreservesExactBytes(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		original := []byte(shellFilesOriginal)
		path := s.Write("docs/round-trip.md", original)
		s.OpenFile(path)
		s.ClickUntil("Show raw Markdown source", shellFilesRawSource, 8*time.Second, func() bool {
			return s.Attr(shellFilesRawSource, "aria-pressed") == "true"
		})
		s.Eventually("source shows original", 30*time.Second, func() bool {
			return strings.Contains(shellFilesText(s), "first paragraph")
		})
		const marker = "VRQA-roundtrip-75ab"
		shellFilesTypeAtEnd(s, marker)
		s.Key(vr.Mod() + "+s")
		saved := s.WaitFile("marker reaches disk", path, 60*time.Second, func(b []byte) bool {
			return bytes.Contains(b, []byte(marker))
		})
		s.WaitFor(shellFilesDirty, "absent", 30*time.Second)
		s.Require(bytes.Count(saved, []byte(marker)) == 1, "marker occurs once")
		without := strings.Replace(string(saved), marker, "", 1)
		s.Require(strings.ReplaceAll(without, "\r\n", "\n") == string(original), "all original text is preserved")
		s.Key(vr.Mod() + "+w")
		s.Eventually("tab closes before reopen", 30*time.Second, func() bool {
			return !strings.HasSuffix(strings.ReplaceAll(s.Attr(vr.ActiveTab, "data-vr-tab-path"), `\`, "/"), "/round-trip.md")
		})
		s.Restart()
		s.OpenFile(path)
		s.ClickUntil("Show raw Markdown source", shellFilesRawSource, 8*time.Second, func() bool {
			return s.Attr(shellFilesRawSource, "aria-pressed") == "true"
		})
		s.Eventually("reopened source contains the saved marker", 30*time.Second, func() bool {
			return strings.Contains(shellFilesText(s), marker)
		})
		s.Never("reopened document becomes dirty", 2*time.Second, func() bool { return s.Exists(shellFilesDirty) })
		actual, err := os.ReadFile(path)
		if err != nil || !bytes.Equal(actual, saved) {
			t.Fatal("reopening changed saved bytes")
		}
	})
}
