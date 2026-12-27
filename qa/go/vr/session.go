// Package vr drives ViewRight's test entry (viewright-dev) from outside, through `right-ctl qa`.
// The app takes no page script: a check reads what the app answers, or the bytes on disk.
package vr

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/rightctl"
)

// Selectors that more than one journey uses.
const (
	ActiveTab = `[data-vr-tab-path][aria-selected="true"]`
	SafeFrame = `[data-vr-pane-state="active"] iframe[title="HTML preview"]`
	Workspace = `[data-vr-content-plane]`
	LegalGate = `.rk-legal-gate`
	FindBar   = `[role="search"][aria-label="Find in document"]`
	FindInput = `[aria-label="Find text"]`
	FindState = FindBar + ` [role="status"]`
)

const pollEvery = 150 * time.Millisecond

// Options change how a journey's session starts. The zero value is a hidden 1440 x 900 window.
type Options struct {
	Visible       bool
	Width, Height int
}

// Session is one journey's app, scratch folder and evidence folder.
type Session struct {
	T        testing.TB
	Dir      string  // scratch folder for the documents the journey opens
	Evidence string  // screenshots, kept after the run
	Width    float64 // what the page measures, which can be less than was asked for
	Height   float64
	app      *rightctl.Session
	options  Options
}

// Wanted lets a journey start only in a run that asked for journeys with VIEWRIGHT_QA_JOURNEYS=1, so
// a plain `go test` opens no app. Run calls it; a journey that touches the computer before Run, such
// as its clipboard, calls it first.
func Wanted(t testing.TB) {
	t.Helper()
	if os.Getenv("VIEWRIGHT_QA_JOURNEYS") != "1" {
		t.Skip("a journey drives the real app; set VIEWRIGHT_QA_JOURNEYS=1 to run it")
	}
}

var sharedSuite *rightctl.Suite

func suiteConfig(visible bool) rightctl.Config {
	return rightctl.Config{
		App:          "viewright",
		RightCtl:     os.Getenv("VIEWRIGHT_QA_RIGHT_CTL"),
		AppExe:       os.Getenv("VIEWRIGHT_QA_BIN"),
		EvidenceRoot: os.Getenv("VIEWRIGHT_QA_EVIDENCE"),
		Visible:      visible,
	}
}

// RunSuite shares one hidden QA session across all journeys in a `go test` run, closing and
// restoring the owner's data once at the end. When VIEWRIGHT_QA_JOURNEYS != "1", it opens no app.
func RunSuite(m *testing.M) int {
	if os.Getenv("VIEWRIGHT_QA_JOURNEYS") != "1" {
		return m.Run()
	}
	sharedSuite = rightctl.NewSuite(suiteConfig(false))
	return sharedSuite.Run(m)
}

// Run opens or reuses the suite's session, resets the workspace to a clean state, accepts the terms
// on first launch and runs the journey.
//
// VIEWRIGHT_QA_BIN names viewright-dev, VIEWRIGHT_QA_RIGHT_CTL the right-ctl program and
// VIEWRIGHT_QA_EVIDENCE the folder for the run's screenshots. Every path is absolute. The journey's
// documents lie in the evidence folder while it runs, so keep it under the home folder or on another
// drive: the sidebar lists nothing from the system's temporary folder.
func Run(t *testing.T, options Options, journey func(*Session)) {
	t.Helper()
	Wanted(t)
	if options.Width == 0 {
		options.Width = 1440
	}
	if options.Height == 0 {
		options.Height = 900
	}
	config := suiteConfig(options.Visible)
	dir, err := os.MkdirTemp(config.EvidenceRoot, "files-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.RemoveAll(dir); err != nil {
			if t.Failed() {
				t.Logf("remove the failed journey's documents: %v", err)
			} else {
				t.Errorf("remove the journey's documents: %v", err)
			}
		}
	})
	if dir, err = filepath.EvalSymlinks(dir); err != nil {
		t.Fatal(err)
	}
	s := &Session{T: t, Dir: dir, Evidence: filepath.Join(config.EvidenceRoot, t.Name()), options: options}
	t.Cleanup(func() {
		if t.Failed() {
			s.tryScreenshot("failure")
		}
	})
	fresh := true
	if sharedSuite != nil && !options.Visible {
		s.app, fresh = sharedSuite.Session(t, t.Name())
		// Reset before dir cleanup (LIFO) so open file handles and folder watchers are released
		// before os.RemoveAll(dir) on Windows, and the next passing journey starts on a clean workspace.
		t.Cleanup(func() {
			if !t.Failed() {
				s.ResetWorkspace()
			}
		})
	} else {
		s.app = rightctl.Open(t, config, t.Name())
	}
	// On a fresh process launch, reset the owner's copied SQLite tabs/recents/pins/view_state,
	// saved settings and browser storage in place (keeping legal-receipt.json). On a reused suite
	// session (fresh == false), the previous passing journey's cleanup already reset the workspace.
	if fresh {
		s.ResetWorkspace()
	}
	s.start()
	journey(s)
}

// ResetWorkspace clears the workspace store, settings and browser storage and reloads `/` in place.
func (s *Session) ResetWorkspace() {
	s.T.Helper()
	s.Eventually("viewright.reset_workspace", 30*time.Second, func() bool {
		_, err := s.app.Command("command", "viewright.reset_workspace")
		return err == nil
	})
	s.Eventually("reloaded after viewright.reset_workspace", 30*time.Second, func() bool {
		if m, err := s.Find(`html[data-vr-resetting="1"]`); err != nil || len(m) > 0 {
			return false
		}
		if m, err := s.Find(LegalGate); err == nil && len(m) > 0 {
			return true
		}
		m, err := s.Find(Workspace)
		return err == nil && len(m) > 0
	})
}

func (s *Session) start() {
	s.T.Helper()
	s.SetViewport(s.options.Width, s.options.Height)
	s.Do("errors", nil)
	s.Eventually("the terms or the workspace show", 60*time.Second, func() bool {
		return s.Exists(LegalGate) || s.Exists(Workspace)
	})
	s.AcceptTerms()
	// AppRoot maximizes the window when entering the workspace (after accepting terms or on
	// ready-show), so restore the requested viewport and refresh s.Width/s.Height.
	s.SetViewport(s.options.Width, s.options.Height)
}

// SetViewport sizes the page and keeps what it measures in Width and Height.
// Retries briefly on startup/relaunch races while WebView2 finishes creating the main window.
func (s *Session) SetViewport(width, height int) {
	s.T.Helper()
	var got struct {
		OK     bool    `json:"ok"`
		Error  string  `json:"error"`
		Width  float64 `json:"innerWidth"`
		Height float64 `json:"innerHeight"`
	}
	var raw json.RawMessage
	var lastErr error
	retries := 0
	deadline := time.Now().Add(30 * time.Second)
	for {
		raw, lastErr = s.Try("set_viewport", map[string]any{"width": width, "height": height})
		if lastErr == nil {
			got = struct {
				OK     bool    `json:"ok"`
				Error  string  `json:"error"`
				Width  float64 `json:"innerWidth"`
				Height float64 `json:"innerHeight"`
			}{}
			s.decode("set_viewport", raw, &got)
			if got.OK {
				break
			}
			if time.Now().After(deadline) {
				s.T.Fatalf("set_viewport %dx%d: %s", width, height, got.Error)
			}
			retries++
			s.T.Logf("set_viewport %dx%d retry #%d: %s", width, height, retries, got.Error)
		} else if time.Now().After(deadline) {
			s.T.Fatalf("set_viewport %dx%d: %v", width, height, lastErr)
		}
		time.Sleep(250 * time.Millisecond)
	}
	s.Width, s.Height = got.Width, got.Height
}

// AcceptTerms accepts the terms when they are shown, and returns once the workspace is there.
func (s *Session) AcceptTerms() {
	s.T.Helper()
	if s.Exists(LegalGate) {
		for _, control := range []string{
			LegalGate + ` input[type="radio"][value="individual"]`,
			LegalGate + ` input[type="checkbox"]`,
		} {
			s.ClickUntil(control+" is checked", control, 2*time.Second, func() bool {
				m, ok := s.Look(control)
				return ok && m.IsChecked()
			})
		}
		agree := LegalGate + `__agree`
		s.WaitFor(agree, "enabled", 10*time.Second)
		s.Click(agree)
	}
	s.WaitFor(Workspace, "present", 30*time.Second)
	s.WaitFor(LegalGate, "absent", 30*time.Second)
}

// Restart ends the app and starts it again on the same data.
func (s *Session) Restart() {
	s.T.Helper()
	s.app.Restart()
	s.start()
}

// Log is what the app has printed since the session opened. It can name the owner's files: keep it
// out of messages.
func (s *Session) Log() string {
	s.T.Helper()
	return s.app.Log()
}

// Try sends one order and returns a refusal instead of failing the journey.
func (s *Session) Try(method string, params map[string]any) (json.RawMessage, error) {
	return s.app.Do(method, params)
}

// Command runs one of the app's own typed commands and returns its answer.
func (s *Session) Command(name string, args ...string) json.RawMessage {
	s.T.Helper()
	reply, err := s.app.Command(append([]string{"command", name}, args...)...)
	if err != nil {
		s.T.Fatalf("command %s: %v", name, err)
	}
	return reply
}

// Do sends one order; a refusal fails the journey.
func (s *Session) Do(method string, params map[string]any) json.RawMessage {
	s.T.Helper()
	reply, err := s.Try(method, params)
	if err != nil {
		s.T.Fatalf("%s %v: %v", method, params, err)
	}
	return reply
}

// Eventually polls check until it holds, or fails the journey after limit.
func (s *Session) Eventually(what string, limit time.Duration, check func() bool) {
	s.T.Helper()
	if !s.Within(limit, check) {
		s.T.Fatalf("not within %s: %s", limit, what)
	}
}

// Within polls check until it holds or limit has passed, and says whether it held.
func (s *Session) Within(limit time.Duration, check func() bool) bool {
	deadline := time.Now().Add(limit)
	for {
		if check() {
			return true
		}
		if time.Now().After(deadline) {
			return false
		}
		time.Sleep(pollEvery)
	}
}

// Never fails the journey when check holds at any poll during span.
func (s *Session) Never(what string, span time.Duration, check func() bool) {
	s.T.Helper()
	if s.Within(span, check) {
		s.T.Fatalf("happened within %s: %s", span, what)
	}
}

// Require fails the journey with what, unless ok.
func (s *Session) Require(ok bool, format string, args ...any) {
	s.T.Helper()
	if !ok {
		s.T.Fatalf(format, args...)
	}
}

// Screenshot saves what the window shows as Evidence/name.png and returns the PNG bytes.
func (s *Session) Screenshot(name string) []byte {
	s.T.Helper()
	png, err := s.screenshot(name)
	if err != nil {
		s.T.Fatalf("screenshot %s: %v", name, err)
	}
	return png
}

func (s *Session) tryScreenshot(name string) {
	if s.app == nil {
		return
	}
	if _, err := s.screenshot(name); err != nil {
		s.T.Logf("no %s screenshot: %v", name, err)
	}
}

func (s *Session) screenshot(name string) ([]byte, error) {
	reply, err := s.Try("screenshot", nil)
	if err != nil {
		return nil, err
	}
	var saved struct {
		Path string `json:"path"`
	}
	if err := json.Unmarshal(reply, &saved); err != nil {
		return nil, err
	}
	png, err := os.ReadFile(saved.Path)
	if err != nil {
		return nil, err
	}
	return png, os.WriteFile(filepath.Join(s.Evidence, name+".png"), png, 0o644)
}

// PageError is one uncaught error or rejected promise of the page.
type PageError struct {
	Kind    string `json:"kind"`
	Message string `json:"message"`
}

// PageErrors lists the page's uncaught errors since the app started.
func (s *Session) PageErrors() []PageError {
	s.T.Helper()
	var r struct {
		Errors []PageError `json:"errors"`
	}
	s.decode("errors", s.Do("errors", nil), &r)
	return r.Errors
}

func (s *Session) decode(what string, raw json.RawMessage, into any) {
	s.T.Helper()
	if err := json.Unmarshal(raw, into); err != nil {
		s.T.Fatalf("%s reply: %v", what, err)
	}
}

// Mod is the platform's shortcut key.
func Mod() string {
	if runtime.GOOS == "darwin" {
		return "cmd"
	}
	return "ctrl"
}

// RepoFile is the absolute path of a file of this repository, such as a fixture.
func (s *Session) RepoFile(rel string) string {
	s.T.Helper()
	at, err := os.Getwd()
	if err != nil {
		s.T.Fatal(err)
	}
	for {
		if _, err := os.Stat(filepath.Join(at, "src-tauri", "tauri.conf.json")); err == nil {
			return filepath.Join(at, filepath.FromSlash(rel))
		}
		up := filepath.Dir(at)
		if up == at {
			s.T.Fatal("run the journeys inside the ViewRight repository")
		}
		at = up
	}
}

func hasSuffixPath(path, suffix string) bool {
	return strings.HasSuffix(filepath.ToSlash(path), suffix)
}

// Refused runs step on this session and returns the words it failed with, or "" when it passed. The
// journey itself goes on: this is how a journey proves that a check can fail.
func (s *Session) Refused(step func(*Session)) string {
	s.T.Helper()
	caught := &refusal{TB: s.T}
	inner := *s
	inner.T = caught
	done := make(chan struct{})
	go func() {
		defer close(done)
		step(&inner)
	}()
	<-done
	return caught.words
}

// refusal keeps the first failure for the caller instead of failing the test with it.
type refusal struct {
	testing.TB
	words string
}

func (r *refusal) Fatalf(format string, args ...any) { r.stop(fmt.Sprintf(format, args...)) }
func (r *refusal) Fatal(args ...any)                 { r.stop(fmt.Sprintln(args...)) }

func (r *refusal) stop(words string) {
	r.words = "failed: " + words
	runtime.Goexit()
}
