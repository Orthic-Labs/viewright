package main

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Seen is a value with its type, as the runtime records it.
type Seen struct {
	Type  string `json:"type"`
	Value string `json:"value"`
	Note  string `json:"note,omitempty"`
}

type LineOutcome struct {
	Step     int    `json:"step"`
	See      string `json:"see"`
	Says     string `json:"says"`
	OK       bool   `json:"ok"`
	Expected Seen   `json:"expected"`
	Observed Seen   `json:"observed"`
}

// Line is one evidence line; it mirrors the record in runtime/shared.go.txt.
type Line struct {
	Journey    string        `json:"journey"`
	Definition string        `json:"definition"`
	Binding    string        `json:"binding"`
	Plan       string        `json:"plan"`
	Attempt    string        `json:"attempt"`
	Artifact   string        `json:"artifact"`
	Platform   string        `json:"platform"`
	Started    string        `json:"started"`
	Ended      string        `json:"ended"`
	DurationMS int64         `json:"duration_ms"`
	Result     string        `json:"result"`
	Step       int           `json:"step"`
	Expected   string        `json:"expected"`
	Observed   string        `json:"observed"`
	Reason     string        `json:"reason"`
	Error      string        `json:"error"`
	Outcomes   []LineOutcome `json:"outcomes"`
	Unseen     []string      `json:"unseen,omitempty"`
}

// readLines reads an evidence file: one JSON object per line.
func readLines(path string) (map[string][]Line, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("%s: cannot read", filepath.Base(path))
	}
	out := map[string][]Line{}
	var p problems
	for i, text := range bytes.Split(data, []byte("\n")) {
		if len(bytes.TrimSpace(text)) == 0 {
			continue
		}
		var l Line
		if err := parseStrict(text, &l); err != nil {
			p.add("%s line %d: %v", filepath.Base(path), i+1, err)
			continue
		}
		if l.Journey == "" || l.Attempt == "" || !slices.Contains([]string{"pass", "partial", "fail", "hold"}, l.Result) {
			p.add("%s line %d: journey, attempt or result is missing", filepath.Base(path), i+1)
		}
		out[l.Journey] = append(out[l.Journey], l)
	}
	return out, p.err()
}

func allPass(lines []Line) bool { return all(lines, "pass") }

func all(lines []Line, results ...string) bool {
	return len(lines) > 0 && !slices.ContainsFunc(lines, func(l Line) bool { return !slices.Contains(results, l.Result) })
}

// refuted is a failure because a check was false. A program that did not start or an element
// that was not found is no proof that the checks tell the programs apart.
func refuted(l Line) bool {
	return l.Result == "fail" && slices.ContainsFunc(l.Outcomes, func(o LineOutcome) bool { return !o.OK })
}

// controlled says how a stand-in's lines for the same inputs as the real run ended.
func controlled(real Line, lines []Line) (passed, failed bool) {
	n, refutations := 0, 0
	for _, l := range lines {
		if l.Definition != real.Definition || l.Binding != real.Binding || l.Plan != real.Plan ||
			l.Platform != real.Platform || l.Artifact == real.Artifact {
			continue
		}
		passed = passed || l.Result == "pass" || l.Result == "partial"
		n++
		if refuted(l) {
			refutations++
		}
	}
	return passed, n > 0 && n == refutations
}

type Verdict struct {
	Journey    string   `json:"journey"`
	Definition string   `json:"definition"`
	Result     string   `json:"result"` // "pass" or "partial" on the real program
	Verdict    string   `json:"verdict"`
	PassedOn   []string `json:"passed_on,omitempty"`
}

type Controls struct {
	Journeys []Verdict `json:"journeys"`
}

func controls(real, refuse, accept map[string][]Line) Controls {
	out := Controls{Journeys: []Verdict{}}
	var ids []string
	for id := range real {
		ids = append(ids, id)
	}
	for _, id := range sorted(ids) {
		if !all(real[id], "pass", "partial") {
			continue
		}
		first := real[id][0]
		v := Verdict{Journey: id, Definition: first.Definition, Result: first.Result, Verdict: "no control"}
		failsBoth := true
		for _, s := range []struct {
			name  string
			lines []Line
		}{{"accept", accept[id]}, {"refuse", refuse[id]}} {
			passed, failed := controlled(first, s.lines)
			if passed {
				v.PassedOn = append(v.PassedOn, s.name)
			}
			failsBoth = failsBoth && failed
		}
		if len(v.PassedOn) > 0 {
			v.Verdict = "weak"
		} else if failsBoth {
			v.Verdict = "discriminates"
		}
		out.Journeys = append(out.Journeys, v)
	}
	return out
}

func controlsFile(real, refuse, accept, out string) error {
	var files [3]map[string][]Line
	var p problems
	for i, path := range []string{real, refuse, accept} {
		lines, err := readLines(path)
		if err != nil {
			p.add("%v", err)
		}
		files[i] = lines
	}
	if err := p.err(); err != nil {
		return err
	}
	return writeJSON(out, controls(files[0], files[1], files[2]))
}

type Counts struct {
	Defined    int `json:"defined"`
	Executable int `json:"executable"`
	Partial    int `json:"partial"` // ran, but an outcome could not be seen
	Observed   int `json:"observed"`
	Verified   int `json:"verified"`
}

type Levels struct {
	Total  Counts                       `json:"total"`
	States map[string]Counts            `json:"by_state"`
	Areas  map[string]map[string]Counts `json:"by_area"`
}

// current keeps the lines of the journey's present definition and platforms.
func current(j *Linked, lines []Line) []Line {
	var out []Line
	for _, l := range lines {
		if l.Definition == j.Definition && slices.Contains(j.Platforms, l.Platform) {
			out = append(out, l)
		}
	}
	return out
}

// separate reports that two runs are of the same inputs and are not the same attempt.
func separate(a, b []Line) bool {
	for _, x := range a {
		for _, y := range b {
			if x.Attempt == y.Attempt || x.Plan != y.Plan || x.Binding != y.Binding || x.Artifact != y.Artifact {
				return false
			}
		}
	}
	return true
}

func levels(l *Links, holds []hold, real, repeat map[string][]Line, c Controls) Levels {
	out := Levels{States: map[string]Counts{}, Areas: map[string]map[string]Counts{}}
	held, discriminates := map[string]bool{}, map[string]string{}
	for _, h := range holds {
		held[h.Journey] = true
	}
	for _, v := range c.Journeys {
		if v.Verdict == "discriminates" {
			discriminates[v.Journey] = v.Definition
		}
	}
	for id, j := range l.Journeys {
		var n Counts
		n.Defined = 1
		first, second := current(j, real[id]), current(j, repeat[id])
		if all(first, "partial") {
			n.Partial = 1
		}
		if j.State == "current" && !held[id] {
			n.Executable = 1
			if slices.ContainsFunc(first, func(x Line) bool { return x.Result != "hold" }) {
				n.Observed = 1
			}
			if allPass(first) && allPass(second) && separate(first, second) && discriminates[id] == j.Definition {
				n.Verified = 1
			}
		}
		add := func(to Counts) Counts {
			return Counts{to.Defined + n.Defined, to.Executable + n.Executable, to.Partial + n.Partial, to.Observed + n.Observed, to.Verified + n.Verified}
		}
		parts := strings.Split(id, "-")
		area := parts[min(1, len(parts)-1)]
		if out.Areas[area] == nil {
			out.Areas[area] = map[string]Counts{}
		}
		out.Total = add(out.Total)
		out.States[j.State] = add(out.States[j.State])
		out.Areas[area][j.State] = add(out.Areas[area][j.State])
	}
	return out
}

func levelsFile(linksPath, holdPath, realPath, repeatPath, controlsPath, out string) error {
	var l Links
	var holds []hold
	var c Controls
	var p problems
	note := func(err error) {
		if err != nil {
			p.add("%v", err)
		}
	}
	note(readStrict(linksPath, &l))
	note(readStrict(holdPath, &holds))
	note(readStrict(controlsPath, &c))
	real, err := readLines(realPath)
	note(err)
	again, err := readLines(repeatPath)
	note(err)
	if err := p.err(); err != nil {
		return err
	}
	return writeJSON(out, levels(&l, holds, real, again, c))
}
