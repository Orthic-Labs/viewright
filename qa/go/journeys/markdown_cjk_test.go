package journeys

import (
	"fmt"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	markdownCJKDoc    = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	markdownCJKSource = "# Title\n\nBody paragraph\n\n- List item\n\n| Column | Value |\n| --- | --- |\n| Cell | 1 |\n"
)

// markdownCJKBlock is one block of the source: its element, the text that finds it, and the text typed
// at its end.
type markdownCJKBlock struct{ selector, text, typed string }

// Korean in the heading, Japanese in the paragraph, Chinese in the list item, Korean in the table cell.
var markdownCJKBlocks = []markdownCJKBlock{
	{"h1", "Title", "한국어입력"},
	{"p", "Body paragraph", "日本語入力"},
	{"li", "List item", "中文输入法"},
	{"td", "Cell", "한글표입력"},
}

// markdownCJKFind is the Nth match of the block whose text includes text, with the selector that found it.
func markdownCJKFind(s *vr.Session, block markdownCJKBlock) vr.Locator {
	s.T.Helper()
	selector := markdownCJKDoc + " " + block.selector
	var at vr.Locator
	s.Eventually(fmt.Sprintf("the %q block is in the live page", block.text), 20*time.Second, func() bool {
		for i, m := range s.All(selector) {
			if strings.Contains(m.Text, block.text) {
				at = vr.Locator{Selector: selector, Nth: i}
				return true
			}
		}
		return false
	})
	return at
}

// markdownCJKDocText is the text of the live page now.
func markdownCJKDocText(s *vr.Session) string {
	m, _ := s.Look(markdownCJKDoc)
	return m.Text
}

// markdownCJKShows waits until the live page shows text.
func markdownCJKShows(s *vr.Session, text string, limit time.Duration) {
	s.T.Helper()
	s.Eventually(fmt.Sprintf("the page shows %q", text), limit, func() bool {
		return strings.Contains(markdownCJKDocText(s), text)
	})
}

// TestMarkdownCJKComposedTextSavesAndUndoes is the Rust test of the same name.
// The Rust helper types committed characters; Type does the same. It does not drive an IME
// composition, which the Rust journey does not drive either. The caret is read with a Text locator,
// because the door takes no index for CaretIn. Not covered here, still in Rust: none.
func TestMarkdownCJKComposedTextSavesAndUndoes(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := s.Write("docs/cjk.md", []byte(markdownCJKSource))
		var markers []string
		for _, b := range markdownCJKBlocks {
			markers = append(markers, b.typed)
		}

		s.OpenFile(path)
		s.WaitActiveTab("/docs/cjk.md", 90*time.Second)
		markdownCJKShows(s, "List item", 60*time.Second)

		// Type into each block with the caret placed by a real click at its right edge.
		s.StartEditing()
		for _, b := range markdownCJKBlocks {
			at := markdownCJKFind(s, b)
			placed := false
			for range 3 {
				m := s.One(at)
				s.ClickAt(m.Box.X+m.Box.Width-6, m.Box.Y+m.Box.Height/2, 1)
				if s.Within(8*time.Second, func() bool { return s.CaretIn(vr.Locator{Text: b.text}).Inside }) {
					placed = true
					break
				}
			}
			s.Require(placed, "caret in %s: three clicks changed nothing", b.text)
			s.Type(b.typed)
			markdownCJKShows(s, b.typed, 15*time.Second)
		}

		s.Key(vr.Mod() + "+s")
		saved := string(s.WaitFile("typed CJK text reaches the file", path, 60*time.Second, func(c []byte) bool {
			for _, m := range markers {
				if !strings.Contains(string(c), m) {
					return false
				}
			}
			return true
		}))
		s.T.Logf("saved cjk.md:\n%s", saved)

		// Each typed run must share a line with the block text it was typed into.
		onLine := func(block, typed string) bool {
			for _, l := range strings.Split(saved, "\n") {
				if strings.Contains(l, block) && strings.Contains(l, typed) {
					return true
				}
			}
			return false
		}
		s.Require(onLine("# Title", markdownCJKBlocks[0].typed), "heading line holds the Korean text\n%s", saved)
		s.Require(onLine("Body paragraph", markdownCJKBlocks[1].typed), "paragraph line holds the Japanese text\n%s", saved)
		s.Require(onLine("- List item", markdownCJKBlocks[2].typed), "list item holds the Chinese text\n%s", saved)
		s.Require(onLine("| Cell", markdownCJKBlocks[3].typed), "table cell holds the Korean text\n%s", saved)

		// Undo until the page shows none of the typed text.
		gone := func() bool {
			text := markdownCJKDocText(s)
			for _, m := range markers {
				if strings.Contains(text, m) {
					return false
				}
			}
			return true
		}
		for range 12 {
			if gone() {
				break
			}
			before := markdownCJKDocText(s)
			s.Key(vr.Mod() + "+z")
			// Wait for the undo to change the page, at most 3 s, then press again if it is still not gone.
			s.Within(3*time.Second, func() bool { return markdownCJKDocText(s) != before })
		}
		s.Eventually("undo removes all typed CJK text from the page", 5*time.Second, gone)
		for _, b := range markdownCJKBlocks {
			markdownCJKShows(s, b.text, 5*time.Second)
		}

		s.Key(vr.Mod() + "+s")
		undone := string(s.WaitFile("undo removes the typed CJK text from the file", path, 60*time.Second, func(c []byte) bool {
			for _, m := range markers {
				if strings.Contains(string(c), m) {
					return false
				}
			}
			return true
		}))
		for _, needle := range []string{"# Title", "Body paragraph", "- List item", "| Cell |", "| Column | Value |"} {
			s.Require(strings.Contains(undone, needle), "file still holds %q after undo\n%s", needle, undone)
		}
	})
}
