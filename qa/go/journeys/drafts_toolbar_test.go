package journeys

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	draftsToolbarDirty      = `[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]`
	draftsToolbarEditor     = `[data-vr-pane-state="active"] .cm-content`
	draftsToolbarLines      = `[data-vr-pane-state="active"] .cm-content .cm-line`
	draftsToolbarSource     = `button[aria-label="Show raw Markdown source"]`
	draftsToolbarPrompt     = `[role="alertdialog"][aria-label="Save changes?"]`
	draftsToolbarPopover    = `[role="menu"], #vr-aa-popover`
	draftsToolbarTriggers   = `[data-vr-doc-bar] button[aria-haspopup]:not(:disabled)`
	draftsToolbarDoc        = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	draftsToolbarMDOriginal = "# Title\n\nfirst paragraph\n"
	draftsToolbarMDMarker   = "VRQA-draft-4b1e07"
	draftsToolbarTXTOrig    = "plain note text\n"
	draftsToolbarTXTMarker  = "VRQA-restore-9d2c55"
)

// draftsToolbarSlash is a page path with "/" separators.
func draftsToolbarSlash(path string) string { return strings.ReplaceAll(path, `\`, "/") }

// draftsToolbarText is the source editor's lines, one per line, as the page shows them.
func draftsToolbarText(s *vr.Session) string {
	var lines []string
	for _, m := range s.All(draftsToolbarLines) {
		lines = append(lines, m.Text)
	}
	return strings.Join(lines, "\n")
}

// draftsToolbarStart writes docs/name with source, opens it and returns its path.
func draftsToolbarStart(s *vr.Session, name, source string) string {
	s.T.Helper()
	path := s.Write("docs/"+name, []byte(source))
	s.OpenFile(path)
	return path
}

// draftsToolbarShowSource switches the Markdown tab to the raw source editor.
func draftsToolbarShowSource(s *vr.Session) {
	s.T.Helper()
	s.ClickUntil("Show raw Markdown source", draftsToolbarSource, 8*time.Second, func() bool {
		return s.Attr(draftsToolbarSource, "aria-pressed") == "true"
	})
}

// draftsToolbarTypeAtEnd puts the caret at the end of the source editor with a click right of its
// last line, then types marker and waits until the editor shows it.
func draftsToolbarTypeAtEnd(s *vr.Session, marker string) {
	s.T.Helper()
	s.StartEditing()
	s.Eventually("source editor mounted", 30*time.Second, func() bool { return s.Exists(draftsToolbarEditor) })
	atEnd := func() bool {
		c := s.CaretIn(draftsToolbarEditor)
		return c.Inside && c.Focused
	}
	for range 3 {
		var last vr.Match
		s.Eventually("the editor has a line", 15*time.Second, func() bool {
			lines := s.All(draftsToolbarLines)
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
	s.Eventually("editor shows the marker", 15*time.Second, func() bool {
		return strings.Contains(draftsToolbarText(s), marker)
	})
}

// draftsToolbarDisk is the file's text on disk with CRLF read as LF.
func draftsToolbarDisk(s *vr.Session, path string) string {
	s.T.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		s.T.Fatalf("read %s: %v", path, err)
	}
	return strings.ReplaceAll(string(b), "\r\n", "\n")
}

// draftsToolbarAssertDisk fails unless the file on disk is exactly expected.
func draftsToolbarAssertDisk(s *vr.Session, what, path, expected string) {
	s.T.Helper()
	if text := draftsToolbarDisk(s, path); text != expected {
		s.T.Fatalf("%s: expected %q, found %q", what, expected, text)
	}
}

// draftsToolbarRequestClose presses Ctrl/Cmd+W until the close prompt shows, at most three times.
func draftsToolbarRequestClose(s *vr.Session) {
	s.T.Helper()
	for range 3 {
		s.Key(vr.Mod() + "+w")
		if s.Within(6*time.Second, func() bool { return s.Exists(draftsToolbarPrompt) }) {
			return
		}
	}
	s.T.Fatal("dirty tab asks before closing: no prompt after three shortcuts")
}

// draftsToolbarClickButton clicks the first enabled button inside scope whose text is text.
func draftsToolbarClickButton(s *vr.Session, scope, text string) {
	s.T.Helper()
	sel := scope + " button"
	index := -1
	s.Eventually(fmt.Sprintf("a button reads %q in %s", text, scope), 20*time.Second, func() bool {
		for i, m := range s.All(sel) {
			if vr.Squash(m.Text) == text && !m.State.Disabled {
				index = i
				return true
			}
		}
		return false
	})
	s.Click(vr.Locator{Selector: sel, Nth: index})
}

// draftsToolbarTabOpen says whether a tab's path ends with suffix now.
func draftsToolbarTabOpen(s *vr.Session, suffix string) bool {
	for _, m := range s.All(`[data-vr-tab-path]`) {
		if strings.HasSuffix(draftsToolbarSlash(m.Attrs["data-vr-tab-path"]), suffix) {
			return true
		}
	}
	return false
}

// draftsToolbarInside says whether a box lies inside the window the page measures (s.Width, s.Height),
// with 1 point to spare.
func draftsToolbarInside(s *vr.Session, b vr.Box) bool {
	return b.Width > 0 && b.Height > 0 && b.X >= 0 && b.Y >= 0 &&
		b.X+b.Width <= s.Width+1 && b.Y+b.Height <= s.Height+1
}

// TestDirtyMarkdownTabAsksBeforeClosing: an edit marks the tab dirty without touching the file;
// closing asks "Save changes?"; Cancel keeps the tab and its edit; "Don't save" closes the tab and the
// file is still the original.
func TestDirtyMarkdownTabAsksBeforeClosing(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := draftsToolbarStart(s, "draft.md", draftsToolbarMDOriginal)
		draftsToolbarShowSource(s)
		s.Eventually("source editor shows the file", 30*time.Second, func() bool {
			return strings.Contains(draftsToolbarText(s), "first paragraph")
		})
		s.Require(!s.Exists(draftsToolbarDirty), "tab starts clean: dirty indicator on a fresh open")

		draftsToolbarTypeAtEnd(s, draftsToolbarMDMarker)
		s.WaitFor(draftsToolbarDirty, "present", 30*time.Second)
		s.Never("the edit is written to disk within 2 s", 2*time.Second, func() bool {
			return draftsToolbarDisk(s, path) != draftsToolbarMDOriginal
		})
		draftsToolbarAssertDisk(s, "the edit is not written to disk", path, draftsToolbarMDOriginal)

		// Cancel: the prompt goes, the tab, its dirty state and its edit stay.
		draftsToolbarRequestClose(s)
		draftsToolbarClickButton(s, draftsToolbarPrompt, "Cancel")
		s.WaitFor(draftsToolbarPrompt, "absent", 20*time.Second)
		s.WaitActiveTab("/docs/draft.md", 10*time.Second)
		s.Eventually("Cancel keeps the dirty edit", 10*time.Second, func() bool {
			return s.Exists(draftsToolbarDirty) && strings.Contains(draftsToolbarText(s), draftsToolbarMDMarker)
		})
		draftsToolbarAssertDisk(s, "Cancel leaves the file alone", path, draftsToolbarMDOriginal)

		// Don't save: the tab closes and the file is still the original.
		draftsToolbarRequestClose(s)
		draftsToolbarClickButton(s, draftsToolbarPrompt, "Don't save")
		s.Eventually("Don't save closes the tab", 30*time.Second, func() bool {
			return !draftsToolbarTabOpen(s, "/docs/draft.md")
		})
		s.WaitFor(draftsToolbarPrompt, "absent", 20*time.Second)
		draftsToolbarAssertDisk(s, "Don't save leaves the file alone", path, draftsToolbarMDOriginal)
	})
}

// TestClosePromptSaveWritesTheFile is the close prompt's Save: the edit reaches the file, the tab
// closes, and only the marker was added.
func TestClosePromptSaveWritesTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := draftsToolbarStart(s, "draft.md", draftsToolbarMDOriginal)
		draftsToolbarShowSource(s)
		s.Eventually("source editor shows the file", 30*time.Second, func() bool {
			return strings.Contains(draftsToolbarText(s), "first paragraph")
		})
		draftsToolbarTypeAtEnd(s, draftsToolbarMDMarker)
		s.WaitFor(draftsToolbarDirty, "present", 30*time.Second)

		draftsToolbarRequestClose(s)
		draftsToolbarClickButton(s, draftsToolbarPrompt, "Save")
		s.Eventually("Save closes the tab", 30*time.Second, func() bool {
			return !draftsToolbarTabOpen(s, "/docs/draft.md")
		})

		saved := s.WaitFile("Save writes the marker to disk", path, 60*time.Second, func(b []byte) bool {
			return strings.Contains(string(b), draftsToolbarMDMarker)
		})
		rest := strings.Replace(strings.ReplaceAll(string(saved), "\r\n", "\n"), draftsToolbarMDMarker, "", 1)
		s.Require(rest == draftsToolbarMDOriginal, "only the marker was added: expected %q without the marker, got %q", draftsToolbarMDOriginal, rest)
	})
}

// TestUnsavedTextEditIsRestoredAfterRelaunch: an unsaved edit to a text file is shown again, still
// dirty, after the app is stopped and started again, while the file on disk stays the original.
//
// The Rust test's 3 s flush is kept as a 3 s Never on the edit.
func TestUnsavedTextEditIsRestoredAfterRelaunch(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := draftsToolbarStart(s, "note.txt", draftsToolbarTXTOrig)
		s.Eventually("note.txt text displayed", 30*time.Second, func() bool {
			return strings.Contains(draftsToolbarText(s), "plain note text")
		})
		s.Require(draftsToolbarStored(s, draftsToolbarTXTMarker) == 0, "a draft holds the edit before it is typed")
		draftsToolbarTypeAtEnd(s, draftsToolbarTXTMarker)
		s.WaitFor(draftsToolbarDirty, "present", 30*time.Second)
		// The draft is written after a short debounce; the Never below lets it reach the disk.
		s.Eventually("draft stored for note.txt", 30*time.Second, func() bool {
			return draftsToolbarStored(s, draftsToolbarTXTMarker) > 0
		})
		// Wait past Chromium WebView2's ~5 s localStorage LevelDB flush interval before s.Restart()
		// stops the app so the persisted draft has reached disk even on slower CI runners.
		s.Never("the unsaved edit is lost or saved before the app stops", 7*time.Second, func() bool {
			return !s.Exists(draftsToolbarDirty) || !strings.Contains(draftsToolbarText(s), draftsToolbarTXTMarker)
		})
		draftsToolbarAssertDisk(s, "the edit is not written to disk", path, draftsToolbarTXTOrig)

		s.Restart()
		s.OpenFile(path)
		s.Eventually("the unsaved edit is shown again", 60*time.Second, func() bool {
			return strings.Contains(draftsToolbarText(s), draftsToolbarTXTMarker)
		})
		s.WaitFor(draftsToolbarDirty, "present", 30*time.Second)
		draftsToolbarAssertDisk(s, "relaunch leaves the file alone", path, draftsToolbarTXTOrig)
	})
}

// draftsToolbarStored is how many stored drafts of this journey's docs/note.txt hold text.
func draftsToolbarStored(s *vr.Session, text string) int {
	s.T.Helper()
	args, err := json.Marshal(map[string]string{
		"path": "/" + filepath.Base(s.Dir) + "/docs/note.txt",
		"text": text,
	})
	if err != nil {
		s.T.Fatal(err)
	}
	var reply struct {
		Drafts *int `json:"drafts"`
	}
	if err := json.Unmarshal(s.Command("viewright.drafts", string(args)), &reply); err != nil || reply.Drafts == nil {
		s.T.Fatalf("viewright.drafts: the reply names no count (%v)", err)
	}
	return *reply.Drafts
}

// draftsToolbarTriggerNames is the distinct labels of the document bar's popover triggers.
func draftsToolbarTriggerNames(s *vr.Session) []string {
	var names []string
	for _, m := range s.All(draftsToolbarTriggers) {
		label := m.Attrs["aria-label"]
		if label != "" && !slices.Contains(names, label) {
			names = append(names, label)
		}
	}
	return names
}

// draftsToolbarOpenPopover clicks the trigger named name, at most three times, until a popover shows.
func draftsToolbarOpenPopover(s *vr.Session, name string) {
	s.T.Helper()
	for range 3 {
		if s.Exists(draftsToolbarPopover) {
			return
		}
		var loc vr.Locator
		s.Eventually("the "+name+" trigger is there", 20*time.Second, func() bool {
			for i, m := range s.All(draftsToolbarTriggers) {
				if m.Attrs["aria-label"] == name {
					loc = vr.Locator{Selector: draftsToolbarTriggers, Nth: i}
					return true
				}
			}
			return false
		})
		s.Click(loc)
		if s.Within(6*time.Second, func() bool { return s.Exists(draftsToolbarPopover) }) {
			return
		}
	}
	s.T.Fatalf("%s opens a popover: none after three clicks", name)
}

// TestToolbarPopoversOpenInTheViewportAndCloseWithEscape: every enabled popover trigger of the
// document bar opens a panel fully inside the window, and Escape closes it.
func TestToolbarPopoversOpenInTheViewportAndCloseWithEscape(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		draftsToolbarStart(s, "draft.md", draftsToolbarMDOriginal)
		s.Eventually("markdown live surface mounted", 60*time.Second, func() bool {
			return s.Exists(draftsToolbarDoc)
		})
		var names []string
		s.Eventually("document bar has popover triggers", 30*time.Second, func() bool {
			names = draftsToolbarTriggerNames(s)
			return len(names) > 0
		})
		s.Require(slices.Contains(names, "Text size"), "popover triggers found: %q", names)
		s.T.Logf("popover triggers: %q", names)

		for _, name := range names {
			draftsToolbarOpenPopover(s, name)
			s.Never(name+": popover outside the viewport", 400*time.Millisecond, func() bool {
				m, ok := s.Look(draftsToolbarPopover)
				return ok && !draftsToolbarInside(s, m.Box)
			})
			m, ok := s.Look(draftsToolbarPopover)
			s.Require(ok && draftsToolbarInside(s, m.Box), "%s: popover inside the viewport: %+v", name, m.Box)

			closed := false
			for range 3 {
				_, _ = s.Try("key", map[string]any{"key": "escape"})
				if s.Within(5*time.Second, func() bool { return !s.Exists(draftsToolbarPopover) }) {
					closed = true
					break
				}
			}
			s.Require(closed, "%s: Escape closes the popover: still open", name)
		}
	})
}

// TestMarkdownBarKeepsOneRowWithTheRestInAMenu: the bar under a Markdown page used to break into two rows
// in an ordinary window. Its less used tools are behind "More tools", with their names.
func TestMarkdownBarKeepsOneRowWithTheRestInAMenu(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		const (
			more  = `[data-vr-doc-bar] button[aria-label="More tools"]`
			group = `[data-vr-doc-bar] [role="toolbar"][aria-label="Markdown tools"]`
			table = `[data-vr-content-plane] td`
		)
		draftsToolbarStart(s, "bar.md", "# Bar\n\nText.\n\n| A | B |\n|---|---|\n| one | two |\n")
		oneRow := func(when string) {
			bar := s.One("[data-vr-doc-bar]").Box
			s.Require(bar.Height <= 52, "%s: the bar is one row, got %.0f px high", when, bar.Height)
			done := s.One(`[data-vr-edit-toggle="done"]`).Box
			s.Require(done.X+done.Width <= bar.X+bar.Width, "%s: Done lies inside the bar", when)
		}
		for _, width := range []int{1440, 1200, 1000} {
			s.SetViewport(width, 900)
			s.WaitFor(more, "visible", 20*time.Second)
			oneRow(fmt.Sprintf("%d px wide", width))
		}
		s.Click(table)
		oneRow("caret in a table")
		bar := s.One("[data-vr-doc-bar]").Box
		for _, menu := range []string{"Table", "Row", "Column", "Align"} {
			b := s.One(fmt.Sprintf(`[data-vr-doc-bar] [title=%q]`, menu)).Box
			s.Require(b.X >= bar.X && b.X+b.Width <= s.One(more).Box.X, "the table's %s menu is in view: %+v", menu, b)
		}

		s.SetViewport(1440, 900)
		s.Click(more)
		s.WaitFor(group, "visible", 10*time.Second)
		s.Require(draftsToolbarInside(s, s.One(group).Box), "the menu lies inside the window")
		s.Key("escape")
		s.Eventually("Escape closes the menu", 10*time.Second, func() bool { return !s.One(group).Visible })

		s.Click(more)
		s.WaitFor(group, "visible", 10*time.Second)
		s.Click(group + ` button[aria-label="Outline"]`)
		s.Eventually("a tool opens and the menu closes", 10*time.Second, func() bool {
			return !s.One(group).Visible && s.Attr(group+` button[aria-label="Outline"]`, "aria-pressed") == "true"
		})
	})
}

// TestBarButtonsStayPutWhileToolsComeAndGo: the bar used to slide sideways when the tools loaded, and a click
// meant for Source landed on Quote and changed the document.
func TestBarButtonsStayPutWhileToolsComeAndGo(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		const (
			bold   = `[data-vr-doc-bar] button[aria-label="Bold"], [data-vr-doc-bar] button[title^="Bold"]`
			toggle = `[data-vr-edit-toggle]`
		)
		path := draftsToolbarStart(s, "still.md", draftsToolbarMDOriginal)
		s.WaitFor(bold, "visible", 20*time.Second)
		source, done := s.One(draftsToolbarSource).Box, s.One(toggle).Box
		s.Click(toggle)
		s.WaitFor(bold, "absent", 10*time.Second)
		same := func(a, b vr.Box) bool { return math.Abs(a.X-b.X) <= 1 && math.Abs(a.Y-b.Y) <= 1 }
		s.Require(same(source, s.One(draftsToolbarSource).Box), "Source moved from %+v to %+v", source, s.One(draftsToolbarSource).Box)
		s.Require(same(done, s.One(toggle).Box), "Done and Edit share a place: %+v and %+v", done, s.One(toggle).Box)
		s.Unchanged(path, []byte(draftsToolbarMDOriginal))
	})
}

// TestSourceBarKeepsOneRowAndShowsTheRestOnRequest: the Markdown source's tools broke into three rows.
func TestSourceBarKeepsOneRowAndShowsTheRestOnRequest(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		const more = `[data-vr-doc-bar] button[aria-label="More tools"]`
		height := func() float64 { return s.One("[data-vr-doc-bar]").Box.Height }
		draftsToolbarStart(s, "source.md", draftsToolbarMDOriginal)
		draftsToolbarShowSource(s)
		s.WaitFor(more, "visible", 10*time.Second)
		s.Require(height() <= 52, "the source bar is one row, got %.0f px high", height())
		outline := s.One(markdownFindOutline).Box
		s.Require(outline.X+outline.Width < s.One(more).Box.X, "the outline menu is in view: %+v", outline)
		s.Click(more)
		s.Eventually("every source tool shows", 10*time.Second, func() bool { return height() > 60 })
		s.Key("escape")
		s.Eventually("Escape brings back the one row", 10*time.Second, func() bool { return height() <= 52 })
	})
}

// TestBarIsCentredUnderAPage: the bar with a web page's address was pushed against the right edge.
func TestBarIsCentredUnderAPage(t *testing.T) {
	vr.Run(t, vr.Options{Width: 1900, Height: 1000}, func(s *vr.Session) {
		centred := func() bool {
			dock, bar := s.One("[data-vr-dock]").Box, s.One("[data-vr-doc-bar]").Box
			return math.Abs((bar.X-dock.X)-(dock.X+dock.Width-bar.X-bar.Width)) <= 2
		}
		htmlPreviewOpen(s, map[string][]byte{"page.html": []byte(htmlPreviewOtherHTML)})
		s.WaitFor(`[data-vr-doc-bar] [data-vr-dock-tools] button`, "visible", 20*time.Second)
		s.Eventually("the address bar is centred", 10*time.Second, centred)
		// A long address filled all the width beside the word count, which pushed the bar to the right.
		s.SetViewport(1440, 900)
		s.Eventually("the address bar is centred in a smaller window", 10*time.Second, centred)
		s.OpenFile(s.Write("docs/note.txt", []byte("one line\n")))
		s.WaitFor("[data-vr-edit-toggle]", "visible", 20*time.Second)
		s.Eventually("a text file's bar is centred", 10*time.Second, centred)
	})
}

// TestWordDoneSitsBesideTheTools: Done took a row of its own under Word's tools.
func TestWordDoneSitsBesideTheTools(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		for _, f := range benchFormats() {
			if f.Name == "docx" {
				s.OpenFile(f.Make(s, "docs/word.docx"))
			}
		}
		s.WaitFor(`[data-vr-doc-bar] [data-vr-edit-toggle="done"]`, "visible", 60*time.Second)
		s.Eventually("Word's tools load and Done lies level with them", 30*time.Second, func() bool {
			tools, done := s.One("[data-vr-dock-tools]").Box, s.One(`[data-vr-edit-toggle="done"]`).Box
			return tools.Height > 20 && done.Y < tools.Y+tools.Height && done.X >= tools.X+tools.Width-1
		})
	})
}
