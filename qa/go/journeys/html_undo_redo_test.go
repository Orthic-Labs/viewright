package journeys

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	htmlUndoRedoInteractiveFrame  = `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	htmlUndoRedoScripts           = `button[role="switch"][aria-label^="Scripts o"]`
	htmlUndoRedoTextEdit          = "VRQA-347-text"
	htmlUndoRedoAttrEdit          = `data-note="vrqa-347-attr"`
	htmlUndoRedoTarget            = "Undo target paragraph"
	htmlUndoRedoOriginalParagraph = `<p id="target">Undo target paragraph</p>`
	htmlUndoRedoOriginalHeading   = `<h1 id="heading">Undo heading</h1>`
	htmlUndoRedoNameField         = `[aria-label="Attribute name"]`
	htmlUndoRedoValueField        = `[aria-label="Attribute value"]`
)

const htmlUndoRedoPage = `<!doctype html><html><head><title>Undo journey</title></head><body><main><h1 id="heading">Undo heading</h1><p id="target">Undo target paragraph</p></main></body></html>`

// htmlUndoRedoSetSafe turns scripts off, then waits for the Safe frame to replace the Interactive frame
// and show the paragraph.
func htmlUndoRedoSetSafe(s *vr.Session) {
	off := func() bool { return s.Attr(htmlUndoRedoScripts, "aria-checked") == "false" }
	if !off() {
		s.ClickUntil("scripts switch", htmlUndoRedoScripts, 8*time.Second, off)
	}
	s.WaitFor(vr.SafeFrame, "present", 60*time.Second)
	s.WaitFor(htmlUndoRedoInteractiveFrame, "absent", 60*time.Second)
	s.WaitFor(vr.Locator{Text: htmlUndoRedoTarget, Frame: vr.SafeFrame}, "present", 60*time.Second)
}

// htmlUndoRedoDraft says whether the Safe frame has an open rich draft.
func htmlUndoRedoDraft(s *vr.Session) bool {
	return s.Exists(vr.Locator{Selector: ".ProseMirror", Frame: vr.SafeFrame})
}

// htmlUndoRedoDraftText is the open draft's text, as the frame holds it.
func htmlUndoRedoDraftText(s *vr.Session) string {
	m, _ := s.Look(vr.Locator{Selector: ".ProseMirror", Frame: vr.SafeFrame})
	return m.Text
}

// htmlUndoRedoOpenDraft double-clicks the paragraph in the Safe frame until the rich draft opens.
func htmlUndoRedoOpenDraft(s *vr.Session) {
	s.StartEditing()
	target := vr.Locator{Selector: "#target", Frame: vr.SafeFrame}
	for range 3 {
		s.ClickTimes(target, 2)
		if s.Within(8*time.Second, func() bool { return htmlUndoRedoDraft(s) }) {
			return
		}
	}
	s.T.Fatal("rich draft opens: no editor after three double clicks")
}

// htmlUndoRedoPlace is where a control of the draft is: the parent document, or else the Safe frame.
func htmlUndoRedoPlace(s *vr.Session, selector string) any {
	if s.Exists(selector) {
		return selector
	}
	return vr.Locator{Selector: selector, Frame: vr.SafeFrame}
}

// htmlUndoRedoAnyThere says whether selector is in the parent document or the Safe frame.
func htmlUndoRedoAnyThere(s *vr.Session, selector string) bool {
	return s.Exists(selector) || s.Exists(vr.Locator{Selector: selector, Frame: vr.SafeFrame})
}

// htmlUndoRedoClickAny clicks selector, in the parent document or the Safe frame, until done holds.
func htmlUndoRedoClickAny(s *vr.Session, what, selector string, done func() bool) {
	s.ClickUntil(what, htmlUndoRedoPlace(s, selector), 8*time.Second, done)
}

// htmlUndoRedoFill replaces what the field holds with text, typed as a person does. Focus is read
// from CaretIn: the dom cannot report focus inside a frame, so SetField would wait in vain there.
func htmlUndoRedoFill(s *vr.Session, target any, text string) {
	s.Click(target)
	s.Eventually("the field has the focus", 15*time.Second, func() bool { return s.CaretIn(target).Focused })
	if m, _ := s.Look(target); m.Value() != "" {
		s.ClickTimes(target, 3)
		s.Key("backspace")
		s.Eventually("the field is empty", 15*time.Second, func() bool {
			m, _ := s.Look(target)
			return m.Value() == ""
		})
	}
	s.Type(text)
	s.Eventually("the field holds the text", 15*time.Second, func() bool {
		m, _ := s.Look(target)
		return m.Value() == text
	})
}

// htmlUndoRedoSaveUntil saves with the app's shortcut and waits until the file holds needle (present)
// or lacks it.
func htmlUndoRedoSaveUntil(s *vr.Session, path, needle string, present bool) {
	s.Key(vr.Mod() + "+s")
	s.WaitFile(fmt.Sprintf("the file %s %q after save", map[bool]string{true: "holds", false: "lacks"}[present], needle),
		path, 60*time.Second, func(b []byte) bool { return strings.Contains(string(b), needle) == present })
}

// htmlUndoRedoDoneAndSave commits the open draft with Done and saves until the file holds needle.
func htmlUndoRedoDoneAndSave(s *vr.Session, path, needle string) {
	htmlUndoRedoClickAny(s, "Done", `button[aria-label="Done"]`, func() bool { return !htmlUndoRedoDraft(s) })
	htmlUndoRedoSaveUntil(s, path, needle, true)
}

// htmlUndoRedoStatusPoint is the point of the status bar where a click gives the app window the focus.
func htmlUndoRedoStatusPoint(s *vr.Session) (float64, float64) {
	var box vr.Box
	s.Eventually("the status bar has a size", 10*time.Second, func() bool {
		m, ok := s.Look(`[data-vr-doc-status-bar]`)
		box = m.Box
		return ok && box.Width > 0 && box.Height > 0
	})
	return box.X + 24, box.Y + box.Height/2
}

// htmlUndoRedoCycle undoes, checks the original markup on disk, redoes, checks the edit on disk, and
// undoes again. applied is a needle only the edited file holds.
func htmlUndoRedoCycle(s *vr.Session, path, what, applied string) {
	x, y := htmlUndoRedoStatusPoint(s)
	press := func(chord string) {
		s.ClickAt(x, y, 1)
		s.Key(chord)
	}

	press(vr.Mod() + "+z")
	htmlUndoRedoSaveUntil(s, path, applied, false)
	undone := string(s.Read(path))
	s.Require(strings.Contains(undone, htmlUndoRedoOriginalParagraph) && strings.Contains(undone, htmlUndoRedoOriginalHeading),
		"undo restores the original markup after %s: %q", what, undone)

	press(vr.Mod() + "+shift+z")
	htmlUndoRedoSaveUntil(s, path, applied, true)

	press(vr.Mod() + "+z")
	htmlUndoRedoSaveUntil(s, path, applied, false)
	back := string(s.Read(path))
	s.Require(strings.Contains(back, htmlUndoRedoOriginalParagraph),
		"second undo returns to the original after %s: %q", what, back)
}

// TestHTMLBlockEditsUndoAndRedoReachTheFile makes a text edit, a block type edit and an attribute
// edit in the Safe frame, saves each, and checks on disk that undo and redo reach the file. The
// heading and the page frame must stay byte for byte.
// Not covered here, still in Rust: the Block type, More, Properties and Apply properties controls are
// searched in the parent document or the Safe frame by their labels; the menu items (<h2>, Properties)
// are searched by role and name on the whole page, not inside the open menu.
func TestHTMLBlockEditsUndoAndRedoReachTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlUndoRedoPage))
		s.OpenFile(page)
		s.WaitActiveTab("/docs/page.html", 90*time.Second)
		s.WaitFor(htmlUndoRedoInteractiveFrame, "present", 60*time.Second)
		htmlUndoRedoSetSafe(s)

		// 1. Text edit in the paragraph.
		htmlUndoRedoOpenDraft(s)
		s.Type(htmlUndoRedoTextEdit)
		s.Eventually("the draft shows the typed text", 15*time.Second, func() bool {
			return strings.Contains(htmlUndoRedoDraftText(s), htmlUndoRedoTextEdit)
		})
		htmlUndoRedoDoneAndSave(s, page, htmlUndoRedoTextEdit)
		htmlUndoRedoCycle(s, page, "the text edit", htmlUndoRedoTextEdit)

		// 2. Block type edit: <p> to <h2>.
		htmlUndoRedoOpenDraft(s)
		htmlUndoRedoClickAny(s, "Block type menu", `button[aria-label="Block type"][aria-haspopup="menu"]`, func() bool {
			return s.Exists(`[role="menu"][aria-label="Block type"]`)
		})
		s.Click(vr.Locator{Role: "button", Name: "<h2>"})
		htmlUndoRedoDoneAndSave(s, page, "</h2>")
		htmlUndoRedoCycle(s, page, "the block type edit", "</h2>")

		// 3. Attribute edit: data-note on the paragraph, through More > Properties.
		htmlUndoRedoOpenDraft(s)
		htmlUndoRedoClickAny(s, "More menu", `button[aria-label="More"][aria-haspopup="menu"]`, func() bool {
			return s.Exists(`[role="menu"][aria-label="More"]`)
		})
		s.Click(vr.Locator{Role: "button", Name: "Properties"})
		s.Eventually("Properties panel opens", 10*time.Second, func() bool {
			return htmlUndoRedoAnyThere(s, htmlUndoRedoNameField)
		})
		htmlUndoRedoFill(s, htmlUndoRedoPlace(s, htmlUndoRedoNameField), "data-note")
		htmlUndoRedoFill(s, htmlUndoRedoPlace(s, htmlUndoRedoValueField), "vrqa-347-attr")
		htmlUndoRedoClickAny(s, "Apply properties", `button[aria-label="Apply properties"]`, func() bool {
			return !htmlUndoRedoAnyThere(s, htmlUndoRedoNameField)
		})
		htmlUndoRedoDoneAndSave(s, page, htmlUndoRedoAttrEdit)
		htmlUndoRedoCycle(s, page, "the attribute edit", htmlUndoRedoAttrEdit)

		// The file keeps everything else byte for byte: the heading and the page frame.
		text := string(s.Read(page))
		prefix := strings.Split(htmlUndoRedoPage, "<p id=")[0]
		s.Require(strings.HasPrefix(text, prefix) && strings.HasSuffix(text, "</main></body></html>"),
			"page.html keeps its heading and frame byte for byte: %q", text)
	})
}
