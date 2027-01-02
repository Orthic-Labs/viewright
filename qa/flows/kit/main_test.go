package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const (
	schema = "testdata/flow.schema.json"
	input  = "testdata/input"
	good   = "testdata/good/flows"
)

func TestGoodFlows(t *testing.T) {
	if err := check(schema, input, good); err != nil {
		t.Fatal(err)
	}
	out := t.TempDir()
	manifest := filepath.Join(out, "journeys.toml")
	if err := generate(good, "testdata/good/bindings", out, manifest); err != nil {
		t.Fatal(err)
	}
	// The made-up window journey is for Windows only, so its file must not be in a macOS build.
	for _, name := range []string{"window/demo_journeys_windows_test.go", "terminal/demo_journeys_test.go", "window/plan.go", "plan.json"} {
		if _, err := os.Stat(filepath.Join(out, name)); err != nil {
			t.Error(err)
		}
	}
	holds, err := os.ReadFile(filepath.Join(out, "hold.json"))
	if err != nil || strings.TrimSpace(string(holds)) != "[]" {
		t.Errorf("holds: %s %v", holds, err)
	}
	if err := repeat(good, input, "testdata/good/bindings", t.TempDir()); err != nil {
		t.Error(err)
	}
}

func TestBadFlows(t *testing.T) {
	for dir, want := range map[string]string{
		"broken-path":   "path is broken",
		"unknown-key":   "surprise",
		"duplicate-key": "given twice",
		"false-quote":   "is not on notes.md line 3",
	} {
		err := check(schema, input, "testdata/bad/"+dir)
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: want %q, got %v", dir, want, err)
		}
	}
}

func TestBindingWithExpectedValue(t *testing.T) {
	areas, err := loadAreas(good)
	if err != nil {
		t.Fatal(err)
	}
	_, err = loadBindings("testdata/bad/binding-expected", areas[0])
	if err == nil || !strings.Contains(err.Error(), `unknown field "value"`) {
		t.Fatal(err)
	}
}

func TestStrictJSON(t *testing.T) {
	for _, text := range []string{`{"artifact":"a","Artifact":"b"}`, `{"Artifact":"a"}`, `{"artifact":null}`, `{} {}`} {
		var p Pins
		if parseStrict([]byte(text), &p) == nil {
			t.Errorf("accepted %s", text)
		}
	}
}

func TestNoReuseWithoutPins(t *testing.T) {
	l := &Links{Journeys: map[string]*Linked{"UJ-DEMO-001": {State: "current", Definition: "d"}}}
	plan := affected(l, []Run{{Journey: "UJ-DEMO-001", Definition: "d", Result: "pass"}}, Pins{})
	if len(plan.Reuse) != 0 || len(plan.Run) != 1 {
		t.Fatalf("%+v", plan)
	}
}

func TestIDsAreScopedByArea(t *testing.T) {
	area := func(name string) *Area {
		return &Area{Area: name, Screens: []Screen{{ID: "home"}},
			Actions: []Action{{ID: "go", From: "home", To: "home", Do: "look"}},
			Journeys: []Journey{{ID: "UJ-" + name + "-001", State: "pending", Start: Start{Screen: "home"},
				Path: []Step{{Action: "go", Outcomes: []Outcome{{See: "file absent", File: "x"}}}}}}}
	}
	var p problems
	checkGraph([]*Area{area("ONE"), area("TWO")}, &p)
	if p.err() != nil {
		t.Error(p.err())
	}
	twice := area("ONE")
	twice.Screens = append(twice.Screens, twice.Screens[0])
	checkGraph([]*Area{twice}, &p)
	if p.err() == nil {
		t.Error("a screen id given twice in one area passed")
	}
}

func TestAuthority(t *testing.T) {
	states := map[string]string{"VR-DEMO-001": "current"}
	for want, j := range map[string]Journey{
		"decision":    {Requirements: []string{"VR-DEMO-001"}, Sources: []Source{{Kind: "decision"}}},
		"requirement": {Requirements: []string{"VR-DEMO-001"}, Sources: []Source{{Kind: "doc"}}},
		"documents":   {Sources: []Source{{Kind: "contract"}}},
	} {
		if got := authority(j, states); got != want {
			t.Errorf("want %s, got %s", want, got)
		}
	}
}

func TestControls(t *testing.T) {
	line := func(artifact, result string, ok ...bool) map[string][]Line {
		l := Line{Journey: "UJ-DEMO-001", Artifact: artifact, Result: result}
		for _, x := range ok {
			l.Outcomes = append(l.Outcomes, LineOutcome{OK: x})
		}
		return map[string][]Line{l.Journey: {l}}
	}
	real, refused := line("app", "pass", true), line("standin", "fail", false)
	for want, accept := range map[string]map[string][]Line{
		"discriminates": line("standin", "fail", true, false),
		"weak":          line("standin", "pass", true),
		"no control":    line("standin", "fail"), // it did not get as far as a check
	} {
		if got := controls(real, refused, accept).Journeys[0].Verdict; got != want {
			t.Errorf("want %s, got %s", want, got)
		}
	}
}
