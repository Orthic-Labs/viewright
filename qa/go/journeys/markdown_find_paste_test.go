package journeys

import (
	"fmt"
	"regexp"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	markdownFindDoc      = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	markdownFindCM       = `[data-vr-pane-state="active"] .cm-content`
	markdownFindRegex    = `button[aria-label="Regex"]`
	markdownFindSource   = `button[aria-label="Show raw Markdown source"]`
	markdownFindOutline  = `button[aria-label="Jump to heading"]`
	markdownFindRowsSel  = `aside [role="treeitem"][data-vr-tree-path]`
	markdownFindTabsSel  = `[role="tablist"] [data-vr-tab-path]`
	markdownFindRowCount = 240
	markdownFindPattern  = "Row [0-9]{4} holds"
	markdownFindTarget   = "Row 0120 "
	markdownFindNewline  = "NEWLINE-MARK-7731"
	markdownFindPaste    = "PASTE-SRC-5519"
	markdownFindEnterMs  = 1500
	markdownFindTxtPat   = "alpha [0-9]+ beta"
	markdownFindTxtSrc   = "alpha 101 beta\nalpha 202 beta\nalpha 303 beta\n"
	markdownFindOutlines = "# Outline heading one\n\nBody text under the first heading.\n\n## Outline heading two\n\nMore body text under the second heading.\n\n### Outline heading three\n\nClosing text.\n"
)

func markdownFindRowsSource() string {
	var b strings.Builder
	b.WriteString("# Find and paste journey\n\n")
	for i := 0; i < markdownFindRowCount; i++ {
		fmt.Fprintf(&b, "Row %04d holds a sentence long enough to give the editor real text to search and split.\n\n", i)
	}
	return b.String()
}

// markdownFindStatus is the find bar's status line, read exactly as the page holds it.
func markdownFindStatus(s *vr.Session) string {
	m, _ := s.Look(vr.FindState)
	return m.Text
}

// markdownFindWaitStatus waits until the status line is exactly want.
func markdownFindWaitStatus(s *vr.Session, want string, limit time.Duration) {
	s.T.Helper()
	s.Eventually(fmt.Sprintf("the find status reads %q", want), limit, func() bool {
		return markdownFindStatus(s) == want
	})
}

// markdownFindWaitTotal waits until the status line reads "Match n of total" for some n.
func markdownFindWaitTotal(s *vr.Session, total int, limit time.Duration) {
	s.T.Helper()
	re := regexp.MustCompile(fmt.Sprintf(`^Match [0-9]+ of %d$`, total))
	s.Eventually(fmt.Sprintf("the find status reads Match n of %d", total), limit, func() bool {
		return re.MatchString(markdownFindStatus(s))
	})
}

// markdownFindOpen presses the find shortcut until the query field has the focus, three times at most.
func markdownFindOpen(s *vr.Session) {
	s.T.Helper()
	for range 3 {
		s.Key(vr.Mod() + "+f")
		if s.Within(6*time.Second, func() bool {
			m, _ := s.Look(vr.FindInput)
			return m.State.Focused
		}) {
			return
		}
	}
	s.T.Fatal("Cmd+F focuses the Find field: the query field did not take focus after three presses")
}

func markdownFindClose(s *vr.Session) {
	s.T.Helper()
	s.Key("escape")
	s.WaitFor(vr.FindBar, "absent", 10*time.Second)
}

// markdownFindSetRegex sets the Regex toggle, pressing it only while aria-pressed disagrees.
func markdownFindSetRegex(s *vr.Session, on bool) {
	s.T.Helper()
	want := fmt.Sprint(on)
	for range 3 {
		if s.Attr(markdownFindRegex, "aria-pressed") == want {
			return
		}
		s.Click(markdownFindRegex)
		if s.Within(8*time.Second, func() bool { return s.Attr(markdownFindRegex, "aria-pressed") == want }) {
			return
		}
	}
	s.T.Fatalf("Regex toggle set to %s: aria-pressed never changed", want)
}

// markdownFindLocate is the first element of selector whose attribute ends with suffix.
func markdownFindLocate(s *vr.Session, selector, attr, suffix string) vr.Locator {
	s.T.Helper()
	var at vr.Locator
	base := suffix[strings.LastIndex(suffix, "/")+1:]
	narrowed := fmt.Sprintf(`%s[%s$="%s"]`, selector, attr, base)
	s.Eventually(selector+" for "+suffix, 20*time.Second, func() bool {
		for i, m := range s.All(narrowed) {
			if strings.HasSuffix(strings.ReplaceAll(m.Attrs[attr], `\`, "/"), suffix) {
				at = vr.Locator{Selector: narrowed, Nth: i}
				return true
			}
		}
		return false
	})
	return at
}

// markdownFindActive says whether the active tab's path ends with suffix.
func markdownFindActive(s *vr.Session, suffix string) bool {
	return strings.HasSuffix(strings.ReplaceAll(s.Attr(vr.ActiveTab, "data-vr-tab-path"), `\`, "/"), suffix)
}

// markdownFindOpenFromSidebar opens a sidebar file as a tab, by a real click on its row.
func markdownFindOpenFromSidebar(s *vr.Session, name string) {
	s.T.Helper()
	suffix := "/docs/" + name
	at := markdownFindLocate(s, markdownFindRowsSel, "data-vr-tree-path", suffix)
	s.ClickUntil("sidebar row "+name, at, 8*time.Second, func() bool { return markdownFindActive(s, suffix) })
}

// markdownFindActivateTab selects an open tab by its strip entry, by a real click.
func markdownFindActivateTab(s *vr.Session, name string) {
	s.T.Helper()
	suffix := "/docs/" + name
	at := markdownFindLocate(s, markdownFindTabsSel, "data-vr-tab-path", suffix)
	s.ClickUntil("tab "+name, at, 8*time.Second, func() bool { return markdownFindActive(s, suffix) })
}

// markdownFindParagraph is the target paragraph of the live page.
func markdownFindParagraph(s *vr.Session) vr.Locator {
	s.T.Helper()
	var at vr.Locator
	s.Eventually("the target paragraph is in the live page", 20*time.Second, func() bool {
		for i, m := range s.All(markdownFindDoc + " p") {
			if strings.Contains(m.Text, markdownFindTarget) {
				at = vr.Locator{Selector: markdownFindDoc + " p", Nth: i}
				return true
			}
		}
		return false
	})
	return at
}

// markdownFindToMiddle wheels over the live page until the target paragraph's middle is near the
// middle of the window, and returns it then. The Rust journey scrolled by script; a wheel does the same.
func markdownFindToMiddle(s *vr.Session) vr.Match {
	s.T.Helper()
	row := markdownFindParagraph(s)
	inMiddle := func(m vr.Match) bool {
		mid := m.Box.Y + m.Box.Height/2
		return m.Visible && m.Box.Height > 0 && mid >= 350 && mid <= 550
	}
	for range 5 {
		m := s.One(row)
		if inMiddle(m) {
			return m
		}
		page := s.One(markdownFindDoc).Box
		mid := m.Box.Y + m.Box.Height/2
		// The document's box may lie below the window, so the wheel acts at the window's middle height.
		s.Wheel(page.X+page.Width/2, s.Height/2, 0, mid-450)
		s.Within(3*time.Second, func() bool {
			m, ok := s.Look(row)
			return ok && inMiddle(m)
		})
	}
	s.T.Fatal("the target paragraph does not reach the middle of the window")
	return vr.Match{}
}

// markdownFindPlaceCaret clicks the target paragraph, 30% of its width in, at its vertical middle, until
// the caret is in the live page. A hidden webview can spend the first click on activation, so three at most.
func markdownFindPlaceCaret(s *vr.Session) {
	s.T.Helper()
	for range 3 {
		m := markdownFindToMiddle(s)
		s.ClickAt(m.Box.X+min(m.Box.Width*0.3, 200), m.Box.Y+m.Box.Height/2, 1)
		if s.Within(6*time.Second, func() bool { return s.CaretIn(markdownFindDoc).Inside }) {
			return
		}
	}
	s.T.Fatal("caret placed in the document: no selection in the editor after three clicks")
}

// markdownFindWaitIn waits until the live page does (or does not) contain text.
func markdownFindWaitIn(s *vr.Session, text string, present bool, limit time.Duration) {
	s.T.Helper()
	s.Eventually(fmt.Sprintf("the live page holds %q: %v", text, present), limit, func() bool {
		m, ok := s.Look(markdownFindDoc)
		return ok && strings.Contains(m.Text, text) == present
	})
}

func markdownFindParagraphs(s *vr.Session) int {
	return s.Count(markdownFindDoc + " p")
}

// TestRegexFindWorksInMarkdownAndTXT is the Rust test regex_find_works_in_markdown_and_txt.
func TestRegexFindWorksInMarkdownAndTXT(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		mdText := markdownFindRowsSource()
		mdPath := s.Write("docs/rows.md", []byte(mdText))
		txtPath := s.Write("docs/note.txt", []byte(markdownFindTxtSrc))

		s.OpenFile(mdPath)
		s.WaitActiveTab("/docs/rows.md", 90*time.Second)
		s.WaitFor(markdownFindDoc, "present", 60*time.Second)
		markdownFindWaitIn(s, "Row 0239 ", true, 60*time.Second)

		// a. Regex on: the pattern matches all 240 rows, and Enter steps to the next match.
		markdownFindOpen(s)
		markdownFindSetRegex(s, true)
		s.SetField(vr.FindInput, markdownFindPattern)
		// A typed prefix can already count 240: Regex off finds the literal text, which is absent, then
		// Regex on settles the count of the whole pattern.
		markdownFindSetRegex(s, false)
		markdownFindWaitStatus(s, "No matches", 30*time.Second)
		markdownFindSetRegex(s, true)
		markdownFindWaitTotal(s, markdownFindRowCount, 30*time.Second)
		s.Click(vr.FindInput)
		s.Key("enter")
		markdownFindWaitStatus(s, "Match 2 of 240", 10*time.Second)

		// b. Regex off: the same characters are a literal search and find nothing.
		markdownFindSetRegex(s, false)
		markdownFindWaitStatus(s, "No matches", 30*time.Second)

		// c. Regex on again: the matches return for the same query.
		markdownFindSetRegex(s, true)
		markdownFindWaitTotal(s, markdownFindRowCount, 30*time.Second)
		markdownFindClose(s)

		// d. Plain text: the same regex toggle finds the TXT matches in the CodeMirror source.
		markdownFindOpenFromSidebar(s, "note.txt")
		s.WaitFor(markdownFindCM, "present", 60*time.Second)
		markdownFindOpen(s)
		markdownFindSetRegex(s, true)
		s.SetField(vr.FindInput, markdownFindTxtPat)
		// A typed prefix can already count 3: Regex off finds the literal text, which is absent, then
		// Regex on settles the count of the whole pattern.
		markdownFindSetRegex(s, false)
		markdownFindWaitStatus(s, "No matches", 30*time.Second)
		markdownFindSetRegex(s, true)
		markdownFindWaitTotal(s, 3, 30*time.Second)
		markdownFindSetRegex(s, false)
		markdownFindWaitStatus(s, "No matches", 30*time.Second)
		markdownFindClose(s)

		// e. Finding writes nothing: no dirty tab, and both files are what was written.
		if s.Exists(vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`) {
			s.T.Fatal("finding leaves the tab clean: dirty indicator shown")
		}
		s.Unchanged(mdPath, []byte(mdText))
		s.Unchanged(txtPath, []byte(markdownFindTxtSrc))
	})
}

// TestMarkdownNewlinePasteAndUndoInALargeDocument is the Rust test of the same name. It
// replaces the real clipboard, so takeClipboard decides whether it runs.
//
// The Rust journey selects the Find text with Cmd+A. A hidden window can refuse Cmd+A, so this port
// selects it with a triple-click, as the shared steps say. Its selection is kept as a screenshot.
func TestMarkdownNewlinePasteAndUndoInALargeDocument(t *testing.T) {
	takeClipboard(t)
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		mdText := markdownFindRowsSource()
		mdPath := s.Write("docs/large.md", []byte(mdText))

		s.OpenFile(mdPath)
		s.WaitActiveTab("/docs/large.md", 90*time.Second)
		s.WaitFor(markdownFindDoc, "present", 60*time.Second)
		markdownFindWaitIn(s, markdownFindTarget, true, 60*time.Second)

		// a. Cmd+F moves focus into the Find field; closing it hands focus back to the document.
		markdownFindOpen(s)
		markdownFindClose(s)

		// b. Enter splits the target paragraph; the new paragraph appears within the budget.
		s.StartEditing()
		markdownFindPlaceCaret(s)
		before := markdownFindParagraphs(s)
		s.Key("enter")
		started := time.Now()
		s.Eventually(fmt.Sprintf("Enter adds one paragraph within %d ms", markdownFindEnterMs),
			markdownFindEnterMs*time.Millisecond, func() bool {
				return markdownFindParagraphs(s) == before+1
			})
		took := time.Since(started)
		s.T.Logf("Enter to new paragraph: %d ms (budget %d ms)", took.Milliseconds(), markdownFindEnterMs)
		s.Require(took <= markdownFindEnterMs*time.Millisecond,
			"Enter took %d ms from its return to the new paragraph, over the %d ms budget", took.Milliseconds(), markdownFindEnterMs)
		s.Type(markdownFindNewline)
		markdownFindWaitIn(s, markdownFindNewline, true, 10*time.Second)
		s.Eventually("the edit marks the tab dirty", 10*time.Second, func() bool {
			return s.Exists(vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`)
		})

		// c. Type a marker into the Find field, select it, copy it, close Find, paste it at the caret.
		markdownFindOpen(s)
		s.Type(markdownFindPaste)
		s.Eventually("the Find field holds the typed text", 5*time.Second, func() bool {
			m, _ := s.Look(vr.FindInput)
			return m.Value() == markdownFindPaste
		})
		s.ClickTimes(vr.FindInput, 3)
		s.Screenshot("find-selected")
		s.ClipboardKey(vr.Mod() + "+c")
		markdownFindClose(s)

		markdownFindPlaceCaret(s)
		beforePaste := markdownFindParagraphs(s)
		s.Key(vr.Mod() + "+v")
		markdownFindWaitIn(s, markdownFindPaste, true, 5*time.Second)

		// d. One Undo removes the paste and nothing else: the typed text and the split stay.
		s.Key(vr.Mod() + "+z")
		markdownFindWaitIn(s, markdownFindPaste, false, 5*time.Second)
		markdownFindWaitIn(s, markdownFindNewline, true, 5*time.Second)
		s.Require(markdownFindParagraphs(s) == beforePaste,
			"one Undo keeps the Enter split: paragraphs before paste %d, after undo %d", beforePaste, markdownFindParagraphs(s))

		// e. Nothing was saved: the file on disk is still what the journey wrote.
		s.Unchanged(mdPath, []byte(mdText))
	})
}

// markdownFindReport is what the outline button overlaps, as the page's boxes show it.
type markdownFindReport struct {
	overlaps []string
	inView   bool
	checked  int
}

// markdownFindOthers names the buttons and source lines the outline button is compared with. The Rust
// journey skips the outline button itself and its DOM ancestors and descendants; the selector skips the
// outline button by its label, which the journey checks is unique, and a covering button is compared.
const markdownFindOthers = `button:not([aria-label="Jump to heading"]):not(.cm-scroller *):not(aside *), .cm-line:not(.cm-scroller *)`

// markdownFindScrolled names those inside the editor's scroller, which count as far as it shows them.
const markdownFindScrolled = `.cm-scroller button:not([aria-label="Jump to heading"]), .cm-scroller .cm-line`

// markdownFindOverlaps reads the outline button and every other button and source line, and says which
// of them overlap it. ok is false while the outline button is missing or has no size.
// Source lines are clipped to the editor's scroller, as in the Rust journey.
func markdownFindOverlaps(s *vr.Session) (markdownFindReport, bool) {
	outline, ok := s.Look(markdownFindOutline)
	if !ok || outline.Box.Width <= 0 || outline.Box.Height <= 0 {
		return markdownFindReport{}, false
	}
	o := outline.Box
	scroller, hasScroller := s.Look(".cm-scroller")
	r := markdownFindReport{inView: o.X >= 0 && o.X+o.Width <= s.Width}
	// The door lists 200 elements at most, so a longer list would be cut short: Count reads the full length.
	outsideCount, scrolledCount := s.Count(markdownFindOthers), s.Count(markdownFindScrolled)
	s.Require(outsideCount <= 200 && scrolledCount <= 200,
		"the outline check would read a cut list: %d and %d elements, 200 at most listed", outsideCount, scrolledCount)
	outside := s.All(markdownFindOthers)
	for i, m := range append(outside, s.All(markdownFindScrolled)...) {
		b := m.Box
		if b.Width <= 0 || b.Height <= 0 {
			continue
		}
		if hasScroller && i >= len(outside) {
			b = markdownFindClipBox(b, scroller.Box)
		}
		if b.Width <= 0 || b.Height <= 0 {
			continue
		}
		r.checked++
		if markdownFindOverlapsBox(o, b) {
			label := m.Attrs["aria-label"]
			if label == "" {
				label = "source line: " + vr.Squash(m.Text)
			}
			r.overlaps = append(r.overlaps, label)
		}
	}
	return r, true
}

func markdownFindClipBox(b, clip vr.Box) vr.Box {
	left, top := max(b.X, clip.X), max(b.Y, clip.Y)
	right, bottom := min(b.X+b.Width, clip.X+clip.Width), min(b.Y+b.Height, clip.Y+clip.Height)
	return vr.Box{X: left, Y: top, Width: right - left, Height: bottom - top}
}

func markdownFindOverlapsBox(a, b vr.Box) bool {
	return min(a.X+a.Width, b.X+b.Width)-max(a.X, b.X) > 1 && min(a.Y+a.Height, b.Y+b.Height)-max(a.Y, b.Y) > 1
}

// TestMarkdownOutlineButtonClearOfToolbarAtNarrowWidths is the Rust test of the same name.
func TestMarkdownOutlineButtonClearOfToolbarAtNarrowWidths(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		mdPath := s.Write("docs/outline.md", []byte(markdownFindOutlines))

		s.OpenFile(mdPath)
		s.WaitActiveTab("/docs/outline.md", 90*time.Second)
		s.WaitFor(markdownFindDoc, "present", 60*time.Second)

		// Open the raw source drawer, whose toolbar holds the outline dropdown (headings exist).
		s.ClickUntil("open the raw source drawer", markdownFindSource, 8*time.Second, func() bool {
			return s.Exists(markdownFindOutline)
		})
		s.Eventually("the outline button is shown", 20*time.Second, func() bool {
			_, ok := markdownFindOverlaps(s)
			return ok
		})
		s.Require(s.Count(markdownFindOutline) == 1, "one Jump to heading button, found %d", s.Count(markdownFindOutline))

		var tested []int
		for _, width := range []int{1200, 900, 700, 560, 480} {
			if !markdownFindResize(s, width) {
				s.T.Logf("window would not go below %v px; %d px not reached", s.Width, width)
				break
			}
			tested = append(tested, width)
			var r markdownFindReport
			s.Eventually(fmt.Sprintf("the outline box is read at %d px", width), 10*time.Second, func() bool {
				var ok bool
				r, ok = markdownFindOverlaps(s)
				return ok
			})
			s.Require(len(r.overlaps) == 0 && r.inView,
				"outline button clear of the toolbar at %d px: overlaps %v, in view %v, checked %d",
				width, r.overlaps, r.inView, r.checked)
			s.T.Logf("%d px: checked %d, overlaps %v, in view %v", width, r.checked, r.overlaps, r.inView)
		}
		narrowest := 0
		if len(tested) > 0 {
			narrowest = tested[len(tested)-1]
		}
		s.Require(narrowest != 0 && narrowest <= 700, "a width of 700 px or less was reached: narrowest tested %d", narrowest)
	})
}

// markdownFindResize sets the window to width and waits up to 10 s for the page to measure it. It
// reports false when the window would not go that narrow; s.Width then holds the width it reached.
func markdownFindResize(s *vr.Session, width int) bool {
	s.T.Helper()
	return s.Within(10*time.Second, func() bool {
		s.SetViewport(width, 900)
		return s.Width <= float64(width)+2
	})
}

// TestCmdWActivatesTheMostRecentTab is the Rust test cmd_w_activates_the_most_recent_tab.
func TestCmdWActivatesTheMostRecentTab(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		var aPath string
		for _, name := range []string{"a.md", "b.md", "c.md"} {
			path := s.Write("docs/"+name, []byte(fmt.Sprintf("# Tab %s\n\nbody of %s\n", strings.TrimSuffix(name, ".md"), name)))
			if name == "a.md" {
				aPath = path
			}
		}

		s.OpenFile(aPath)
		s.WaitActiveTab("/docs/a.md", 90*time.Second)
		s.WaitFor(markdownFindDoc, "present", 60*time.Second)

		// Strip order is a, b, c. Activation order ends c, a, b, so the most recently used tab
		// besides b is a, while the tab beside b in the strip is c.
		markdownFindOpenFromSidebar(s, "b.md")
		s.WaitFor(markdownFindDoc, "present", 60*time.Second)
		markdownFindOpenFromSidebar(s, "c.md")
		s.WaitFor(markdownFindDoc, "present", 60*time.Second)
		markdownFindActivateTab(s, "b.md")
		markdownFindActivateTab(s, "c.md")
		markdownFindActivateTab(s, "a.md")
		markdownFindActivateTab(s, "b.md")

		s.Key(vr.Mod() + "+w")
		s.Eventually("Cmd+W closes b.md and activates a.md (the most recent tab)", 10*time.Second, func() bool {
			for _, tab := range s.All(markdownFindTabsSel) {
				if strings.HasSuffix(strings.ReplaceAll(tab.Attrs["data-vr-tab-path"], `\`, "/"), "/docs/b.md") {
					return false
				}
			}
			return markdownFindActive(s, "/docs/a.md")
		})
	})
}
