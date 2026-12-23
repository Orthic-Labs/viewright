package journeys

import (
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	sidebarTabsRowScope = `aside [role="treeitem"]`
	sidebarTabsTabScope = `[role="tablist"] [data-vr-tab-path]`
	sidebarTabsPane     = `[data-vr-pane-state="active"]`
	sidebarTabsPaneAll  = `[data-vr-pane-state="active"] *`
	sidebarTabsClose    = `[role="tablist"] [data-vr-tab-path] [data-vr-tab-action]`
)

// sidebarTabsFile is one fixture of the folder, with the only text that file holds.
type sidebarTabsFile struct{ name, token string }

var sidebarTabsFiles = []sidebarTabsFile{
	{"a.md", "alpha-token-one"},
	{"b.md", "bravo-token-two"},
	{"c.md", "charlie-token-three"},
}

func sidebarTabsSource(f sidebarTabsFile) string {
	return fmt.Sprintf("# %s\n\nParagraph holding %s and nothing else.\n", f.name, f.token)
}

// sidebarTabsSlash is a page path with "/" separators.
func sidebarTabsSlash(path string) string { return strings.ReplaceAll(path, `\`, "/") }

// sidebarTabsLocate is the element of scope whose attribute attr, with "/" separators, ends with
// suffix, if it is there within limit. The selector names the file's base name to keep the list short.
func sidebarTabsLocate(s *vr.Session, limit time.Duration, scope, attr, suffix string) (vr.Locator, bool) {
	s.T.Helper()
	base := suffix[strings.LastIndex(suffix, "/")+1:]
	selector := fmt.Sprintf(`%s[%s$="%s"]`, scope, attr, base)
	var found vr.Locator
	ok := s.Within(limit, func() bool {
		for i, m := range s.All(selector) {
			if strings.HasSuffix(sidebarTabsSlash(m.Attrs[attr]), suffix) {
				found = vr.Locator{Selector: selector, Nth: i}
				return true
			}
		}
		return false
	})
	return found, ok
}

// sidebarTabsFind is sidebarTabsLocate within 20 s.
func sidebarTabsFind(s *vr.Session, scope, attr, suffix string) vr.Locator {
	s.T.Helper()
	loc, ok := sidebarTabsLocate(s, 20*time.Second, scope, attr, suffix)
	if !ok {
		s.T.Fatalf("no %s ends %q within 20s", attr, suffix)
	}
	return loc
}

// sidebarTabsNames is the file names of the strip's tabs, in strip order.
func sidebarTabsNames(s *vr.Session) []string {
	var names []string
	for _, m := range s.All(sidebarTabsTabScope) {
		p := sidebarTabsSlash(m.Attrs["data-vr-tab-path"])
		names = append(names, p[strings.LastIndex(p, "/")+1:])
	}
	return names
}

// sidebarTabsWaitOrder waits until the strip's file names are exactly want.
func sidebarTabsWaitOrder(s *vr.Session, what string, want ...string) {
	s.T.Helper()
	var have []string
	if !s.Within(20*time.Second, func() bool {
		have = sidebarTabsNames(s)
		return slices.Equal(have, want)
	}) {
		s.T.Fatalf("%s: want %q, have %q", what, want, have)
	}
}

// sidebarTabsSelect clicks the element of scope whose attr ends with suffix, up to three times, until
// its tab is the selected one. A tab that is selected already is not clicked.
func sidebarTabsSelect(s *vr.Session, what, scope, attr, suffix string) {
	s.T.Helper()
	loc := sidebarTabsFind(s, scope, attr, suffix)
	done := func() bool {
		return strings.HasSuffix(sidebarTabsSlash(s.Attr(vr.ActiveTab, "data-vr-tab-path")), suffix)
	}
	if !done() {
		s.ClickUntil(what, loc, 8*time.Second, done)
	}
}

// sidebarTabsShowsOnly fails unless the selected tab, the active pane and the pane's text are all
// about name, and the text holds none of the other files' tokens. A stale pane may flash, so the
// wrong state must not hold for the 500 ms the Rust test waits.
func sidebarTabsShowsOnly(s *vr.Session, name string) {
	s.T.Helper()
	suffix := "/docs/" + name
	var token string
	var others []string
	for _, f := range sidebarTabsFiles {
		if f.name == name {
			token = f.token
		} else {
			others = append(others, f.token)
		}
	}
	own := func() bool {
		m, ok := s.Look(sidebarTabsPane)
		if !ok || !strings.HasSuffix(sidebarTabsSlash(m.Attrs["data-vr-document-path"]), suffix) || !strings.Contains(m.Text, token) {
			return false
		}
		// The pane's text leaves out hidden text. Each element under the pane is read too: a hidden element
		// reads its whole text, so no other file's words can hide in the pane.
		s.Require(s.Count(sidebarTabsPaneAll) <= 200, "the pane has more elements than the door lists")
		texts := []string{m.Text}
		for _, d := range s.All(sidebarTabsPaneAll) {
			texts = append(texts, d.Text)
		}
		for _, other := range others {
			for _, text := range texts {
				if strings.Contains(text, other) {
					return false
				}
			}
		}
		return true
	}
	s.Eventually(name+" tab selected", 30*time.Second, func() bool {
		return strings.HasSuffix(sidebarTabsSlash(s.Attr(vr.ActiveTab, "data-vr-tab-path")), suffix)
	})
	s.Eventually(name+" pane shows only its own text", 60*time.Second, own)
	s.Never(name+" pane still shows another document's text", 500*time.Millisecond, func() bool { return !own() })
}

// sidebarTabsStart writes the three files, opens docs/a.md and waits until it is selected.
func sidebarTabsStart(s *vr.Session) {
	s.T.Helper()
	for _, f := range sidebarTabsFiles {
		s.Write("docs/"+f.name, []byte(sidebarTabsSource(f)))
	}
	s.OpenFile(filepath.Join(s.Dir, "docs", "a.md"))
	s.WaitActiveTab("/docs/a.md", 90*time.Second)
	shellExpandSidebar(s)
}

// sidebarTabsOpenAll opens b.md and c.md from the sidebar and waits for the three tabs.
func sidebarTabsOpenAll(s *vr.Session) {
	s.T.Helper()
	sidebarTabsSelect(s, "sidebar row b.md", sidebarTabsRowScope, "data-vr-tree-path", "/docs/b.md")
	sidebarTabsSelect(s, "sidebar row c.md", sidebarTabsRowScope, "data-vr-tree-path", "/docs/c.md")
	sidebarTabsWaitOrder(s, "three tabs, one per file", "a.md", "b.md", "c.md")
}

// sidebarTabsBox is the tab for name, once it is shown inside the window.
func sidebarTabsBox(s *vr.Session, name string) vr.Box {
	s.T.Helper()
	loc := sidebarTabsFind(s, sidebarTabsTabScope, "data-vr-tab-path", "/docs/"+name)
	var box vr.Box
	s.Eventually("tab "+name+" is inside the window", 20*time.Second, func() bool {
		m, ok := s.Look(loc)
		box = m.Box
		return ok && m.Visible && box.Width > 0 && box.Height > 0 && box.X >= 0 && box.X+box.Width <= s.Width
	})
	return box
}

// sidebarTabsDrag drags the tab from by its left edge onto the tab onto, to xFraction of its width.
func sidebarTabsDrag(s *vr.Session, from, onto string, xFraction float64) {
	s.T.Helper()
	src := sidebarTabsBox(s, from)
	dst := sidebarTabsBox(s, onto)
	x1 := src.X + min(src.Width/3, 30)
	y1 := src.Y + src.Height/2
	x2 := dst.X + dst.Width*xFraction
	y2 := dst.Y + dst.Height/2
	s.Drag(x1, y1, x2, y2, 12)
}

// sidebarTabsHasTab says whether a tab's path ends with suffix now.
func sidebarTabsHasTab(s *vr.Session, suffix string) bool {
	for _, m := range s.All(`[data-vr-tab-path]`) {
		if strings.HasSuffix(sidebarTabsSlash(m.Attrs["data-vr-tab-path"]), suffix) {
			return true
		}
	}
	return false
}

// TestSidebarListsFilesAndEachOpenAddsOneTab is the sidebar tree listing the three files: each open
// from the sidebar adds exactly one tab in order, and opening an open file again adds none.
func TestSidebarListsFilesAndEachOpenAddsOneTab(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		sidebarTabsStart(s)
		for _, f := range sidebarTabsFiles {
			s.Eventually("sidebar lists "+f.name, 60*time.Second, func() bool {
				_, ok := sidebarTabsLocate(s, 0, sidebarTabsRowScope, "data-vr-tree-path", "/docs/"+f.name)
				return ok
			})
		}
		if opened := sidebarTabsNames(s); !slices.Equal(opened, []string{"a.md"}) {
			t.Fatalf("only the launched file is a tab: have %q", opened)
		}

		sidebarTabsSelect(s, "sidebar row b.md", sidebarTabsRowScope, "data-vr-tree-path", "/docs/b.md")
		sidebarTabsWaitOrder(s, "b.md adds one tab", "a.md", "b.md")
		sidebarTabsSelect(s, "sidebar row c.md", sidebarTabsRowScope, "data-vr-tree-path", "/docs/c.md")
		sidebarTabsWaitOrder(s, "c.md adds one tab", "a.md", "b.md", "c.md")
		sidebarTabsShowsOnly(s, "c.md")

		sidebarTabsSelect(s, "sidebar row a.md", sidebarTabsRowScope, "data-vr-tree-path", "/docs/a.md")
		sidebarTabsWaitOrder(s, "re-opening a.md adds no tab", "a.md", "b.md", "c.md")
		sidebarTabsShowsOnly(s, "a.md")
	})
}

// TestSwitchingTabsShowsTheRightDocumentWithoutStaleContent is every tab switch: the selected tab,
// the active pane and the pane's text are all about the same file, and the arrow key moves on.
//
// The Rust test focuses the selected tab by script before the arrow key; here a click on the
// selected tab does that, as a person would.
func TestSwitchingTabsShowsTheRightDocumentWithoutStaleContent(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		sidebarTabsStart(s)
		sidebarTabsOpenAll(s)
		sidebarTabsShowsOnly(s, "c.md")
		for _, name := range []string{"a.md", "c.md", "b.md", "a.md", "b.md"} {
			sidebarTabsSelect(s, "tab "+name, sidebarTabsTabScope, "data-vr-tab-path", "/docs/"+name)
			sidebarTabsShowsOnly(s, name)
		}
		s.Click(vr.ActiveTab)
		s.Key("right")
		sidebarTabsShowsOnly(s, "c.md")
	})
}

// TestDraggingATabReordersTheStrip is a real pointer drag: a tab moves after and before others, and
// the selected document stays consistent with its tab.
func TestDraggingATabReordersTheStrip(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		sidebarTabsStart(s)
		sidebarTabsOpenAll(s)

		sidebarTabsDrag(s, "a.md", "c.md", 0.8)
		sidebarTabsWaitOrder(s, "a.md dragged after c.md", "b.md", "c.md", "a.md")
		sidebarTabsDrag(s, "a.md", "b.md", 0.2)
		sidebarTabsWaitOrder(s, "a.md dragged before b.md", "a.md", "b.md", "c.md")
		sidebarTabsDrag(s, "b.md", "c.md", 0.8)
		sidebarTabsWaitOrder(s, "b.md dragged after c.md", "a.md", "c.md", "b.md")

		sidebarTabsShowsOnly(s, sidebarTabsSelectedName(s))
		sidebarTabsSelect(s, "tab c.md", sidebarTabsTabScope, "data-vr-tab-path", "/docs/c.md")
		sidebarTabsShowsOnly(s, "c.md")
		sidebarTabsWaitOrder(s, "order kept after selecting", "a.md", "c.md", "b.md")
	})
}

// sidebarTabsSelectedName is the file name of the selected tab, "" when there is none.
func sidebarTabsSelectedName(s *vr.Session) string {
	p := sidebarTabsSlash(s.Attr(vr.ActiveTab, "data-vr-tab-path"))
	return p[strings.LastIndex(p, "/")+1:]
}

// TestClosingTabsRemovesThemAndShowsTheNeighbour is the close button and Ctrl/Cmd+W: the closed tab
// goes, the tab that takes over shows its own text, and no file is edited.
func TestClosingTabsRemovesThemAndShowsTheNeighbour(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		sidebarTabsStart(s)
		sidebarTabsOpenAll(s)
		sidebarTabsShowsOnly(s, "c.md")

		box := sidebarTabsBox(s, "c.md")
		s.MoveTo(box.X+box.Width/2, box.Y+box.Height/2)
		// The close button inside c.md's tab: the one whose centre lies within that tab.
		var closeBtn vr.Locator
		s.Eventually("the close button of c.md", 20*time.Second, func() bool {
			for i, m := range s.All(sidebarTabsClose) {
				cx, cy := m.Box.X+m.Box.Width/2, m.Box.Y+m.Box.Height/2
				if m.Box.Width > 0 && m.Box.Height > 0 &&
					cx >= box.X && cx <= box.X+box.Width && cy >= box.Y && cy <= box.Y+box.Height {
					closeBtn = vr.Locator{Selector: sidebarTabsClose, Nth: i}
					return true
				}
			}
			return false
		})
		gone := func() bool { return !sidebarTabsHasTab(s, "c.md") }
		s.ClickUntil("the close button of c.md", closeBtn, 8*time.Second, gone)
		sidebarTabsWaitOrder(s, "c.md closed by its button", "a.md", "b.md")

		now := sidebarTabsSelectedName(s)
		s.Require(now == "a.md" || now == "b.md", "a remaining tab is selected: %q", now)
		sidebarTabsShowsOnly(s, now)

		sidebarTabsSelect(s, "tab a.md", sidebarTabsTabScope, "data-vr-tab-path", "/docs/a.md")
		sidebarTabsShowsOnly(s, "a.md")
		s.Key(vr.Mod() + "+w")
		sidebarTabsWaitOrder(s, "a.md closed by the shortcut", "b.md")
		sidebarTabsShowsOnly(s, "b.md")

		for _, f := range sidebarTabsFiles {
			s.Unchanged(filepath.Join(s.Dir, "docs", f.name), []byte(sidebarTabsSource(f)))
		}
	})
}
