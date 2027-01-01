package journeys

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	htmlPreviewInteractiveFrame = `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	htmlPreviewScriptsSwitch    = `button[role="switch"][aria-label^="Scripts o"]`
	htmlPreviewInspectorToken   = `[data-vr-inspector-token]`
	htmlPreviewEditMarker       = "VRQA-link-366a"
)

var (
	htmlPreviewSafeBody = vr.Locator{Selector: "body", Frame: vr.SafeFrame}
	htmlPreviewDraft    = vr.Locator{Selector: ".ProseMirror", Frame: vr.SafeFrame}
	htmlPreviewOne      = regexp.MustCompile(`^Match 1 of [1-9][0-9]*$`)
)

const htmlPreviewPageHTML = `<!doctype html><html><head><title>Page one</title></head><body>` +
	`<main><h1>Journey page one</h1><p>Static paragraph alpha</p>` +
	`<p id="out">script not run</p><a href="other.html">Go to the other page</a></main>` +
	`<script>document.getElementById('out').textContent='script ran '+'marker';</script>` +
	`</body></html>`

const htmlPreviewOtherHTML = `<!doctype html><html><head><title>Page two</title></head><body>` +
	`<main><h1>Journey page two</h1><p>Second page body</p></main></body></html>`

const htmlPreviewEditHTML = `<!doctype html><html><head><title>Edit page</title></head><body>` +
	`<main><h1>Edit journey</h1><p id="para">Draft target paragraph</p>` +
	`<p><a href="other.html">Go to the other page</a></p></main></body></html>`

const htmlPreviewStyleCSS = "#styled { color: rgb(12, 34, 56); font-size: 33px; }\n"

const htmlPreviewAssetHTML = `<!doctype html><html><head><title>Assets</title>` +
	`<link rel="stylesheet" href="style.css"></head><body>` +
	`<main><h1 id="styled">Relative asset page</h1><img id="pic" src="pic.png" alt="pic"></main></body></html>`

// A valid 1x1 PNG.
var htmlPreviewPicPNG = []byte{
	0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
	0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
	0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0xF8, 0xFF, 0xFF, 0xFF,
	0x7F, 0x00, 0x09, 0xFB, 0x03, 0xFD, 0x2A, 0x86, 0xE3, 0x8A, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
	0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
}

var htmlPreviewSamplePages = map[string][]byte{
	"page.html":  []byte(htmlPreviewPageHTML),
	"other.html": []byte(htmlPreviewOtherHTML),
}

// htmlPreviewOpen writes files into docs/, opens docs/page.html and waits for the Interactive frame.
func htmlPreviewOpen(s *vr.Session, files map[string][]byte) string {
	s.T.Helper()
	for name, body := range files {
		s.Write("docs/"+name, body)
	}
	page := filepath.Join(s.Dir, "docs", "page.html")
	s.OpenFile(page)
	s.WaitActiveTab("/docs/page.html", 90*time.Second)
	s.WaitFor(htmlPreviewInteractiveFrame, "present", 60*time.Second)
	return page
}

// htmlPreviewSafeHas says whether the Safe frame's page text contains text now.
func htmlPreviewSafeHas(s *vr.Session, text string) bool {
	m, ok := s.Look(htmlPreviewSafeBody)
	return ok && strings.Contains(m.Text, text)
}

// htmlPreviewDraftHas says whether the open rich draft's text contains text now.
func htmlPreviewDraftHas(s *vr.Session, text string) bool {
	m, ok := s.Look(htmlPreviewDraft)
	return ok && strings.Contains(m.Text, text)
}

// htmlPreviewInspector is the inspector token when the one marked element is the Interactive frame, else "".
func htmlPreviewInspector(s *vr.Session) string {
	if s.Count(htmlPreviewInspectorToken) != 1 {
		return ""
	}
	return s.Attr(htmlPreviewInteractiveFrame, "data-vr-inspector-token")
}

// htmlPreviewSetInteractive moves the scripts switch with a click and waits for the matching frame.
func htmlPreviewSetInteractive(s *vr.Session, interactive bool) {
	s.T.Helper()
	want, shown, hidden, name := "false", vr.SafeFrame, htmlPreviewInteractiveFrame, "Safe"
	if interactive {
		want, shown, hidden, name = "true", htmlPreviewInteractiveFrame, vr.SafeFrame, "Interactive"
	}
	if s.Attr(htmlPreviewScriptsSwitch, "aria-checked") != want {
		s.ClickUntil("scripts switch click", htmlPreviewScriptsSwitch, 8*time.Second, func() bool {
			return s.Attr(htmlPreviewScriptsSwitch, "aria-checked") == want
		})
	}
	s.Eventually(name+" frame replaces the other", 60*time.Second, func() bool {
		return s.Exists(shown) && !s.Exists(hidden)
	})
}

// htmlPreviewOpenFind opens the Find bar unless it is already open.
func htmlPreviewOpenFind(s *vr.Session) {
	s.T.Helper()
	if !s.Exists(vr.FindBar) {
		s.OpenFind()
	}
}

// htmlPreviewFindIs types query into Find and waits until the status reads want exactly.
func htmlPreviewFindIs(s *vr.Session, query, want string) {
	s.T.Helper()
	s.SetField(vr.FindInput, query)
	s.Eventually("Find status for "+query+" is "+want, 30*time.Second, func() bool {
		m, _ := s.Look(vr.FindState)
		return m.Text == want
	})
}

// htmlPreviewFindOne types query into Find and waits until the status reads "Match 1 of N".
func htmlPreviewFindOne(s *vr.Session, query string) {
	s.T.Helper()
	s.SetField(vr.FindInput, query)
	s.Eventually("Find status for "+query+" is Match 1 of N", 30*time.Second, func() bool {
		m, _ := s.Look(vr.FindState)
		return htmlPreviewOne.MatchString(m.Text)
	})
}

func htmlPreviewCloseFind(s *vr.Session) {
	s.T.Helper()
	for range 3 {
		s.Try("key", map[string]any{"key": "escape"})
		if s.Within(5*time.Second, func() bool { return !s.Exists(vr.FindBar) }) {
			return
		}
	}
	s.T.Fatal("Escape closes the Find bar: bar still open")
}

// htmlPreviewClickUntil clicks target count times (2 is a double-click) until done holds, three attempts at most.
func htmlPreviewClickUntil(s *vr.Session, what string, target vr.Locator, count int, done func() bool) {
	s.T.Helper()
	for range 3 {
		s.ClickTimes(target, count)
		if s.Within(8*time.Second, done) {
			return
		}
	}
	s.T.Fatalf("%s: state never reached after three attempts", what)
}

// htmlPreviewWaitDisk polls path until its text contains needle, and returns the text last read.
func htmlPreviewWaitDisk(s *vr.Session, path, needle string, limit time.Duration) (string, bool) {
	var text string
	ok := s.Within(limit, func() bool {
		b, err := os.ReadFile(path)
		text = string(b)
		return err == nil && strings.Contains(text, needle)
	})
	return text, ok
}

// TestHTMLModesRenderRunScriptsOnlyWhenInteractive: the Interactive frame runs the page script, the Safe
// frame shows the same page without running it, and the switch moves both ways.
//
// Not covered, as in the Rust journey before:
//   - from the Rust file header, the checks that belonged to deleted journeys: exact-byte save checks through
//     window.__viewrightQaText; the observer checks in the Interactive frame (live CSS update, authored
//     viewport meta, inline-handler click count, meta refresh, parent isolation, remote http script,
//     development-server notice); the runtime block refusal toast and block-edit planning; a link click
//     inside the Interactive frame; the muted-media check (#394).
func TestHTMLModesRenderRunScriptsOnlyWhenInteractive(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := htmlPreviewOpen(s, htmlPreviewSamplePages)

		s.Eventually("switch reads Interactive on open", 30*time.Second, func() bool {
			return s.Attr(htmlPreviewScriptsSwitch, "aria-checked") == "true"
		})
		htmlPreviewOpenFind(s)
		htmlPreviewFindOne(s, "script ran marker")
		htmlPreviewFindIs(s, "script not run", "No matches")
		htmlPreviewCloseFind(s)

		sandbox := s.Attr(htmlPreviewInteractiveFrame, "sandbox")
		tokens := strings.Fields(sandbox)
		s.Require(len(tokens) == 1 && tokens[0] == "allow-scripts", "Interactive HTML frame isolation: sandbox is %q, not a scripts-only sandbox", sandbox)
		// The door answers frame_unreadable when the page gets no contentDocument from the frame.
		// right-ctl wraps door errors under code qa_session with message withheld, so confirm the
		// frame itself exists and reading inside it is refused.
		s.Require(s.Exists(htmlPreviewInteractiveFrame), "Interactive HTML frame exists")
		_, err := s.Find(vr.Locator{Selector: "body", Frame: htmlPreviewInteractiveFrame})
		s.Require(err != nil, "Interactive HTML frame isolation: the app's page read the frame's document without refusal")

		var first string
		s.Eventually("only active Interactive HTML offers inspection", 10*time.Second, func() bool {
			first = htmlPreviewInspector(s)
			return first != ""
		})

		htmlPreviewSetInteractive(s, false)
		s.Eventually("Safe frame renders the page", 60*time.Second, func() bool {
			return htmlPreviewSafeHas(s, "Static paragraph alpha")
		})
		s.Eventually("Safe frame keeps the unscripted text", 10*time.Second, func() bool {
			return htmlPreviewSafeHas(s, "script not run")
		})
		s.Require(!htmlPreviewSafeHas(s, "script ran marker"), "Safe frame must not run page scripts: marker present")
		s.Require(s.Count(htmlPreviewInspectorToken) == 0, "Safe mode offers no HTML inspector: an inspector registration is exposed")

		htmlPreviewSetInteractive(s, true)
		var next string
		s.Eventually("restored Interactive HTML offers inspection", 10*time.Second, func() bool {
			next = htmlPreviewInspector(s)
			return next != ""
		})
		s.Require(next != first, "restored Interactive frame owns a fresh registration: previous registration reused")
		htmlPreviewOpenFind(s)
		htmlPreviewFindOne(s, "script ran marker")

		s.Unchanged(page, []byte(htmlPreviewPageHTML))
	})
}

// TestHTMLFindWorksInBothModes: Find reports matches and "No matches" in Interactive and Safe.
func TestHTMLFindWorksInBothModes(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := htmlPreviewOpen(s, htmlPreviewSamplePages)

		htmlPreviewOpenFind(s)
		htmlPreviewFindIs(s, "Static paragraph alpha", "Match 1 of 1")
		htmlPreviewFindIs(s, "no-such-text-zzz", "No matches")
		htmlPreviewCloseFind(s)

		htmlPreviewSetInteractive(s, false)
		s.Eventually("Safe frame renders the page", 60*time.Second, func() bool {
			return htmlPreviewSafeHas(s, "Static paragraph alpha")
		})
		htmlPreviewOpenFind(s)
		htmlPreviewFindIs(s, "Static paragraph alpha", "Match 1 of 1")
		htmlPreviewFindIs(s, "no-such-text-zzz", "No matches")

		s.Unchanged(page, []byte(htmlPreviewPageHTML))
	})
}

// TestHTMLLocalLinkOpensInApp: a click on a link to another local HTML file, in Safe mode, shows that page.
func TestHTMLLocalLinkOpensInApp(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		initialTabs := s.Count("[data-vr-tab-path]")
		htmlPreviewOpen(s, htmlPreviewSamplePages)

		htmlPreviewSetInteractive(s, false)
		s.Eventually("Safe frame shows page one", 60*time.Second, func() bool {
			return htmlPreviewSafeHas(s, "Journey page one")
		})
		htmlPreviewClickUntil(s, "linked page shown in the preview", vr.Locator{Selector: "a", Frame: vr.SafeFrame}, 1, func() bool {
			return htmlPreviewSafeHas(s, "Journey page two")
		})

		s.Require(!htmlPreviewSafeHas(s, "Journey page one"), "page one replaced by page two: page one text still shown")
		alerts := s.Count(`[role="alert"]`)
		s.Require(alerts == 0, "no alert after the link opens: %d alert(s)", alerts)

		var tabs []string
		for _, m := range s.All("[data-vr-tab-path]") {
			tabs = append(tabs, strings.ReplaceAll(m.Attrs["data-vr-tab-path"], `\`, "/"))
		}
		// The link opens inside the same tab, which keeps the path of the file it was opened for.
		s.Require(len(tabs) == initialTabs+1 && strings.HasSuffix(tabs[len(tabs)-1], "/docs/page.html"),
			"tabs after the link opens: got %q, want %d initial + page.html", tabs, initialTabs)
	})
}

// TestHTMLLocalLinkKeepsRichDraft (#366): a typed rich draft is kept in page.html when a local link is followed.
func TestHTMLLocalLinkKeepsRichDraft(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := htmlPreviewOpen(s, map[string][]byte{
			"page.html":  []byte(htmlPreviewEditHTML),
			"other.html": []byte(htmlPreviewOtherHTML),
		})
		other := filepath.Join(filepath.Dir(page), "other.html")

		htmlPreviewSetInteractive(s, false)
		s.Eventually("Safe frame shows the paragraph", 60*time.Second, func() bool {
			return htmlPreviewSafeHas(s, "Draft target paragraph")
		})

		s.StartEditing()
		for range 3 {
			s.DoubleClickStart(vr.Locator{Selector: "#para", Frame: vr.SafeFrame})
			if s.Within(8*time.Second, func() bool { return s.Exists(htmlPreviewDraft) }) {
				break
			}
		}
		s.Require(s.Exists(htmlPreviewDraft), "rich draft opens on #para")
		s.Type(htmlPreviewEditMarker)
		s.Eventually("the draft shows the typed text", 15*time.Second, func() bool {
			return htmlPreviewDraftHas(s, htmlPreviewEditMarker)
		})
		s.Require(!strings.Contains(string(s.Read(page)), htmlPreviewEditMarker), "draft not on disk before the link")

		htmlPreviewClickUntil(s, "the link", vr.Locator{Selector: "a", Frame: vr.SafeFrame}, 1, func() bool {
			return htmlPreviewSafeHas(s, "Journey page two")
		})

		text, ok := htmlPreviewWaitDisk(s, page, htmlPreviewEditMarker, 10*time.Second)
		if !ok {
			s.T.Log("marker not on disk right after the link; saving with the shortcut")
			s.Key(vr.Mod() + "+s")
			text, ok = htmlPreviewWaitDisk(s, page, htmlPreviewEditMarker, 30*time.Second)
		}
		s.Require(ok, "the typed edit is kept in page.html (not discarded): marker never reached the file")
		s.Require(strings.Contains(text, `href="other.html"`) && strings.Contains(text, "Edit journey"), "the rest of page.html is intact: %s", text)
		s.Unchanged(other, []byte(htmlPreviewOtherHTML))
	})
}

// TestHTMLRelativeAssetsResolveInSafeFrame (#220): a relative stylesheet applies and a relative image decodes in Safe mode.
func TestHTMLRelativeAssetsResolveInSafeFrame(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := htmlPreviewOpen(s, map[string][]byte{
			"page.html": []byte(htmlPreviewAssetHTML),
			"style.css": []byte(htmlPreviewStyleCSS),
			"pic.png":   htmlPreviewPicPNG,
		})

		htmlPreviewSetInteractive(s, false)
		s.Eventually("Safe frame shows the page", 60*time.Second, func() bool {
			return htmlPreviewSafeHas(s, "Relative asset page")
		})
		styled := vr.Locator{Selector: "#styled", Frame: vr.SafeFrame, Styles: []string{"color", "font-size"}}
		s.Eventually("relative stylesheet applied in the Safe frame", 30*time.Second, func() bool {
			m, ok := s.Look(styled)
			return ok && m.Style["color"] == "rgb(12, 34, 56)" && m.Style["font-size"] == "33px"
		})
		s.Eventually("relative image decoded (naturalWidth > 0)", 30*time.Second, func() bool {
			m, ok := s.Look(vr.Locator{Selector: "#pic", Frame: vr.SafeFrame})
			return ok && m.Image != nil && m.Image.Complete && m.Image.NaturalWidth > 0
		})

		s.Unchanged(page, []byte(htmlPreviewAssetHTML))
	})
}

// TestHTMLDoubleClickEditsWhileScriptsRun: a page opens with scripts on, and a double-click on its text
// edits it. A page with its own Content-Security-Policy ignored the double-click without a word.
func TestHTMLDoubleClickEditsWhileScriptsRun(t *testing.T) {
	const body = `<style>body{margin:0}#para{margin:0;font:40px/80px sans-serif}</style></head><body><p id="para">Draft target paragraph</p></body></html>`
	const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		for _, head := range []string{"", policy} {
			s.ResetWorkspace()
			page := htmlPreviewOpen(s, map[string][]byte{"page.html": []byte("<!doctype html><html><head>" + head + body)})
			s.StartEditing()
			opened := false
			for range 3 {
				// The page is a closed frame to the tester, so the click goes by place: the first line's first word.
				frame := s.One(htmlPreviewInteractiveFrame).Box
				s.ClickAt(frame.X+40, frame.Y+40, 2)
				if opened = s.Within(8*time.Second, func() bool { return s.Exists(htmlPreviewDraft) }); opened {
					break
				}
			}
			s.Require(opened, "a double-click opens the text for editing (own policy %q)", head)
			s.Type(htmlPreviewEditMarker)
			s.Eventually("the draft shows the typed text", 15*time.Second, func() bool {
				return htmlPreviewDraftHas(s, htmlPreviewEditMarker)
			})
			s.Click(`[data-vr-edit-toggle="done"]`)
			// Done goes back to the running page, which takes the draft's whole frame away.
			s.Eventually("Done closes the draft", 15*time.Second, func() bool { return !s.Exists(htmlPreviewDraft) })
			s.Key(vr.Mod() + "+s")
			text, ok := htmlPreviewWaitDisk(s, page, htmlPreviewEditMarker, 30*time.Second)
			s.Require(ok, "the typed text reaches the file (own policy %q)", head)
			s.Require(strings.Contains(text, head), "the page's own policy is kept: %s", text)
		}
	})
}
