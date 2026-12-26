package journeys

import (
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	htmlStructuralInteractiveFrame = `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	htmlStructuralScripts          = `button[role="switch"][aria-label^="Scripts o"]`
	htmlStructuralImageURL         = `[aria-label="Image URL"]`
)

const htmlStructuralTableHTML = `<!doctype html><html><head><title>Table journey</title></head><body><main><h1>Structure journey</h1><table><tr><th>Name</th><th>Qty</th></tr><tr><td id="cell">apple</td><td>1</td></tr></table><p>Tail paragraph</p></main></body></html>`

const htmlStructuralListHTML = `<!doctype html><html><head><title>List journey</title></head><body><main><h1>List journey</h1><ul><li id="first">Alpha item</li><li>Beta item</li></ul><p>Tail paragraph</p></main></body></html>`

const htmlStructuralImageHTML = `<!doctype html><html><head><title>Image journey</title></head><body><main><h1>Image journey</h1><p>Lead</p><p><img id="pic" src="old.png" alt="pic"></p><p>Tail paragraph</p></main></body></html>`

// htmlStructuralPic is a valid 1x1 PNG, the same bytes the other HTML journeys write.
var htmlStructuralPic = []byte{
	0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
	0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
	0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0xF8, 0xFF, 0xFF, 0xFF,
	0x7F, 0x00, 0x09, 0xFB, 0x03, 0xFD, 0x2A, 0x86, 0xE3, 0x8A, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
	0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
}

// htmlStructuralOpen opens the page and waits for its tab and the Interactive preview frame.
func htmlStructuralOpen(s *vr.Session, page string) {
	s.OpenFile(page)
	s.WaitActiveTab("/docs/page.html", 90*time.Second)
	s.WaitFor(htmlStructuralInteractiveFrame, "present", 60*time.Second)
}

// htmlStructuralSetSafe turns scripts off with a real click and waits for the Safe frame to show text.
func htmlStructuralSetSafe(s *vr.Session, text string) {
	off := func() bool { return s.Attr(htmlStructuralScripts, "aria-checked") == "false" }
	if !off() {
		s.ClickUntil("scripts switch", htmlStructuralScripts, 8*time.Second, off)
	}
	s.WaitFor(vr.SafeFrame, "present", 60*time.Second)
	s.WaitFor(vr.Locator{Text: text, Frame: vr.SafeFrame}, "present", 60*time.Second)
}

// htmlStructuralDraft says whether the Safe frame has an open rich draft.
func htmlStructuralDraft(s *vr.Session) bool {
	return s.Exists(vr.Locator{Selector: ".ProseMirror", Frame: vr.SafeFrame})
}

// htmlStructuralOpenDraft double-clicks selector in the Safe frame until the rich draft opens.
func htmlStructuralOpenDraft(s *vr.Session, selector string) {
	s.StartEditing()
	target := vr.Locator{Selector: selector, Frame: vr.SafeFrame}
	for range 3 {
		s.DoubleClickStart(target)
		if s.Within(8*time.Second, func() bool { return htmlStructuralDraft(s) }) {
			return
		}
	}
	s.T.Fatalf("rich draft opens: no editor for %s after three double clicks", selector)
}

// htmlStructuralPlace is where a control of the draft is: the parent document, or else the Safe frame.
func htmlStructuralPlace(s *vr.Session, selector string) any {
	if s.Exists(selector) {
		return selector
	}
	return vr.Locator{Selector: selector, Frame: vr.SafeFrame}
}

// htmlStructuralAnyThere says whether selector is in the parent document or the Safe frame.
func htmlStructuralAnyThere(s *vr.Session, selector string) bool {
	return s.Exists(selector) || s.Exists(vr.Locator{Selector: selector, Frame: vr.SafeFrame})
}

// htmlStructuralClickAny clicks selector, in the parent document or the Safe frame, until done holds. The
// place is picked again on each try, so a control that comes late is found where it is then.
func htmlStructuralClickAny(s *vr.Session, what, selector string, done func() bool) {
	s.T.Helper()
	for range 3 {
		s.Click(htmlStructuralPlace(s, selector))
		if s.Within(8*time.Second, done) {
			return
		}
	}
	s.T.Fatalf("three clicks changed nothing: %s", what)
}

// htmlStructuralDoneAndSave commits the open draft with Done, saves with the app's shortcut and
// returns the file's text once ready accepts it.
func htmlStructuralDoneAndSave(s *vr.Session, path, what string, ready func(string) bool) string {
	if htmlStructuralDraft(s) {
		htmlStructuralClickAny(s, "Done", `button[aria-label="Done"]`, func() bool { return !htmlStructuralDraft(s) })
	}
	s.Click(vr.ActiveTab)
	s.Key(vr.Mod() + "+s")
	return string(s.WaitFile(what, path, 60*time.Second, func(b []byte) bool { return ready(string(b)) }))
}

// htmlStructuralOutsideOf splits html around the element tag: the text before its opening tag and the
// text after its closing tag.
func htmlStructuralOutsideOf(html, tag string) (string, string) {
	open := strings.Index(html, "<"+tag)
	end := strings.Index(html, "</"+tag+">") + len(tag) + 3
	return html[:open], html[end:]
}

// TestHTMLTableAddColumnKeepsTheRestOfTheFile inserts a table column on a cell, saves, and checks that
// the text outside the table is unchanged, two rows and the cell text remain, and the new cell count is
// one more per row.
// Not covered here: none.
func TestHTMLTableAddColumnKeepsTheRestOfTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlStructuralTableHTML))
		htmlStructuralOpen(s, page)
		htmlStructuralSetSafe(s, "Structure journey")
		htmlStructuralOpenDraft(s, "#cell")
		htmlStructuralClickAny(s, "Column menu", `button[aria-label="Column"][aria-haspopup="menu"]`, func() bool {
			return s.Exists(`[role="menu"][aria-label="Column"]`)
		})
		s.ClickText(`[role="menu"][aria-label="Column"] button`, "Insert table column")
		saved := htmlStructuralDoneAndSave(s, page, "saved table has one more cell per row", func(text string) bool {
			return strings.Count(text, "<td")+strings.Count(text, "<th") == 6
		})

		before, after := htmlStructuralOutsideOf(htmlStructuralTableHTML, "table")
		s.Require(strings.HasPrefix(saved, before) && strings.HasSuffix(saved, after),
			"text outside the table is unchanged: %q", saved)
		s.Require(strings.Count(saved, "<tr") == 2 && strings.Contains(saved, "apple") && strings.Contains(saved, "Tail paragraph"),
			"two rows and the cell text are kept: %q", saved)
	})
}

// TestHTMLListInsertKeepsTheRestOfTheFile inserts a list item, saves, and checks that the text outside
// the list is unchanged, the list has three items, and the two original items keep their order.
// Not covered here: none.
func TestHTMLListInsertKeepsTheRestOfTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlStructuralListHTML))
		htmlStructuralOpen(s, page)
		htmlStructuralSetSafe(s, "List journey")
		htmlStructuralOpenDraft(s, "#first")
		htmlStructuralClickAny(s, "Item menu", `button[aria-label="Item"][aria-haspopup="menu"]`, func() bool {
			return s.Exists(`[role="menu"][aria-label="Item"]`)
		})
		s.ClickText(`[role="menu"][aria-label="Item"] button`, "Insert list item")
		saved := htmlStructuralDoneAndSave(s, page, "saved list has three items", func(text string) bool {
			return strings.Count(text, "<li") == 3
		})

		before, after := htmlStructuralOutsideOf(htmlStructuralListHTML, "ul")
		s.Require(strings.HasPrefix(saved, before) && strings.HasSuffix(saved, after),
			"text outside the list is unchanged: %q", saved)
		a, b := strings.Index(saved, "Alpha item"), strings.Index(saved, "Beta item")
		s.Require(a >= 0 && b > a, "the two original items are kept in order: %q", saved)
	})
}

// TestHTMLImageReplaceChangesOnlyTheSrc replaces an image's source, saves, and checks that the whole
// file is the original with only the src value changed.
func TestHTMLImageReplaceChangesOnlyTheSrc(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/page.html", []byte(htmlStructuralImageHTML))
		s.Write("docs/old.png", htmlStructuralPic)
		s.Write("docs/new.png", htmlStructuralPic)
		htmlStructuralOpen(s, page)
		htmlStructuralSetSafe(s, "Image journey")
		htmlStructuralOpenDraft(s, "#pic")
		htmlStructuralClickAny(s, "Replace image", `button[aria-label="Replace image"]`, func() bool {
			return htmlStructuralAnyThere(s, htmlStructuralImageURL)
		})
		s.SetField(htmlStructuralPlace(s, htmlStructuralImageURL), "new.png")
		htmlStructuralClickAny(s, "Apply prompt", `button[aria-label="Apply prompt"]`, func() bool {
			return !htmlStructuralAnyThere(s, htmlStructuralImageURL)
		})

		expected := strings.ReplaceAll(htmlStructuralImageHTML, `src="old.png"`, `src="new.png"`)
		saved := htmlStructuralDoneAndSave(s, page, "saved page is the original with the new src", func(text string) bool {
			return text == expected
		})
		s.Require(saved == expected, "only the src value changed on disk: %q", saved)
	})
}
