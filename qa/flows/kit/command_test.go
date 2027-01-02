package main

import (
	"slices"
	"testing"
)

func TestCommandLine(t *testing.T) {
	for line, want := range map[string][]string{
		`viewright-cli info a.md`:               {"info", "a.md"},
		`viewright-cli info "my café notes.md"`: {"info", "my café notes.md"},
		`viewright-cli`:                         {},
		`info ""`:                               {"info", ""},
	} {
		got, why := commandArgs(value{kind: "text", text: line}, "ViewRight")
		words := []string{}
		for _, a := range got.list {
			words = append(words, a.text)
		}
		if why != "" || !slices.Equal(words, want) {
			t.Errorf("%s: %q %s", line, words, why)
		}
	}
	if _, why := commandArgs(value{kind: "text", text: `info "a.md`}, "ViewRight"); why == "" {
		t.Error("a quote that does not end was accepted")
	}
}

func TestAPartialJourneyIsNotVerified(t *testing.T) {
	line := Line{Journey: "UJ-A-001", Definition: "d", Plan: "p", Platform: "windows", Artifact: "x", Attempt: "1", Result: "partial"}
	again := line
	again.Attempt = "2"
	links := &Links{Journeys: map[string]*Linked{"UJ-A-001": {State: "current", Definition: "d", Platforms: []string{"windows"}}}}
	c := Controls{Journeys: []Verdict{{Journey: "UJ-A-001", Definition: "d", Verdict: "discriminates"}}}
	got := levels(links, []hold{{Journey: "UJ-A-001", Partial: true}},
		map[string][]Line{"UJ-A-001": {line}}, map[string][]Line{"UJ-A-001": {again}}, c)
	if got.Total.Partial != 1 || got.Total.Observed != 0 || got.Total.Verified != 0 {
		t.Errorf("%+v", got.Total)
	}
}
