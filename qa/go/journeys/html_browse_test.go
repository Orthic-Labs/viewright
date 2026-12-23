package journeys

import (
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	htmlBrowseInteractiveFrame = `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	htmlBrowseScriptsSwitch    = `button[role="switch"][aria-label^="Scripts o"]`
)

var htmlBrowseOne = regexp.MustCompile(`^Match 1 of [1-9][0-9]*$`)

const htmlBrowseStyleCSS = "#styled { color: rgb(12, 34, 56); font-size: 33px; }\n"

const htmlBrowseCheckHTML = `<!doctype html><html><head><title>Subresources</title><link rel="stylesheet" href="style.css"></head><body><main><h1 id="styled">Subresource page</h1><img id="pic" src="pic.png" alt="pic"><p id="out">checking</p></main>
<script>
window.addEventListener('load', function () {
  var h = document.getElementById('styled');
  var s = getComputedStyle(h);
  var img = document.getElementById('pic');
  var ok = s.color === 'rgb(12, 34, 56)' && s.fontSize === '33px' && img.complete && img.naturalWidth > 0;
  document.getElementById('out').textContent = 'CHECK-' + (ok ? 'OK' : 'FAIL') + '-220';
});
</script></body></html>`

// A valid 1x1 PNG.
var htmlBrowsePicPNG = []byte{
	0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
	0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
	0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0xF8, 0xFF, 0xFF, 0xFF,
	0x7F, 0x00, 0x09, 0xFB, 0x03, 0xFD, 0x2A, 0x86, 0xE3, 0x8A, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
	0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
}

const htmlBrowseOneHTML = `<!doctype html><html><head><title>Browse one</title></head><body><main><h1>Browse page one</h1><p>Static paragraph alpha</p><a href="other.html">Go to the second page</a></main></body></html>`

const htmlBrowseTwoHTML = `<!doctype html><html><head><title>Browse two</title></head><body><main><h1>Browse page two</h1><p>Second page body</p></main></body></html>`

// htmlBrowseOpen writes files into docs/, opens docs/page.html and waits for the Interactive frame.
func htmlBrowseOpen(s *vr.Session, files map[string][]byte) string {
	s.T.Helper()
	for name, body := range files {
		s.Write("docs/"+name, body)
	}
	page := filepath.Join(s.Dir, "docs", "page.html")
	s.OpenFile(page)
	s.WaitActiveTab("/docs/page.html", 90*time.Second)
	s.WaitFor(htmlBrowseInteractiveFrame, "present", 60*time.Second)
	return page
}

// htmlBrowseSafeHas says whether the Safe frame's page text contains text now.
func htmlBrowseSafeHas(s *vr.Session, text string) bool {
	m, ok := s.Look(vr.Locator{Selector: "body", Frame: vr.SafeFrame})
	return ok && strings.Contains(m.Text, text)
}

// htmlBrowseSetSafe moves the scripts switch to Safe and waits for the Safe frame to replace the Interactive one.
func htmlBrowseSetSafe(s *vr.Session) {
	s.T.Helper()
	if s.Attr(htmlBrowseScriptsSwitch, "aria-checked") != "false" {
		s.ClickUntil("scripts switch click", htmlBrowseScriptsSwitch, 8*time.Second, func() bool {
			return s.Attr(htmlBrowseScriptsSwitch, "aria-checked") == "false"
		})
	}
	s.Eventually("Safe frame replaces the Interactive frame", 30*time.Second, func() bool {
		return s.Exists(vr.SafeFrame) && !s.Exists(htmlBrowseInteractiveFrame)
	})
}

// htmlBrowseOpenFind opens the Find bar unless it is already open.
func htmlBrowseOpenFind(s *vr.Session) {
	s.T.Helper()
	if !s.Exists(vr.FindBar) {
		s.OpenFind()
	}
}

// htmlBrowseFindOne types query into Find and waits until the status reads "Match 1 of N".
func htmlBrowseFindOne(s *vr.Session, query string) {
	s.T.Helper()
	s.SetField(vr.FindInput, query)
	s.Eventually("Find status for "+query+" is Match 1 of N", 30*time.Second, func() bool {
		m, _ := s.Look(vr.FindState)
		return htmlBrowseOne.MatchString(m.Text)
	})
}

// htmlBrowseFindIs types query into Find and waits until the status reads want exactly.
func htmlBrowseFindIs(s *vr.Session, query, want string) {
	s.T.Helper()
	s.SetField(vr.FindInput, query)
	s.Eventually("Find status for "+query+" is "+want, 30*time.Second, func() bool {
		m, _ := s.Look(vr.FindState)
		return m.Text == want
	})
}

func htmlBrowseCloseFind(s *vr.Session) {
	s.T.Helper()
	for range 3 {
		s.Try("key", map[string]any{"key": "escape"})
		if s.Within(5*time.Second, func() bool { return !s.Exists(vr.FindBar) }) {
			return
		}
	}
	s.T.Fatal("Escape closes the Find bar: bar still open")
}

// TestHTMLInteractiveSubresourcesRenderWithoutFallback (#220): a relative stylesheet and image load in the
// Interactive frame; the page's own check, read through Find, reports CHECK-OK-220.
//
// Not covered here, still in Rust (file header): remote assets staying blocked (needs a local server, which
// no existing journey starts); the native Mac context menu and the DevTools window (not readable through the
// driver).
func TestHTMLInteractiveSubresourcesRenderWithoutFallback(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := htmlBrowseOpen(s, map[string][]byte{
			"page.html": []byte(htmlBrowseCheckHTML),
			"style.css": []byte(htmlBrowseStyleCSS),
			"pic.png":   htmlBrowsePicPNG,
		})

		htmlBrowseOpenFind(s)
		htmlBrowseFindOne(s, "CHECK-OK-220")
		s.Unchanged(page, []byte(htmlBrowseCheckHTML))
		htmlBrowseCloseFind(s)
	})
}

// TestHTMLFindSpansDocumentSwitch (#232): Find follows a document switch made by a real link click in Safe mode.
func TestHTMLFindSpansDocumentSwitch(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := htmlBrowseOpen(s, map[string][]byte{
			"page.html":  []byte(htmlBrowseOneHTML),
			"other.html": []byte(htmlBrowseTwoHTML),
		})

		htmlBrowseSetSafe(s)
		s.Eventually("Safe frame shows page one", 60*time.Second, func() bool {
			return htmlBrowseSafeHas(s, "Static paragraph alpha")
		})
		htmlBrowseOpenFind(s)
		htmlBrowseFindOne(s, "Static paragraph alpha")

		opened := false
		for range 3 {
			s.Click(vr.Locator{Selector: "a", Frame: vr.SafeFrame})
			if s.Within(8*time.Second, func() bool { return htmlBrowseSafeHas(s, "Second page body") }) {
				opened = true
				break
			}
		}
		s.Require(opened, "page two shown after the link: three clicks, no navigation")

		// The Find bar may close with the old page; reopen it (no-op when still open).
		htmlBrowseOpenFind(s)
		htmlBrowseFindOne(s, "Second page body")
		htmlBrowseFindIs(s, "Static paragraph alpha", "No matches")

		s.Unchanged(page, []byte(htmlBrowseOneHTML))
		htmlBrowseCloseFind(s)
	})
}
