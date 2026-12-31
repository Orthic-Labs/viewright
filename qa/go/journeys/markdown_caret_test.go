package journeys

import (
	"fmt"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	markdownCaretDoc   = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	markdownCaretTabs  = `[role="tablist"] [data-vr-tab-path]`
	markdownCaretRows  = `aside [role="treeitem"][data-vr-tree-path]`
	markdownCaretDirty = vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`
	markdownCaretRow   = "Row 0120 "
)

func markdownCaretLongSource() string {
	var b strings.Builder
	b.WriteString("# Caret journey A\n\n")
	for i := 0; i < 240; i++ {
		fmt.Fprintf(&b, "Row %04d holds a sentence long enough to give the caret an offset worth restoring.\n\n", i)
	}
	return b.String()
}

const markdownCaretBSource = "# Caret journey B\n\nSecond tab body.\n"

// markdownCaretFind is the first element of selector whose attribute ends with suffix, written with "/".
func markdownCaretFind(s *vr.Session, selector, attr, suffix string) (vr.Locator, bool) {
	base := suffix[strings.LastIndex(suffix, "/")+1:]
	narrowed := fmt.Sprintf(`%s[%s$="%s"]`, selector, attr, base)
	for i, m := range s.All(narrowed) {
		if strings.HasSuffix(strings.ReplaceAll(m.Attrs[attr], `\`, "/"), suffix) {
			return vr.Locator{Selector: narrowed, Nth: i}, true
		}
	}
	return vr.Locator{}, false
}

// markdownCaretActivate selects docs/name by its tab when the strip has it, otherwise by its sidebar row.
func markdownCaretActivate(s *vr.Session, name string) {
	s.T.Helper()
	suffix := "/docs/" + name
	var target vr.Locator
	s.Eventually("a tab or sidebar row for "+name, 20*time.Second, func() bool {
		var ok bool
		if target, ok = markdownCaretFind(s, markdownCaretTabs, "data-vr-tab-path", suffix); ok {
			return true
		}
		target, ok = markdownCaretFind(s, markdownCaretRows, "data-vr-tree-path", suffix)
		return ok
	})
	s.ClickUntil("activate "+name, target, 8*time.Second, func() bool {
		return strings.HasSuffix(strings.ReplaceAll(s.Attr(vr.ActiveTab, "data-vr-tab-path"), `\`, "/"), suffix)
	})
}

// markdownCaretParagraph is the "Row 0120" paragraph of the live page.
func markdownCaretParagraph(s *vr.Session) vr.Locator {
	s.T.Helper()
	var at vr.Locator
	s.Eventually("the "+markdownCaretRow+"paragraph is in the live page", 20*time.Second, func() bool {
		for i, m := range s.All(markdownCaretDoc + " p") {
			if strings.Contains(m.Text, markdownCaretRow) {
				at = vr.Locator{Selector: markdownCaretDoc + " p", Nth: i}
				return true
			}
		}
		return false
	})
	return at
}

// markdownCaretToMiddle wheels over the live page until the paragraph's middle sits near the middle of
// the window, and returns the paragraph then. The Rust journey scrolled by script; a wheel does the same.
func markdownCaretToMiddle(s *vr.Session) vr.Match {
	s.T.Helper()
	row := markdownCaretParagraph(s)
	inMiddle := func(m vr.Match) bool {
		mid := m.Box.Y + m.Box.Height/2
		return m.Visible && m.Box.Height > 0 && mid >= 350 && mid <= 550
	}
	for range 5 {
		m := s.One(row)
		if inMiddle(m) {
			return m
		}
		page := s.One(markdownCaretDoc).Box
		mid := m.Box.Y + m.Box.Height/2
		// The document's box may lie below the window, so the wheel acts at the window's middle height.
		s.Wheel(page.X+page.Width/2, s.Height/2, 0, mid-450)
		s.Within(3*time.Second, func() bool {
			m, ok := s.Look(row)
			return ok && inMiddle(m)
		})
	}
	s.T.Fatalf("the %s paragraph does not reach the middle of the window", markdownCaretRow)
	return vr.Match{}
}

// markdownCaretOffset is the caret as a count of characters from the start of the live page.
func markdownCaretOffset(s *vr.Session) (int, bool) {
	c := s.CaretIn(markdownCaretDoc)
	if !c.Inside || c.Offset == nil {
		return 0, false
	}
	return *c.Offset, true
}

// markdownCaretScroll is the scroll position of the nearest scrolling box around the live page.
func markdownCaretScroll(s *vr.Session) (float64, bool) {
	m, ok := s.Look(markdownCaretDoc)
	if !ok || m.Scroll == nil {
		return 0, false
	}
	return m.Scroll.Top, true
}

// TestMarkdownCaretAndScrollRestoredAfterRelaunch is the Rust test of the same name.
func TestMarkdownCaretAndScrollRestoredAfterRelaunch(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		aSource := markdownCaretLongSource()
		aPath := s.Write("docs/a.md", []byte(aSource))
		bPath := s.Write("docs/b.md", []byte(markdownCaretBSource))

		s.OpenFile(aPath)
		s.WaitActiveTab("/docs/a.md", 90*time.Second)
		s.WaitFor(markdownCaretDoc, "present", 60*time.Second)

		// Two tabs: open b.md from its sidebar row, then come back to a.md.
		markdownCaretActivate(s, "b.md")
		s.WaitFor(markdownCaretDoc, "present", 60*time.Second)
		markdownCaretActivate(s, "a.md")
		s.WaitFor(markdownCaretDoc, "present", 60*time.Second)
		s.Eventually("a.md shows its long content", 30*time.Second, func() bool {
			m, ok := s.Look(markdownCaretDoc)
			return ok && strings.Contains(m.Text, markdownCaretRow)
		})

		// Click mid-document with a real pointer, reading the point again each time: it moves.
		placed := false
		for range 3 {
			m := markdownCaretToMiddle(s)
			s.ClickAt(m.Box.X+min(m.Box.Width*0.3, 200), m.Box.Y+m.Box.Height/2, 1)
			if s.Within(6*time.Second, func() bool { _, ok := markdownCaretOffset(s); return ok }) {
				placed = true
				break
			}
		}
		if !placed {
			s.T.Fatal("caret placed inside the document: no selection in the surface after three clicks")
		}
		before, _ := markdownCaretOffset(s)
		scrollBefore, scrolled := markdownCaretScroll(s)
		s.Require(before > 1000 && scrolled && scrollBefore > 200,
			"the click landed mid-document: caret %d, scrollTop %v", before, scrollBefore)
		s.T.Logf("before relaunch: caret %d, scrollTop %v", before, scrollBefore)
		if s.Exists(markdownCaretDirty) {
			s.T.Fatal("a click does not dirty the tab: dirty indicator shown")
		}

		// Leave A for B so A is an inactive tab at quit; @rightkit/document-workspace 0.4.4 flushes
		// pending view-state writes on tab switch and window close without any fixed wait.
		markdownCaretActivate(s, "b.md")

		// Relaunch on the same data, opening b.md, then go to a.md.
		s.Restart()
		s.OpenFile(bPath)
		s.WaitActiveTab("/docs/b.md", 90*time.Second)
		s.WaitFor(markdownCaretDoc, "present", 60*time.Second)
		markdownCaretActivate(s, "a.md")
		s.WaitFor(markdownCaretDoc, "present", 60*time.Second)
		// Restoring never takes the keyboard. Reading and back to editing puts the focus on the caret.
		s.WaitFor(`[data-vr-edit-toggle="done"]`, "visible", 20*time.Second)
		s.Key(vr.Mod() + "+e")
		s.WaitFor(`[data-vr-edit-toggle="edit"]`, "visible", 10*time.Second)
		s.Key(vr.Mod() + "+e")
		s.WaitFor(`[data-vr-edit-toggle="done"]`, "visible", 10*time.Second)

		// The caret comes back at the same offset, within one character ...
		var now int
		var have bool
		if !s.Within(30*time.Second, func() bool {
			now, have = markdownCaretOffset(s)
			return have && vr.Near(float64(now), float64(before), 1)
		}) {
			s.T.Fatalf("caret offset restored: want %d, have %d (inside %v)", before, now, have)
		}
		// ... and so does the scroll position, within a few points of layout tolerance.
		var scrollNow float64
		var scrollHave bool
		if !s.Within(30*time.Second, func() bool {
			scrollNow, scrollHave = markdownCaretScroll(s)
			return scrollHave && vr.Near(scrollNow, scrollBefore, 4)
		}) {
			s.T.Fatalf("scroll position restored: want %v, have %v (read %v)", scrollBefore, scrollNow, scrollHave)
		}

		// Restoring is not an edit.
		if s.Exists(markdownCaretDirty) {
			s.T.Fatal("restore leaves the tab clean: dirty indicator shown")
		}
		s.Never("a scratch copy changed on disk", 2*time.Second, func() bool {
			return string(s.Read(aPath)) != aSource || string(s.Read(bPath)) != markdownCaretBSource
		})
		s.Unchanged(aPath, []byte(aSource))
		s.Unchanged(bPath, []byte(markdownCaretBSource))
	})
}
