package journeys

import (
	"fmt"
	"regexp"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	findRegexFrame   = `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	findRegexToggle  = `button[aria-label="Regex"]`
	findRegexPattern = "Loc[a-z]+ HTML"
	findRegexSource  = "<!doctype html><title>t</title><main><h1>Local HTML page</h1><p>Another Local HTML paragraph</p></main>"
)

var findRegexMatchesFound = regexp.MustCompile(`^Match 1 of [0-9]+$`)

// findRegexStatus is the Find bar's status line, as the page holds it.
func findRegexStatus(s *vr.Session) string {
	m, _ := s.Look(vr.FindState)
	return m.Text
}

// findRegexSetToggle clicks the Regex toggle until its aria-pressed reads on.
func findRegexSetToggle(s *vr.Session, on bool) {
	want := fmt.Sprint(on)
	s.ClickUntil(fmt.Sprintf("Regex toggle to %v", on), findRegexToggle, 8*time.Second, func() bool {
		return s.Attr(findRegexToggle, "aria-pressed") == want
	})
}

// TestRegexFindWorksInTheInteractiveHTMLPreview opens an HTML file and checks through the Find bar
// that the Regex toggle finds matches for Loc[a-z]+ HTML, that the same text in literal mode finds
// none, and that an unbalanced pattern reports "Invalid regular expression". The file on disk must
// not change.
// Not covered here, still in Rust: none.
func TestRegexFindWorksInTheInteractiveHTMLPreview(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := s.Write("docs/page.html", []byte(findRegexSource))
		s.OpenFile(path)
		s.WaitActiveTab("/docs/page.html", 90*time.Second)
		s.WaitFor(findRegexFrame, "present", 60*time.Second)

		s.OpenFind()
		s.Require(s.Exists(vr.FindBar), "the Find bar never opened after three shortcuts")

		// a. Regex on: the pattern finds the text in the frame.
		findRegexSetToggle(s, true)
		s.SetField(vr.FindInput, findRegexPattern)
		s.Eventually("regex on finds matches in the frame", 30*time.Second, func() bool {
			return findRegexMatchesFound.MatchString(findRegexStatus(s))
		})

		// b. Regex off: the same characters are searched literally and match nothing.
		findRegexSetToggle(s, false)
		s.Eventually("regex off finds nothing for the same pattern", 30*time.Second, func() bool {
			return findRegexStatus(s) == "No matches"
		})

		// c. Regex on again: matches return for the same query.
		findRegexSetToggle(s, true)
		s.Eventually("regex on again finds matches", 30*time.Second, func() bool {
			return findRegexMatchesFound.MatchString(findRegexStatus(s))
		})

		// d. An unbalanced pattern is reported, not silently treated as no match.
		s.SetField(vr.FindInput, "(Local")
		s.Eventually("invalid pattern reports Invalid regular expression", 30*time.Second, func() bool {
			return findRegexStatus(s) == "Invalid regular expression"
		})

		// e. The HTML file is never modified by finding.
		s.Unchanged(path, []byte(findRegexSource))
	})
}
