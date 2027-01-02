package journeys

import (
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

// A journey runs on the owner's computer. Its private profile must not list the owner's folders or
// drives, and "Open file…" must be refused before a system file picker can show them.
func TestPrivateProfileNeverShowsTheOwnersFolders(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		sidebarTabsStart(s)
		// Recent holds the file just opened, so the sidebar has loaded when its row is there.
		sidebarTabsFind(s, sidebarTabsRowScope, "data-vr-tree-path", "/docs/a.md")
		s.Eventually("the sidebar says there are no locations", 20*time.Second, func() bool {
			return s.Exists(vr.Locator{Text: "No locations"})
		})
		s.Never("a location is listed", time.Second, func() bool {
			return s.Exists(`[role="tree"][aria-label="Locations"]`)
		})

		s.ClickUntil("Open file… button", `aside [aria-label="Open file…"]`, 8*time.Second, func() bool {
			for _, e := range s.PageErrors() {
				if strings.Contains(e.Message, "native file pickers are unavailable in private QA") {
					return true
				}
			}
			return false
		})
	})
}
