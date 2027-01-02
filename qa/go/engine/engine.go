// Package engine checks ViewRight's own rules (paths, saves, links, search, settings, pictures) without a
// window. Each test asks the built test entry, `viewright-dev --engine`, and judges the answer here, so
// nothing is compiled for a test but Go.
package engine

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const (
	programEnv = "VIEWRIGHT_QA_BIN" // the stored viewright-dev of the commit under test
	cliEnv     = "VIEWRIGHT_QA_CLI" // the stored viewright-cli of the same commit
	armedEnv   = "VIEWRIGHT_QA_JOURNEYS"
	callLimit  = 90 * time.Second
)

type args map[string]any

// app is one running engine: one set of grants, one store, one set of watches, as one window has.
type app struct {
	t   *testing.T
	in  io.WriteCloser
	out *bufio.Reader
}

// program returns the stored program a variable names, or skips a run that was not asked for.
func program(t *testing.T, env string) string {
	t.Helper()
	if os.Getenv(armedEnv) != "1" {
		t.Skipf("set %s=1 to run", armedEnv)
	}
	file := os.Getenv(env)
	if info, err := os.Stat(file); err != nil || info.IsDir() {
		t.Fatalf("%s must name a built program: %q", env, file)
	}
	return file
}

func start(t *testing.T) *app {
	t.Helper()
	cmd := exec.Command(program(t, programEnv), "--engine")
	// Cleanups run last in, first out: the test's folder must go after the engine, which holds files in it, has ended.
	// Windows refuses to remove an open file.
	t.TempDir()
	in, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	cmd.Stderr = os.Stderr
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ended := make(chan error, 1)
		in.Close()
		go func() { ended <- cmd.Wait() }()
		select {
		case err := <-ended:
			if err != nil {
				t.Errorf("the engine did not end cleanly: %v", err)
			}
		case <-time.After(callLimit):
			cmd.Process.Kill()
			t.Error("the engine did not end with its input")
		}
	})
	return &app{t: t, in: in, out: bufio.NewReader(out)}
}

type refusal struct{ Code, Message string }

// call sends one request and returns the answer, or why it was refused.
func (a *app) call(name string, with args) (json.RawMessage, *refusal) {
	a.t.Helper()
	line, err := json.Marshal(map[string]any{"call": name, "args": with})
	if err != nil {
		a.t.Fatal(err)
	}
	if _, err := a.in.Write(append(line, '\n')); err != nil {
		a.t.Fatalf("%s: %v", name, err)
	}
	type read struct {
		line []byte
		err  error
	}
	got := make(chan read, 1)
	go func() {
		line, err := a.out.ReadBytes('\n')
		got <- read{line, err}
	}()
	select {
	case r := <-got:
		if r.err != nil {
			a.t.Fatalf("%s: the engine ended: %v", name, r.err)
		}
		var reply struct {
			OK  json.RawMessage
			Err *refusal
		}
		// The page reads exactly `code` and `message` of a refusal, so a third field is an error here.
		exact := json.NewDecoder(bytes.NewReader(r.line))
		exact.DisallowUnknownFields()
		if err := exact.Decode(&reply); err != nil {
			a.t.Fatalf("%s: %v in %s", name, err, r.line)
		}
		if reply.Err != nil && reply.Err.Code == "request" {
			a.t.Fatalf("%s: a wrong request: %s", name, reply.Err.Message)
		}
		return reply.OK, reply.Err
	case <-time.After(callLimit):
		a.t.Fatalf("%s: no answer within %s", name, callLimit)
	}
	return nil, nil
}

// ask sends a request that must succeed.
func (a *app) ask(name string, with args) {
	a.t.Helper()
	answer[any](a, name, with)
}

// answer sends a request that must succeed and returns what it answered.
func answer[T any](a *app, name string, with args) T {
	a.t.Helper()
	var value T
	ok, refused := a.call(name, with)
	if refused != nil {
		a.t.Fatalf("%s %v: refused (%s): %s", name, with, refused.Code, refused.Message)
	}
	if err := json.Unmarshal(ok, &value); err != nil {
		a.t.Fatalf("%s: %v in %s", name, err, ok)
	}
	return value
}

// refuses sends a request that must be refused with one of the codes, or with any when none is named.
func (a *app) refuses(name string, with args, codes ...string) refusal {
	a.t.Helper()
	ok, refused := a.call(name, with)
	if refused == nil {
		a.t.Fatalf("%s %v: answered %s, want a refusal", name, with, ok)
	}
	for _, code := range codes {
		if refused.Code == code {
			return *refused
		}
	}
	if len(codes) > 0 {
		a.t.Errorf("%s %v: refused as %q (%s), want %q", name, with, refused.Code, refused.Message, codes)
	}
	return *refused
}

// denied is the code of a path the user has not opened. These tests name servers that do not exist: a path
// the disk was asked about first would be refused as not found, with another code.
const denied = "broker_denied"

// folder makes an empty folder and returns its real path, without links or short Windows names.
func folder(t *testing.T) string {
	t.Helper()
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return dir
}

// write puts a file, with its folders, and returns its path.
func write(t *testing.T, content string, parts ...string) string {
	t.Helper()
	file := filepath.Join(parts...)
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return file
}

func read(t *testing.T, file string) string {
	t.Helper()
	content, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	return string(content)
}

func equal[T comparable](t *testing.T, what string, got, want T) {
	t.Helper()
	if got != want {
		t.Errorf("%s: got %v, want %v", what, got, want)
	}
}

func list(t *testing.T, what string, got []string, want ...string) {
	t.Helper()
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("%s: got %q, want %q", what, got, want)
	}
}

// source reads a file of the repository. The runner starts the tests in this folder.
func source(t *testing.T, file string) string {
	t.Helper()
	return read(t, filepath.Join("..", "..", "..", filepath.FromSlash(file)))
}
