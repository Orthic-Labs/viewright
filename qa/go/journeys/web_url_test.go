package journeys

import (
	"encoding/json"
	"regexp"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	webURLInteractiveFrame = `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	webURLMarker           = "LINK-SEEN-391"
	webURLProbeTarget      = "http://127.0.0.1:9/vr-qa-probe"
)

var webURLOne = regexp.MustCompile(`^Match 1 of [1-9][0-9]*$`)

// The link sits at a fixed place in the frame (position fixed, 40px/120px, 200x40). The marker is
// assembled by the page's own script, so the source never holds it.
const webURLLinkHTML = `<!doctype html><html><head><title>Web link</title></head><body><main><h1>Web link page</h1><p id="out">waiting</p><a id="ext" href="http://127.0.0.1:9/vr-qa-probe" style="position:fixed;left:40px;top:120px;display:block;width:200px;height:40px">External probe link</a></main>
<script>
document.getElementById('ext').addEventListener('click', function () {
  document.getElementById('out').textContent = 'LINK-' + 'SEEN-391';
});
</script></body></html>`

// webURLStatusOne says whether the Find status reads "Match 1 of N" now.
func webURLStatusOne(s *vr.Session) bool {
	m, _ := s.Look(vr.FindState)
	return webURLOne.MatchString(m.Text)
}

// webURLFindOne types query into Find and waits until the status reads "Match 1 of N".
func webURLFindOne(s *vr.Session, query string) {
	s.T.Helper()
	s.SetField(vr.FindInput, query)
	s.Eventually("Find status for "+query+" is Match 1 of N", 30*time.Second, func() bool {
		return webURLStatusOne(s)
	})
}

// webURLOpenFind opens the Find bar unless it is already open.
func webURLOpenFind(s *vr.Session) {
	s.T.Helper()
	if !s.Exists(vr.FindBar) {
		s.OpenFind()
	}
}

func webURLCloseFind(s *vr.Session) {
	s.T.Helper()
	for range 3 {
		s.Try("key", map[string]any{"key": "escape"})
		if s.Within(5*time.Second, func() bool { return !s.Exists(vr.FindBar) }) {
			return
		}
	}
	s.T.Fatal("Escape closes the Find bar: bar still open")
}

// TestHTMLWebLinkDoesNotNavigateAppWindow (#391): a web link in an opened HTML document does not navigate the
// app window. The page's own click listener writes the marker, so the check proves the click reached the link.
//
// Not covered, as in the Rust journey before: the installed web address live preview (#343), which needs a
// served page and no existing journey starts one; the lifecycle and script hardening of the external address
// window.
//
// The link is clicked at 140 px right and 140 px down from the Interactive frame's top-left corner. The Rust
// journey also required that point to be inside the window's height; that bound is not read here, because a
// click outside the window cannot write the marker and the marker check fails the journey.
func TestHTMLWebLinkDoesNotNavigateAppWindow(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		page := s.Write("docs/ext.html", []byte(webURLLinkHTML))
		s.OpenFile(page)
		s.WaitActiveTab("/docs/ext.html", 90*time.Second)
		s.WaitFor(webURLInteractiveFrame, "present", 60*time.Second)

		webURLOpenFind(s)
		s.SetField(vr.FindInput, webURLMarker)
		clicked := false
		for range 3 {
			var frame vr.Box
			s.Eventually("the Interactive frame is at least 260 by 180 px", 20*time.Second, func() bool {
				m, ok := s.Look(webURLInteractiveFrame)
				frame = m.Box
				return ok && frame.Width >= 260 && frame.Height >= 180
			})
			s.ClickAt(frame.X+140, frame.Y+140, 1)
			s.SetField(vr.FindInput, webURLMarker)
			if s.Within(8*time.Second, func() bool { return webURLStatusOne(s) }) {
				clicked = true
				break
			}
		}
		s.Require(clicked, "the click reached the web link: LINK-SEEN-391 never appeared after three clicks")

		var targets []string
		s.Eventually("external opener recorded the probe link without launching a browser", 15*time.Second, func() bool {
			var reply struct {
				Targets []string `json:"targets"`
			}
			if err := json.Unmarshal(s.Command("viewright.opened_externals"), &reply); err != nil {
				return false
			}
			targets = reply.Targets
			return len(targets) > 0
		})
		s.Require(len(targets) == 1 && targets[0] == webURLProbeTarget, "expected exactly 1 recorded external open [%q], got %q", webURLProbeTarget, targets)

		webURLOpenFind(s)
		webURLFindOne(s, "Web link page")

		active := strings.ReplaceAll(s.Attr(vr.ActiveTab, "data-vr-tab-path"), `\`, "/")
		s.Require(strings.HasSuffix(active, "/docs/ext.html"), "ext.html still the active tab: active tab is %q", active)
		alerts := s.Count(`[role="alert"]`)
		s.Require(alerts == 0, "no alert after the web link: %d alert(s)", alerts)

		s.Unchanged(page, []byte(webURLLinkHTML))
		webURLCloseFind(s)
	})
}
