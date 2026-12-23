package journeys

import (
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	htmlRichUndoInteractiveFrame  = `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	htmlRichUndoScripts           = `button[role="switch"][aria-label^="Scripts o"]`
	htmlRichUndoTarget            = "Undo target paragraph"
	htmlRichUndoParagraph         = `<p id="target">Undo target paragraph</p>`
	htmlRichUndoClipboardSentinel = "VRQA-347-clipboard-sentinel"
	htmlRichUndoMoveDown          = `button[aria-label="Move block down"]`
)

const htmlRichUndoPage = `<!doctype html><html><head><title>Undo journey</title></head><body><main><h1 id="heading">Undo heading</h1><p id="target">Undo target paragraph</p><p id="tail">Tail paragraph</p></main></body></html>`

// htmlRichUndoOpen opens the page and waits for its tab and the Interactive preview frame.
func htmlRichUndoOpen(s *vr.Session, page string) {
	s.OpenFile(page)
	s.WaitActiveTab("/docs/page.html", 90*time.Second)
	s.WaitFor(htmlRichUndoInteractiveFrame, "present", 60*time.Second)
}

// htmlRichUndoSetSafe turns scripts off, then waits for the Safe frame to replace the Interactive frame
// and show the paragraph.
func htmlRichUndoSetSafe(s *vr.Session) {
	off := func() bool { return s.Attr(htmlRichUndoScripts, "aria-checked") == "false" }
	if !off() {
		s.ClickUntil("scripts switch", htmlRichUndoScripts, 8*time.Second, off)
	}
	s.WaitFor(vr.SafeFrame, "present", 60*time.Second)
	s.WaitFor(htmlRichUndoInteractiveFrame, "absent", 60*time.Second)
	s.WaitFor(vr.Locator{Text: htmlRichUndoTarget, Frame: vr.SafeFrame}, "present", 60*time.Second)
}

// htmlRichUndoDraft says whether the Safe frame has an open rich draft.
func htmlRichUndoDraft(s *vr.Session) bool {
	return s.Exists(vr.Locator{Selector: ".ProseMirror", Frame: vr.SafeFrame})
}

// htmlRichUndoDraftText is the open draft's text, as the frame holds it.
func htmlRichUndoDraftText(s *vr.Session) string {
	m, _ := s.Look(vr.Locator{Selector: ".ProseMirror", Frame: vr.SafeFrame})
	return m.Text
}

// htmlRichUndoOpenDraft double-clicks the Safe frame's selector until the rich draft opens.
func htmlRichUndoOpenDraft(s *vr.Session, selector string) {
	s.StartEditing()
	target := vr.Locator{Selector: selector, Frame: vr.SafeFrame}
	for range 3 {
		s.ClickTimes(target, 2)
		if s.Within(8*time.Second, func() bool { return htmlRichUndoDraft(s) }) {
			return
		}
	}
	s.T.Fatalf("rich draft opens: no editor for %s after three double clicks", selector)
}

// htmlRichUndoPlace is where a control of the draft is: the parent document, or else the Safe frame.
func htmlRichUndoPlace(s *vr.Session, selector string) any {
	if s.Exists(selector) {
		return selector
	}
	return vr.Locator{Selector: selector, Frame: vr.SafeFrame}
}

// htmlRichUndoClickAny clicks selector, in the parent document or the Safe frame, until done holds.
func htmlRichUndoClickAny(s *vr.Session, what, selector string, done func() bool) {
	s.ClickUntil(what, htmlRichUndoPlace(s, selector), 8*time.Second, done)
}

// htmlRichUndoCommitAndSave commits the open draft with Done when one is open, saves with the app's
// shortcut and returns the file's text once ready accepts it.
func htmlRichUndoCommitAndSave(s *vr.Session, path, what string, ready func(string) bool) string {
	if htmlRichUndoDraft(s) {
		htmlRichUndoClickAny(s, "Done", `button[aria-label="Done"]`, func() bool { return !htmlRichUndoDraft(s) })
	}
	s.Key(vr.Mod() + "+s")
	return string(s.WaitFile(what, path, 60*time.Second, func(b []byte) bool { return ready(string(b)) }))
}

// htmlRichUndoSaveUntilEquals saves with the app's shortcut and waits until the file is exactly expected.
func htmlRichUndoSaveUntilEquals(s *vr.Session, path, expected, what string) {
	s.Key(vr.Mod() + "+s")
	s.WaitFile(what, path, 60*time.Second, func(b []byte) bool { return string(b) == expected })
}

// htmlRichUndoStatusPoint is the point of the status bar where a click gives the app window the focus.
func htmlRichUndoStatusPoint(s *vr.Session) (float64, float64) {
	var box vr.Box
	s.Eventually("the status bar has a size", 10*time.Second, func() bool {
		m, ok := s.Look(`[data-vr-doc-status-bar]`)
		box = m.Box
		return ok && box.Width > 0 && box.Height > 0
	})
	return box.X + 24, box.Y + box.Height/2
}

// htmlRichUndoPress focuses the app window on the status bar and presses chord.
func htmlRichUndoPress(s *vr.Session, x, y float64, chord string) {
	s.ClickAt(x, y, 1)
	s.Key(chord)
}

// htmlRichUndoExact checks that undo restores the exact original file, redo restores the exact edited
// file applied, and a second undo restores the original again. Each state is saved and read back.
func htmlRichUndoExact(s *vr.Session, path string, x, y float64, applied, what string) {
	htmlRichUndoPress(s, x, y, vr.Mod()+"+z")
	htmlRichUndoSaveUntilEquals(s, path, htmlRichUndoPage, "undo restores the original file after "+what)
	htmlRichUndoPress(s, x, y, vr.Mod()+"+shift+z")
	htmlRichUndoSaveUntilEquals(s, path, applied, "redo restores the edit after "+what)
	htmlRichUndoPress(s, x, y, vr.Mod()+"+z")
	htmlRichUndoSaveUntilEquals(s, path, htmlRichUndoPage, "second undo restores the original after "+what)
}

// htmlRichUndoMoveDisabled says whether the parent document's Move block down button is disabled.
func htmlRichUndoMoveDisabled(s *vr.Session) bool {
	m, ok := s.Look(htmlRichUndoMoveDown)
	return ok && m.State.Disabled
}

// TestHTMLBlockInsertUndoRedoAndYRedoReachTheFile inserts a heading after the paragraph, saves, and
// checks on disk that undo, redo and Ctrl/Cmd+Y reach the file exactly.
// Not covered here, still in Rust: the + Insert menu and its Heading item are searched by role and
// name on the whole page, not inside the open menu.
func TestHTMLBlockInsertUndoRedoAndYRedoReachTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlRichUndoPage))
		htmlRichUndoOpen(s, page)
		htmlRichUndoSetSafe(s)
		htmlRichUndoOpenDraft(s, "#target")
		htmlRichUndoClickAny(s, "+ Insert menu", `button[aria-label="+ Insert"][aria-haspopup="menu"]`, func() bool {
			return s.Exists(`[role="menu"][aria-label="+ Insert"]`)
		})
		s.Click(vr.Locator{Role: "button", Name: "Heading"})
		applied := htmlRichUndoCommitAndSave(s, page, "saved page has one new h2 and keeps the paragraph", func(text string) bool {
			return strings.Count(text, "<h2") == 1 && strings.Contains(text, htmlRichUndoParagraph)
		})

		x, y := htmlRichUndoStatusPoint(s)
		htmlRichUndoExact(s, page, x, y, applied, "the block insert")

		// Ctrl+Y (Cmd+Y on macOS) redo, after one more undo.
		htmlRichUndoPress(s, x, y, vr.Mod()+"+z")
		htmlRichUndoSaveUntilEquals(s, page, htmlRichUndoPage, "undo before the Y redo restores the original")
		htmlRichUndoPress(s, x, y, vr.Mod()+"+y")
		htmlRichUndoSaveUntilEquals(s, page, applied, "Y redo restores the block insert")
	})
}

// TestHTMLBlockMoveUndoRedoReachesTheFile moves the paragraph down, saves, and checks on disk that the
// tail paragraph comes first, and that undo and redo reach the file exactly.
// Not covered here, still in Rust: none.
func TestHTMLBlockMoveUndoRedoReachesTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlRichUndoPage))
		htmlRichUndoOpen(s, page)
		htmlRichUndoSetSafe(s)
		htmlRichUndoOpenDraft(s, "#target")
		htmlRichUndoClickAny(s, "Move block down", htmlRichUndoMoveDown, func() bool {
			return htmlRichUndoMoveDisabled(s)
		})
		applied := htmlRichUndoCommitAndSave(s, page, "saved page has the paragraph after the tail paragraph", func(text string) bool {
			tail, target := strings.Index(text, "Tail paragraph"), strings.Index(text, htmlRichUndoTarget)
			return tail >= 0 && target >= 0 && tail < target
		})

		x, y := htmlRichUndoStatusPoint(s)
		htmlRichUndoExact(s, page, x, y, applied, "the block move")
	})
}

// TestHTMLBlockDeleteUndoRedoReachesTheFile deletes the paragraph, saves, and checks on disk that it is
// gone and the rest stays, and that undo and redo reach the file exactly.
// Not covered here, still in Rust: the More menu's Delete block item is searched by role and name on
// the whole page, not inside the open menu.
func TestHTMLBlockDeleteUndoRedoReachesTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlRichUndoPage))
		htmlRichUndoOpen(s, page)
		htmlRichUndoSetSafe(s)
		htmlRichUndoOpenDraft(s, "#target")
		htmlRichUndoClickAny(s, "More menu", `button[aria-label="More"][aria-haspopup="menu"]`, func() bool {
			return s.Exists(`[role="menu"][aria-label="More"]`)
		})
		s.Click(vr.Locator{Role: "button", Name: "Delete block"})
		applied := htmlRichUndoCommitAndSave(s, page, "saved page lost the paragraph and kept the rest", func(text string) bool {
			return !strings.Contains(text, htmlRichUndoTarget) &&
				strings.Contains(text, "Undo heading") &&
				strings.Contains(text, "Tail paragraph")
		})

		x, y := htmlRichUndoStatusPoint(s)
		htmlRichUndoExact(s, page, x, y, applied, "the block delete")
	})
}

// TestHTMLBlockRestyleUndoRedoReachesTheFile changes the paragraph to a blockquote, saves, and checks
// on disk that the blockquote replaces it, and that undo and redo reach the file exactly.
// Not covered here, still in Rust: the Block type menu's <blockquote> item is searched by role and name
// on the whole page, not inside the open menu.
func TestHTMLBlockRestyleUndoRedoReachesTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlRichUndoPage))
		htmlRichUndoOpen(s, page)
		htmlRichUndoSetSafe(s)
		htmlRichUndoOpenDraft(s, "#target")
		htmlRichUndoClickAny(s, "Block type menu", `button[aria-label="Block type"][aria-haspopup="menu"]`, func() bool {
			return s.Exists(`[role="menu"][aria-label="Block type"]`)
		})
		s.Click(vr.Locator{Role: "button", Name: "<blockquote>"})
		applied := htmlRichUndoCommitAndSave(s, page, "saved page has the blockquote and not the paragraph", func(text string) bool {
			return strings.Contains(text, "<blockquote") && !strings.Contains(text, htmlRichUndoParagraph)
		})

		x, y := htmlRichUndoStatusPoint(s)
		htmlRichUndoExact(s, page, x, y, applied, "the block restyle")
	})
}

// TestHTMLBlockDraftCopyStillCopies selects the paragraph in the open draft, presses copy and checks the
// system clipboard. It replaces the system clipboard, so it is meant to run alone on a machine nobody
// else is using; the run-by-name gate for that is not in this port yet.
// Not covered here, still in Rust: none.
func TestHTMLBlockDraftCopyStillCopies(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlRichUndoPage))
		htmlRichUndoOpen(s, page)
		htmlRichUndoSetSafe(s)
		clipboardWrite(s.T, htmlRichUndoClipboardSentinel)
		htmlRichUndoOpenDraft(s, "#target")
		s.Eventually("the draft shows the paragraph", 15*time.Second, func() bool {
			return strings.Contains(htmlRichUndoDraftText(s), htmlRichUndoTarget)
		})

		// Triple-click selects the whole paragraph inside the draft.
		s.ClickTimes(vr.Locator{Selector: ".ProseMirror p", Frame: vr.SafeFrame}, 3)
		s.Key(vr.Mod() + "+c")

		clip := ""
		copied := s.Within(15*time.Second, func() bool {
			clip = clipboardRead(s.T)
			return strings.Contains(clip, htmlRichUndoTarget)
		})
		s.Require(copied, "copy puts the selected paragraph on the clipboard; expected: %s; actual clipboard: %q", htmlRichUndoTarget, clip)
	})
}
