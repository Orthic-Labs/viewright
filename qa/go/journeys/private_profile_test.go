package journeys

import (
	"path/filepath"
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
		sidebarTabsFind(s, sidebarTabsRowScope, "data-vr-tree-path", "/docs/a.md")
		own := strings.ToLower(sidebarTabsSlash(filepath.Dir(s.Dir)))
		for _, row := range s.All(`[role="tree"][aria-label="Locations"] [role="treeitem"]`) {
			if path := strings.ToLower(sidebarTabsSlash(row.Attrs["data-vr-tree-path"])); path != own && !strings.HasPrefix(path, own+"/") {
				s.T.Errorf("the sidebar lists a folder that is not the run's own")
			}
		}

		// The page records its errors from the first time it is asked.
		s.PageErrors()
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
