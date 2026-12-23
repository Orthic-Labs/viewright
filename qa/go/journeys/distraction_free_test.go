package journeys

import (
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	distractionFreeDoc  = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	distractionFreeBody = "Body paragraph for distraction-free mode."
	distractionFreeSrc  = "# Focus journey\n\nBody paragraph for distraction-free mode.\n"
)

// distractionFreeChrome says whether the sidebar, toolbar, tab strip and document bar are all in the
// page (shown) or all gone (not shown), while the document is mounted and holds its text.
func distractionFreeChrome(s *vr.Session, shown bool) bool {
	s.T.Helper()
	for _, sel := range []string{"aside", ".vr-chrome", `[role="tablist"]`, "[data-vr-doc-bar]", "[data-vr-doc-status-bar]"} {
		n := s.Count(sel)
		if (shown && n == 0) || (!shown && n != 0) {
			return false
		}
	}
	return strings.Contains(s.TextOf(distractionFreeDoc), distractionFreeBody)
}

// distractionFreePress presses chord until done holds, at most three times.
func distractionFreePress(s *vr.Session, what, chord string, done func() bool) {
	s.T.Helper()
	for range 3 {
		s.Key(chord)
		if s.Within(6*time.Second, done) {
			return
		}
	}
	s.T.Fatalf("%s: state never reached after three presses", what)
}

// TestDistractionFreeHidesAndRestoresChrome is distraction-free reading: the shortcut hides the
// sidebar, toolbar, tabs and document bar while the text stays, Escape brings them back, and the
// file on disk does not change.
func TestDistractionFreeHidesAndRestoresChrome(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		file := s.Write("docs/a.md", []byte(distractionFreeSrc))
		s.OpenFile(file)
		s.Eventually("sidebar, toolbar, tabs and document bar shown before the mode", 60*time.Second, func() bool {
			return distractionFreeChrome(s, true)
		})

		distractionFreePress(s, "distraction-free shortcut hides the chrome", vr.Mod()+"+shift+f", func() bool {
			return distractionFreeChrome(s, false)
		})
		s.Eventually("chrome stays hidden with the document text shown", 5*time.Second, func() bool {
			return distractionFreeChrome(s, false)
		})

		distractionFreePress(s, "Escape restores the chrome", "escape", func() bool {
			return distractionFreeChrome(s, true)
		})
		s.Eventually("chrome restored with the document text shown", 5*time.Second, func() bool {
			return distractionFreeChrome(s, true)
		})

		s.Unchanged(file, []byte(distractionFreeSrc))
	})
}
