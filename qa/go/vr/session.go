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
	// KeepLegalGate leaves the terms on screen for a journey that is about them.
	KeepLegalGate bool
}

// Session is one journey's app, scratch folder and evidence folder.
type Session struct {
	T        *testing.T
	Dir      string // scratch folder for the documents the journey opens
	Evidence string // screenshots, kept after the run
	door     Door
	options  Options
}

// Run opens a session, accepts the terms, runs the journey and closes the session. The run fails
// when the user's data was not put back.
func Run(t *testing.T, options Options, journey func(*Session)) {
	t.Helper()
	if options.Width == 0 {
		options.Width = 1440
	}
	if options.Height == 0 {
		options.Height = 900
	}
	evidence := os.Getenv("VIEWRIGHT_QA_EVIDENCE")
	if !filepath.IsAbs(evidence) {
		t.Fatal("VIEWRIGHT_QA_EVIDENCE must name an absolute folder for the run's screenshots")
	}
	evidence = filepath.Join(evidence, t.Name())
	if err := os.MkdirAll(evidence, 0o755); err != nil {
		t.Fatal(err)
	}
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	door, err := openDoor(options.Visible)
	if err != nil {
		t.Fatalf("open viewright-dev: %v", err)
	}
	s := &Session{T: t, Dir: dir, Evidence: evidence, door: door, options: options}
	t.Cleanup(func() {
		if t.Failed() {
			s.tryScreenshot("failure")
		}
		if err := door.Close(); err != nil {
			t.Errorf("close the session: %v", err)
		}
	})
	s.start()
	journey(s)
}

func (s *Session) start() {
	s.T.Helper()
	s.Do("set_viewport", map[string]any{"width": s.options.Width, "height": s.options.Height})
	s.Do("errors", nil)
	s.Eventually("the terms or the workspace show", 60*time.Second, func() bool {
		return s.Exists(LegalGate) || s.Exists(Workspace)
	})
	if !s.options.KeepLegalGate {
		s.AcceptTerms()
	}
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
	if err := s.door.Restart(); err != nil {
		s.T.Fatalf("restart the app: %v", err)
	}
	s.start()
}

// Try sends one order and returns a refusal instead of failing the journey.
func (s *Session) Try(method string, params map[string]any) (json.RawMessage, error) {
	if params == nil {
		params = map[string]any{}
	}
	return s.door.Do(method, params)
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
	if _, err := s.screenshot(name); err != nil {
		s.T.Logf("no %s screenshot: %v", name, err)
	}
}

func (s *Session) screenshot(name string) ([]byte, error) {
	reply, err := s.Try("screenshot", map[string]any{"inline": true})
	if err != nil {
		return nil, err
	}
	var picture struct {
		PNG []byte `json:"data"` // base64
	}
	if err := json.Unmarshal(reply, &picture); err != nil {
		return nil, err
	}
	if len(picture.PNG) == 0 {
		return nil, fmt.Errorf("the reply holds no picture")
	}
	return picture.PNG, os.WriteFile(filepath.Join(s.Evidence, name+".png"), picture.PNG, 0o644)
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
