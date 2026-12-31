package journeys

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	shellTreeScope  = `aside [role="treeitem"]`
	shellTabScope   = `[role="tablist"] [data-vr-tab-path]`
	shellCollapse   = `aside[data-vr-sidebar="expanded"] button[aria-label="Collapse sidebar"]`
	shellRail       = `aside[data-vr-sidebar="rail"]`
	shellShowSide   = `header button[aria-label^="Show sidebar"]`
	shellExpanded   = `aside[data-vr-sidebar="expanded"]`
	shellLeadSpacer = `.vr-tabstrip-lead-lights`
	shellBigFiles   = 5000
	shellProbes     = 10
	shellProbeGap   = 300 * time.Millisecond
	shellProbeLimit = 2 * time.Second
	shellLightsTol  = 0.5
)

// shellSlash is a page path with "/" separators.
func shellSlash(path string) string { return strings.ReplaceAll(path, `\`, "/") }

// shellLocate is the element of scope whose attribute attr, with "/" separators, ends with suffix,
// if it is there within limit. The selector names the file's base name, so the door's list stays short.
func shellLocate(s *vr.Session, limit time.Duration, scope, attr, suffix string) (vr.Locator, bool) {
	s.T.Helper()
	base := suffix[strings.LastIndex(suffix, "/")+1:]
	selector := fmt.Sprintf(`%s[%s$="%s"]`, scope, attr, base)
	var found vr.Locator
	ok := s.Within(limit, func() bool {
		for i, m := range s.All(selector) {
			if strings.HasSuffix(shellSlash(m.Attrs[attr]), suffix) {
				found = vr.Locator{Selector: selector, Nth: i}
				return true
			}
		}
		return false
	})
	return found, ok
}

// shellFind is shellLocate within 20 s; the journey fails when the element never comes.
func shellFind(s *vr.Session, scope, attr, suffix string) vr.Locator {
	s.T.Helper()
	loc, ok := shellLocate(s, 20*time.Second, scope, attr, suffix)
	if !ok {
		s.T.Fatalf("no %s ends %q within 20s", attr, suffix)
	}
	return loc
}

// shellExpandSidebar shows the sidebar when the owner's copy left it collapsed, as a person does. The
// journeys below start from an expanded sidebar, as the Rust journeys do on a fresh home.
func shellExpandSidebar(s *vr.Session) {
	s.T.Helper()
	s.Eventually("the sidebar is shown, expanded or as the rail", 20*time.Second, func() bool {
		return s.Exists(shellRail) || s.Exists(shellExpanded)
	})
	if !s.Exists(shellRail) {
		return
	}
	s.ClickUntil("Show sidebar button", shellShowSide, 8*time.Second, func() bool { return s.Exists(shellExpanded) })
}

// shellActiveEnds says whether the selected tab's path ends with suffix.
func shellActiveEnds(s *vr.Session, suffix string) bool {
	return strings.HasSuffix(shellSlash(s.Attr(vr.ActiveTab, "data-vr-tab-path")), suffix)
}

// shellSelect clicks the element of scope whose attr ends with suffix, up to three times, until its
// tab is the selected one. A tab that is selected already is not clicked.
func shellSelect(s *vr.Session, what, scope, attr, suffix string) {
	s.T.Helper()
	loc := shellFind(s, scope, attr, suffix)
	done := func() bool { return shellActiveEnds(s, suffix) }
	if !done() {
		s.ClickUntil(what, loc, 8*time.Second, done)
	}
}

// shellTabPaths is the strip's tab paths, "/" separated, in strip order.
func shellTabPaths(s *vr.Session) []string {
	var out []string
	for _, m := range s.All(shellTabScope) {
		out = append(out, shellSlash(m.Attrs["data-vr-tab-path"]))
	}
	return out
}

// shellFrame is one native window button's frame, in its superview's coordinates (points).
type shellFrame struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// shellButtons reads the close, minimise and zoom button frames from the door.
func shellButtons(s *vr.Session) []shellFrame {
	s.T.Helper()
	var r struct {
		Buttons []shellFrame `json:"buttons"`
	}
	if err := json.Unmarshal(productCommand(s, "viewright.window_buttons"), &r); err != nil {
		s.T.Fatalf("viewright.window_buttons reply: %v", err)
	}
	if len(r.Buttons) != 3 {
		s.T.Fatalf("viewright.window_buttons: %d buttons, want 3", len(r.Buttons))
	}
	return r.Buttons
}

// shellLightsAt says whether each button is dx points right of base, with y, width and height unchanged.
func shellLightsAt(base, now []shellFrame, dx float64) bool {
	for i := range base {
		b, n := base[i], now[i]
		if !vr.Near(n.X-b.X, dx, shellLightsTol) || !vr.Near(n.Y, b.Y, shellLightsTol) ||
			!vr.Near(n.Width, b.Width, shellLightsTol) || !vr.Near(n.Height, b.Height, shellLightsTol) {
			return false
		}
	}
	return true
}

// shellLightsCentred checks that the window buttons lie halfway down the title bar. The window toolkit makes the
// buttons' view as high as a button plus the configured inset, at the window's top; a button's y counts from the
// view's bottom.
func shellLightsCentred(s *vr.Session, button shellFrame) {
	s.T.Helper()
	raw, err := os.ReadFile(s.RepoFile("src-tauri/tauri.macos.conf.json"))
	if err != nil {
		s.T.Fatal(err)
	}
	var conf struct {
		App struct {
			Windows []struct {
				Inset struct {
					Y float64 `json:"y"`
				} `json:"trafficLightPosition"`
			} `json:"windows"`
		} `json:"app"`
	}
	if err := json.Unmarshal(raw, &conf); err != nil || len(conf.App.Windows) == 0 {
		s.T.Fatalf("read the window button inset: %v", err)
	}
	centre := conf.App.Windows[0].Inset.Y + button.Height - button.Y - button.Height/2
	bar := s.One("[data-vr-sidebar-titlebar]").Box
	s.Require(vr.Near(centre, bar.Y+bar.Height/2, 1), "window buttons are centred in the title bar: centre %.2f, bar %.2f high", centre, bar.Height)
}

// shellTrafficLights checks that the macOS window buttons stay where they are when the sidebar
// collapses and expands, while the tab strip makes room with its lead spacer.
func shellTrafficLights(s *vr.Session) {
	s.T.Helper()
	base := shellButtons(s)
	for _, b := range base {
		if b.Width <= 0 || b.Height <= 0 {
			s.T.Fatalf("buttons have no size, so the hidden window is not laid out: %+v", base)
		}
	}
	shellExpandSidebar(s)
	shellLightsCentred(s, base[0])
	s.ClickUntil("Collapse sidebar button", shellCollapse, 8*time.Second, func() bool { return s.Exists(shellRail) })
	s.WaitFor(shellLeadSpacer, "present", 10*time.Second)
	s.Eventually("window buttons stay in place when the sidebar collapses", 10*time.Second, func() bool {
		return shellLightsAt(base, shellButtons(s), 0)
	})
	s.ClickUntil("Show sidebar button", shellShowSide, 8*time.Second, func() bool { return s.Exists(shellExpanded) })
	s.WaitFor(shellLeadSpacer, "absent", 10*time.Second)
	s.Eventually("window buttons return to baseline when the sidebar expands", 10*time.Second, func() bool {
		return shellLightsAt(base, shellButtons(s), 0)
	})
}

// shellPasted is what viewright-dev answers about a private pasteboard.
type shellPasted struct {
	Kind    string   `json:"kind"`
	Paths   []string `json:"paths"`
	Path    string   `json:"path"`
	Staged  string   `json:"staged"`
	Refused string   `json:"refused"`
}

func shellBoard(s *vr.Session, command string, args map[string]any) shellPasted {
	s.T.Helper()
	raw, err := json.Marshal(args)
	if err != nil {
		s.T.Fatal(err)
	}
	var reply shellPasted
	if err := json.Unmarshal(s.Command(command, string(raw)), &reply); err != nil {
		s.T.Fatalf("%s reply: %v", command, err)
	}
	return reply
}

// shellPrivatePaste reads private named pasteboards through the function the production paste uses:
// a file, an image, an empty board, and the system pasteboard names refused. The person's clipboard is
// never read or written.
func shellPrivatePaste(s *vr.Session) {
	s.T.Helper()
	board := func(tag string) string { return fmt.Sprintf("viewright-paste-qa-%d-%s", os.Getpid(), tag) }
	stage := func(args map[string]any) {
		s.T.Helper()
		got := shellBoard(s, "viewright.stage_board", args)
		s.Require(got.Staged == args["board"] && got.Refused == "", "stage on a private board: got %+v", got)
	}
	paste := func(name string) shellPasted {
		s.T.Helper()
		return shellBoard(s, "viewright.read_staged_board", map[string]any{"board": name})
	}

	file := s.Write("docs/pasted-from-board.txt", []byte("pasted body\n"))
	stage(map[string]any{"board": board("files"), "file": file})
	got := paste(board("files"))
	s.Require(got.Kind == "files" && len(got.Paths) == 1, "private board paste yields the staged file: got %+v", got)
	pasted, err := filepath.EvalSymlinks(got.Paths[0])
	if err != nil {
		s.T.Fatalf("the pasted path: %v", err)
	}
	s.Require(pasted == file, "private board paste yields the staged file: expected %s, got %s", file, pasted)

	stage(map[string]any{"board": board("image"), "image": true})
	got = paste(board("image"))
	s.Require(got.Kind == "image" && got.Path != "", "private board paste yields a temp PNG: got %+v", got)
	png, err := os.ReadFile(got.Path)
	if err != nil {
		s.T.Fatalf("the pasted image: %v", err)
	}
	s.Require(strings.HasPrefix(string(png), "\x89PNG"), "private board paste yields a temp PNG: %s is no PNG", got.Path)

	got = paste(board("empty"))
	s.Require(got.Kind == "none" && got.Refused == "", "an empty private board pastes nothing: got %+v", got)

	for _, alias := range []string{"Apple CFPasteboard general", "apple cfpasteboard drag", ""} {
		got = paste(alias)
		s.Require(got.Kind == "" && strings.HasPrefix(got.Refused, "paste_from_board refused"),
			"system pasteboard names are refused: %q got %+v", alias, got)
		got = shellBoard(s, "viewright.stage_board", map[string]any{"board": alias, "image": true})
		s.Require(got.Staged == "" && strings.HasPrefix(got.Refused, "stage_board "),
			"staging refuses system pasteboard names: %q got %+v", alias, got)
	}
}

// shellWindowCommands checks the shell's maximise command, sent twice, and that the core minimise
// command is refused.
func shellWindowCommands(s *vr.Session) {
	s.T.Helper()
	var r struct {
		ToggleMaximize []string `json:"toggleMaximize"`
		CoreMinimize   string   `json:"coreMinimize"`
	}
	if err := json.Unmarshal(productCommand(s, "viewright.window_commands"), &r); err != nil {
		s.T.Fatalf("viewright.window_commands reply: %v", err)
	}
	s.Require(len(r.ToggleMaximize) == 2 && r.ToggleMaximize[0] == "ok" && r.ToggleMaximize[1] == "ok",
		"toggle-maximize sent twice: want [ok ok], got %q", r.ToggleMaximize)
	s.Require(strings.HasPrefix(r.CoreMinimize, "refused:"), "the core window minimize grant is gone: %q", r.CoreMinimize)
}

// TestShellStaysResponsiveAndDrivesSidebarAndTabs is the app shell with a 5,000 row folder revealed:
// the page keeps answering, the sidebar lists the target past the cap, the files open from the
// sidebar, the tab strip holds one tab per file, an atomic save and a created and renamed sibling
// show in the sidebar, the macOS window buttons follow the sidebar, the window commands answer, and
// on macOS a paste reads a private named pasteboard. Each responsiveness probe is a look that runs in
// the page, timed against the 2 s limit.
func TestShellStaysResponsiveAndDrivesSidebarAndTabs(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		s.Write("docs/a.md", []byte("# Alpha\n\nfirst"))
		s.Write("docs/b.md", []byte("# Beta\n\nsecond"))
		s.Write("docs/note.txt", []byte("plain note\n"))
		for i := range shellBigFiles {
			s.Write(fmt.Sprintf("docs/big/file-%04d.md", i), []byte(fmt.Sprintf("# File %d\n", i)))
		}
		// A link inside big/ that resolves back to big/ itself, as Windows' legacy junction does.
		big := filepath.Join(s.Dir, "docs", "big")
		loop := filepath.Join(big, "loop")
		if runtime.GOOS == "windows" {
			out, err := exec.Command("cmd", "/c", "mklink", "/J", loop, big).CombinedOutput()
			if err != nil {
				t.Fatalf("self junction in big/: %v: %s", err, out)
			}
		} else if err := os.Symlink(".", loop); err != nil {
			t.Fatalf("self link in big/: %v", err)
		}
		initialTabs := len(shellTabPaths(s))
		target := s.Write("docs/big/target.md", []byte("# Target\n\nopened document body\n"))
		s.OpenFile(target)

		s.Eventually("target.md text shown in the content plane", 60*time.Second, func() bool {
			return strings.Contains(s.TextOf(vr.Workspace), "Target")
		})

		var slowest time.Duration
		for i := range shellProbes {
			started := time.Now()
			n := s.Count(vr.Workspace)
			took := time.Since(started)
			s.Require(n > 0, "responsiveness probe %d: no content plane", i)
			if took > shellProbeLimit {
				t.Fatalf("responsiveness probe %d took %v, limit %v", i, took, shellProbeLimit)
			}
			if took > slowest {
				slowest = took
			}
			time.Sleep(shellProbeGap)
		}
		t.Logf("max answer %v over %d probes", slowest, shellProbes)

		shellExpandSidebar(s)
		s.Eventually("sidebar tree rows exist", 60*time.Second, func() bool {
			return s.Count(shellTreeScope) > 0
		})
		if _, ok := shellLocate(s, 60*time.Second, shellTreeScope, "data-vr-tree-path", "/big/target.md"); !ok {
			t.Fatal("tree row for big/target.md past the cap: not there within 60s")
		}

		for _, f := range []struct{ name, text string }{{"a.md", "Alpha"}, {"b.md", "Beta"}} {
			shellSelect(s, "sidebar row "+f.name, shellTreeScope, "data-vr-tree-path", "/docs/"+f.name)
			s.Eventually(f.name+" text shown in the content plane", 30*time.Second, func() bool {
				return strings.Contains(s.TextOf(vr.Workspace), f.text)
			})
		}

		tabs := shellTabPaths(s)
		s.Require(len(tabs) == initialTabs+3, "one tab per opened file: expected %d tabs (%d initial + 3), found %q", initialTabs+3, initialTabs, tabs)
		for _, suffix := range []string{"/big/target.md", "/docs/a.md", "/docs/b.md"} {
			found := false
			for _, tab := range tabs {
				found = found || strings.HasSuffix(tab, suffix)
			}
			s.Require(found, "one tab per opened file: no tab ends %s; tabs: %q", suffix, tabs)
		}
		shellSelect(s, "first tab (target.md)", shellTabScope, "data-vr-tab-path", "/big/target.md")

		// An editor-style atomic save of the clean a.md reloads it; a created and renamed sibling
		// comes and goes in the expanded docs folder.
		docs := filepath.Join(s.Dir, "docs")
		tmp := filepath.Join(docs, "a.md.tmp-editor")
		if err := os.WriteFile(tmp, []byte("# Alpha\n\nexternal edit\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(tmp, filepath.Join(docs, "a.md")); err != nil {
			t.Fatalf("atomic rename over a.md: %v", err)
		}
		shellSelect(s, "tab a.md", shellTabScope, "data-vr-tab-path", "/docs/a.md")
		s.Eventually("atomic external write reloaded into a.md", 30*time.Second, func() bool {
			return strings.Contains(s.TextOf(vr.Workspace), "external edit")
		})

		sibling := filepath.Join(docs, "sibling-new.md")
		if err := os.WriteFile(sibling, []byte("# Sibling\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		if _, ok := shellLocate(s, 30*time.Second, shellTreeScope, "data-vr-tree-path", "/docs/sibling-new.md"); !ok {
			t.Fatal("created sibling appears in the sidebar tree: not there within 30s")
		}
		if err := os.Rename(sibling, filepath.Join(docs, "sibling-renamed.md")); err != nil {
			t.Fatalf("rename sibling: %v", err)
		}
		if _, ok := shellLocate(s, 30*time.Second, shellTreeScope, "data-vr-tree-path", "/docs/sibling-renamed.md"); !ok {
			t.Fatal("renamed sibling appears in the sidebar tree: not there within 30s")
		}
		s.Eventually("old sibling row removed from the sidebar tree", 30*time.Second, func() bool {
			_, ok := shellLocate(s, 0, shellTreeScope, "data-vr-tree-path", "/docs/sibling-new.md")
			return !ok
		})

		if runtime.GOOS == "darwin" {
			shellTrafficLights(s)
			shellPrivatePaste(s)
		}
		shellWindowCommands(s)

		if os.Getenv("VIEWRIGHT_QA_VISUAL") == "1" {
			s.Screenshot("shell-final")
		}
	})
}
