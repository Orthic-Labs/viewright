package journeys

import (
	"fmt"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	markdownOpenTimeDoc      = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	markdownOpenTimeRows     = `aside [role="treeitem"][data-vr-tree-path]`
	markdownOpenTimeFirst    = "Paragraph 00000 of the open-time document"
	markdownOpenTimeParas    = 1000
	markdownOpenTimeLimitMs  = 3600
	markdownOpenTimeStartTxt = "# Start tab\n\nthe tab opened at launch\n"
)

func markdownOpenTimeLargeSource() string {
	var b strings.Builder
	b.WriteString("# Open time document\n\n")
	for i := 0; i < markdownOpenTimeParas; i++ {
		fmt.Fprintf(&b, "Paragraph %05d of the open-time document, long enough to give the renderer real text to lay out.\n\n", i)
	}
	return b.String()
}

// TestFirstOpenOfALargeMarkdownTabIsMeasuredAndBounded is the Rust test of the same name.
// The limit is 3,600 ms, as in the Rust header; the time is logged for the run's evidence.
// Not covered here, still in Rust: none.
func TestFirstOpenOfALargeMarkdownTabIsMeasuredAndBounded(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		startPath := s.Write("docs/start.md", []byte(markdownOpenTimeStartTxt))
		large := markdownOpenTimeLargeSource()
		largePath := s.Write("docs/large.md", []byte(large))

		s.OpenFile(startPath)
		s.WaitActiveTab("/docs/start.md", 90*time.Second)
		s.WaitFor(markdownOpenTimeDoc, "present", 60*time.Second)

		// The large file's sidebar row, fully visible, read as a centre point.
		row := vr.Locator{Selector: markdownOpenTimeRows}
		s.Eventually("the large.md sidebar row is visible", 20*time.Second, func() bool {
			for i, m := range s.All(markdownOpenTimeRows) {
				if strings.HasSuffix(strings.ReplaceAll(m.Attrs["data-vr-tree-path"], `\`, "/"), "/docs/large.md") {
					row.Nth = i
					return m.Visible && m.Box.Width > 0 && m.Box.Height > 0
				}
			}
			return false
		})
		box := s.One(row).Box

		// Timed: one click on the row, then until the tab is selected and its first paragraph shows.
		started := time.Now()
		s.ClickAt(box.X+box.Width/2, box.Y+box.Height/2, 1)
		s.WaitActiveTab("/docs/large.md", 60*time.Second)
		s.Eventually("the first paragraph of large.md is shown", 60*time.Second, func() bool {
			m, ok := s.Look(markdownOpenTimeDoc)
			return ok && strings.Contains(m.Text, markdownOpenTimeFirst)
		})
		elapsed := time.Since(started).Milliseconds()

		s.T.Logf("markdown_open_time: first open of a %d-paragraph Markdown tab took %d ms (limit %d ms)",
			markdownOpenTimeParas, elapsed, markdownOpenTimeLimitMs)
		if elapsed > markdownOpenTimeLimitMs {
			s.T.Fatalf("first open within the generous limit: %d ms > %d ms", elapsed, markdownOpenTimeLimitMs)
		}

		// Opening is not an edit: the file on disk is still what the journey wrote.
		s.Unchanged(largePath, []byte(large))
	})
}
