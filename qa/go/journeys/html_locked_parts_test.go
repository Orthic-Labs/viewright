//go:build darwin || windows

package journeys

import (
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	htmlLockedPartsInteractiveFrame = `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	htmlLockedPartsScriptsSwitch    = `button[role="switch"][aria-label^="Scripts o"]`
	htmlLockedPartsMoreMenu         = `[role="menu"][aria-label="More"]`
	htmlLockedPartsSource           = `[data-vr-pane-state="active"] .cm-content`
	htmlLockedPartsBoxOpen          = `<div id="box">`
	htmlLockedPartsLockedBytes      = `<my-widget id="locked" data-keep="1">Locked <b>raw</b> bytes</my-widget>`
	htmlLockedPartsTypedContainer   = "VRQA-72-edit"
	htmlLockedPartsTypedSource      = "VRQA-365-kept"
)

var htmlLockedPartsDraft = vr.Locator{Selector: ".ProseMirror", Frame: vr.SafeFrame}

const htmlLockedPartsLockedHTML = `<!doctype html><html><head><title>Locked journey</title></head><body>` +
	`<main><h1>Locked journey</h1><div id="box">Box lead<my-widget id="locked" data-keep="1">Locked <b>raw</b> bytes</my-widget><p id="sibling">Sibling paragraph</p></div><p>Tail paragraph</p></main></body></html>`

const htmlLockedPartsSourceHTML = `<!doctype html><html><head><title>Source journey</title></head><body>` +
	`<main><h1>Source journey</h1><p id="target">Source target paragraph</p></main></body></html>`

// htmlLockedPartsOpen writes the page as docs/page.html, opens it and waits for the Interactive frame.
func htmlLockedPartsOpen(s *vr.Session, html string) string {
	s.T.Helper()
	page := s.Write("docs/page.html", []byte(html))
	s.OpenFile(page)
	s.WaitActiveTab("/docs/page.html", 90*time.Second)
	s.WaitFor(htmlLockedPartsInteractiveFrame, "present", 60*time.Second)
	return page
}

// htmlLockedPartsSetSafe moves the scripts switch to Safe and waits until text shows in the Safe frame.
func htmlLockedPartsSetSafe(s *vr.Session, text string) {
	s.T.Helper()
	if s.Attr(htmlLockedPartsScriptsSwitch, "aria-checked") != "false" {
		s.ClickUntil("scripts switch click", htmlLockedPartsScriptsSwitch, 8*time.Second, func() bool {
			return s.Attr(htmlLockedPartsScriptsSwitch, "aria-checked") == "false"
		})
	}
	s.Eventually("Safe frame replaces the Interactive frame", 60*time.Second, func() bool {
		return s.Exists(vr.SafeFrame) && !s.Exists(htmlLockedPartsInteractiveFrame)
	})
	s.Eventually("Safe frame shows the page text", 60*time.Second, func() bool {
		m, ok := s.Look(vr.Locator{Selector: "body", Frame: vr.SafeFrame})
		return ok && strings.Contains(m.Text, text)
	})
}

func htmlLockedPartsDraftHas(s *vr.Session, text string) bool {
	m, ok := s.Look(htmlLockedPartsDraft)
	return ok && strings.Contains(m.Text, text)
}

func htmlLockedPartsSourceHas(s *vr.Session, text string) bool {
	m, ok := s.Look(htmlLockedPartsSource)
	return ok && strings.Contains(m.Text, text)
}

// htmlLockedPartsOpenDraft starts editing and repeats dbl (a double-click) until the rich draft opens.
func htmlLockedPartsOpenDraft(s *vr.Session, what string, dbl func()) {
	s.T.Helper()
	s.StartEditing()
	for range 3 {
		dbl()
		if s.Within(8*time.Second, func() bool { return s.Exists(htmlLockedPartsDraft) }) {
			return
		}
	}
	s.T.Fatalf("rich draft opens: no editor for %s after three double clicks", what)
}

// htmlLockedPartsClickAny clicks selector in the Safe frame when it is there, else in the parent document,
// until done holds (three clicks at most).
func htmlLockedPartsClickAny(s *vr.Session, what, selector string, done func() bool) {
	s.T.Helper()
	frameTarget := vr.Locator{Selector: selector, Frame: vr.SafeFrame}
	for range 3 {
		var target any = selector
		if s.Exists(frameTarget) {
			target = frameTarget
		}
		s.Click(target)
		if s.Within(8*time.Second, done) {
			return
		}
	}
	s.T.Fatalf("%s: state never reached after three attempts", what)
}

// htmlLockedPartsClickButton clicks once the enabled button inside scope whose text is text.
func htmlLockedPartsClickButton(s *vr.Session, scope, text string) {
	s.T.Helper()
	var box vr.Box
	s.Eventually(text+" button is there", 20*time.Second, func() bool {
		for _, m := range s.All(scope + " button") {
			if vr.Squash(m.Text) == text && !m.State.Disabled {
				box = m.Box
				return true
			}
		}
		return false
	})
	s.ClickAt(box.X+box.Width/2, box.Y+box.Height/2, 1)
}

// TestHTMLLockedContainerOpensAndKeepsItsLockedPart (#72): a container with a locked part opens for editing,
// and the locked bytes survive an edit of its sibling.
//
// The container's text is double-clicked at the top-left of the container's box, 4 px in. The Rust journey
// clicked the centre of the text's own range, which the door cannot give; the first line is where that text is.
func TestHTMLLockedContainerOpensAndKeepsItsLockedPart(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := htmlLockedPartsOpen(s, htmlLockedPartsLockedHTML)
		htmlLockedPartsSetSafe(s, "Sibling paragraph")

		htmlLockedPartsOpenDraft(s, "the container text", func() {
			box := s.One(vr.Locator{Selector: "#box", Frame: vr.SafeFrame}).Box
			outer := s.One(vr.SafeFrame).Box
			s.ClickAt(outer.X+box.X+4, outer.Y+box.Y+4, 2)
		})
		s.Eventually("the container opens with its sibling paragraph in the draft", 15*time.Second, func() bool {
			return htmlLockedPartsDraftHas(s, "Sibling paragraph")
		})

		s.Type(htmlLockedPartsTypedContainer)
		s.Eventually("the draft shows the typed text", 15*time.Second, func() bool {
			return htmlLockedPartsDraftHas(s, htmlLockedPartsTypedContainer)
		})

		if s.Exists(htmlLockedPartsDraft) {
			htmlLockedPartsClickAny(s, "Done", `button[aria-label="Done"]`, func() bool {
				return !s.Exists(htmlLockedPartsDraft)
			})
		}
		s.Key(vr.Mod() + "+s")
		saved := string(s.WaitFile("saved page shows the typed text", page, 60*time.Second, func(b []byte) bool {
			return strings.Contains(string(b), htmlLockedPartsTypedContainer)
		}))

		s.Require(strings.Count(saved, htmlLockedPartsLockedBytes) == 1, "the locked part is byte-identical after editing its sibling: %s", saved)
		head := strings.Split(htmlLockedPartsLockedHTML, htmlLockedPartsBoxOpen)[0]
		parts := strings.Split(htmlLockedPartsLockedHTML, "</div>")
		tail := parts[len(parts)-1]
		s.Require(strings.HasPrefix(saved, head) && strings.HasSuffix(saved, tail), "the text before and after the container is unchanged: %s", saved)
		s.Require(strings.Contains(saved, "Sibling paragraph"), "the sibling paragraph is kept: %s", saved)
	})
}

// TestHTMLTypedDraftSurvivesEditSource (#365): text typed in the rich draft shows in the Source drawer after
// More > Edit source, and the draft is closed.
func TestHTMLTypedDraftSurvivesEditSource(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		htmlLockedPartsOpen(s, htmlLockedPartsSourceHTML)
		htmlLockedPartsSetSafe(s, "Source target paragraph")

		htmlLockedPartsOpenDraft(s, "the paragraph", func() {
			s.ClickTimes(vr.Locator{Selector: "#target", Frame: vr.SafeFrame}, 2)
		})
		s.Type(htmlLockedPartsTypedSource)
		s.Eventually("the draft shows the typed text", 15*time.Second, func() bool {
			return htmlLockedPartsDraftHas(s, htmlLockedPartsTypedSource)
		})

		htmlLockedPartsClickAny(s, "More menu", `button[aria-label="More"][aria-haspopup="menu"]`, func() bool {
			return s.Exists(htmlLockedPartsMoreMenu)
		})
		htmlLockedPartsClickButton(s, htmlLockedPartsMoreMenu, "Edit source")

		s.Eventually("the Source drawer shows the typed text", 30*time.Second, func() bool {
			return htmlLockedPartsSourceHas(s, htmlLockedPartsTypedSource)
		})
		s.Require(!s.Exists(htmlLockedPartsDraft), "the rich draft is closed when Source opens: the draft is still open")
	})
}
