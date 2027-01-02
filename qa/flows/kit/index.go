package main

import (
	"bytes"
	"cmp"
	"encoding/json"
	"slices"
)

type QuoteRef struct {
	Path        string `json:"path"`
	Line        int    `json:"line"`
	QuoteSHA256 string `json:"quote_sha256"`
}

type Linked struct {
	Title        string     `json:"title"`
	State        string     `json:"state"`
	Kind         string     `json:"kind"`
	Platforms    []string   `json:"platforms"`
	Requirements []string   `json:"requirements"`
	Issues       []string   `json:"issues"`
	Workorders   []string   `json:"workorders"`
	Definition   string     `json:"definition"`
	Authority    string     `json:"authority"`
	Sources      []QuoteRef `json:"sources"`
	Ready        *bool      `json:"ready,omitempty"`
}

type Links struct {
	Journeys     map[string]*Linked  `json:"journeys"`
	Requirements map[string][]string `json:"requirements"`
	Issues       map[string][]string `json:"issues"`
	Workorders   map[string][]string `json:"workorders"`
	ClosesWhen   map[string][]string `json:"closes_when,omitempty"`
}

func sorted(s []string) []string {
	out := append([]string{}, s...)
	slices.Sort(out)
	return slices.Compact(out)
}

// canonical is the SHA-256 of a value as JSON with every key sorted.
func canonical(v any) (string, error) {
	data, err := encode(v, "")
	if err != nil {
		return "", err
	}
	var plain any
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	if err := d.Decode(&plain); err != nil {
		return "", err
	}
	data, err = encode(plain, "")
	return sum(data), err
}

// definition is the SHA-256 of the journey with its actions and screens.
func definition(a *Area, j Journey) (string, error) {
	var actionIDs []string
	screenIDs := []string{j.Start.Screen}
	for _, s := range j.Path {
		x := a.action(s.Action)
		actionIDs = append(actionIDs, x.ID)
		screenIDs = append(screenIDs, x.From, x.To)
	}
	var actions []Action
	for _, id := range sorted(actionIDs) {
		actions = append(actions, *a.action(id))
	}
	var screens []Screen
	for _, id := range sorted(screenIDs) {
		screens = append(screens, *a.screen(id))
	}
	// These are sets; the order of steps, outcomes and open files is meaningful and stays.
	j.Platforms, j.Requirements, j.Issues, j.Workorders = sorted(j.Platforms), sorted(j.Requirements), sorted(j.Issues), sorted(j.Workorders)
	return canonical(map[string]any{"area": a.Area, "journey": j, "actions": actions, "screens": screens})
}

func reverse(l *Links) {
	l.Requirements, l.Issues, l.Workorders = map[string][]string{}, map[string][]string{}, map[string][]string{}
	add := func(m map[string][]string, keys []string, id string) {
		for _, k := range keys {
			m[k] = sorted(append(m[k], id))
		}
	}
	for id, j := range l.Journeys {
		add(l.Requirements, j.Requirements, id)
		add(l.Issues, j.Issues, id)
		add(l.Workorders, j.Workorders, id)
	}
}

// authority says what approves a journey: a decision, else a current requirement, else documents.
func authority(j Journey, states map[string]string) string {
	if slices.ContainsFunc(j.Sources, func(s Source) bool { return s.Kind == "decision" }) {
		return "decision"
	}
	if slices.ContainsFunc(j.Requirements, func(id string) bool { return states[id] == "current" }) {
		return "requirement"
	}
	return "documents"
}

func buildLinks(areas []*Area, states map[string]string) (*Links, error) {
	l := &Links{Journeys: map[string]*Linked{}}
	for _, a := range areas {
		for _, j := range a.Journeys {
			def, err := definition(a, j)
			if err != nil {
				return nil, err
			}
			refs := []QuoteRef{}
			for _, s := range j.Sources {
				refs = append(refs, QuoteRef{s.Path, s.Line, sum([]byte(s.Quote))})
			}
			slices.SortFunc(refs, func(x, y QuoteRef) int {
				return cmp.Or(cmp.Compare(x.Path, y.Path), cmp.Compare(x.Line, y.Line), cmp.Compare(x.QuoteSHA256, y.QuoteSHA256))
			})
			l.Journeys[j.ID] = &Linked{Title: j.Title, State: j.State, Kind: j.Kind,
				Platforms: sorted(j.Platforms), Requirements: sorted(j.Requirements),
				Issues: sorted(j.Issues), Workorders: sorted(j.Workorders), Definition: def, Sources: refs, Authority: authority(j, states)}
		}
	}
	reverse(l)
	return l, nil
}

func indexFile(flows, input, out string) error {
	areas, err := loadAreas(flows)
	if err != nil {
		return err
	}
	var p problems
	states := requirements(input, &p)
	if err := p.err(); err != nil {
		return err
	}
	l, err := buildLinks(areas, states)
	if err != nil {
		return err
	}
	return writeJSON(out, l)
}

type Workorder struct {
	ID           string   `json:"id"`
	Issues       []string `json:"issues"`
	Requirements []string `json:"requirements"`
	Landed       bool     `json:"landed"`
}

func shares(a, b []string) bool {
	return slices.ContainsFunc(a, func(x string) bool { return slices.Contains(b, x) })
}

// link merges the Workorders. A Workorder a journey names but the list lacks has not landed.
func link(l *Links, list []Workorder) error {
	var p problems
	landed := map[string]bool{}
	for _, w := range list {
		if _, ok := landed[w.ID]; ok || w.ID == "" {
			p.add("workorders: id %q is empty or repeated", w.ID)
		}
		landed[w.ID] = w.Landed
	}
	if err := p.err(); err != nil {
		return err
	}
	for _, j := range l.Journeys {
		ids := slices.Clone(j.Workorders)
		for _, w := range list {
			if shares(w.Issues, j.Issues) || shares(w.Requirements, j.Requirements) {
				ids = append(ids, w.ID)
			}
		}
		j.Workorders = sorted(ids)
		ready := !slices.ContainsFunc(j.Workorders, func(id string) bool { return !landed[id] })
		j.Ready = &ready
	}
	reverse(l)
	l.ClosesWhen = l.Issues
	return nil
}

func linkFile(linksPath, workorders, out string) error {
	var l Links
	var w struct {
		Workorders []Workorder `json:"workorders"`
	}
	var p problems
	if err := readStrict(linksPath, &l); err != nil {
		p.add("%v", err)
	}
	if err := readStrict(workorders, &w); err != nil {
		p.add("%v", err)
	}
	if err := p.err(); err != nil {
		return err
	}
	if err := link(&l, w.Workorders); err != nil {
		return err
	}
	return writeJSON(out, l)
}

type Run struct {
	Journey    string `json:"journey"`
	Definition string `json:"definition"`
	Binding    string `json:"binding"`
	Artifact   string `json:"artifact"`
	Runner     string `json:"runner"`
	Result     string `json:"result"`
}

type Pins struct {
	Artifact string            `json:"artifact"`
	Runner   string            `json:"runner"`
	Bindings map[string]string `json:"bindings"`
}

type Why struct {
	Journey string   `json:"journey"`
	Reasons []string `json:"reasons"`
}

type Plan struct {
	Run     []Why    `json:"run"`
	Reuse   []string `json:"reuse"`
	Waiting []string `json:"waiting"`
	NoTest  []string `json:"no_test"`
}

func affected(l *Links, runs []Run, pins Pins) Plan {
	plan := Plan{Run: []Why{}, Reuse: []string{}, Waiting: []string{}, NoTest: []string{}}
	var ids []string
	for id := range l.Journeys {
		ids = append(ids, id)
	}
	for _, id := range sorted(ids) {
		j := l.Journeys[id]
		if j.State != "current" {
			plan.NoTest = append(plan.NoTest, id)
			continue
		}
		if j.Ready != nil && !*j.Ready {
			plan.Waiting = append(plan.Waiting, id)
			continue
		}
		now := Run{Journey: id, Definition: j.Definition, Binding: pins.Bindings[id], Artifact: pins.Artifact, Runner: pins.Runner}
		var reasons []string
		// An empty pin would equal an empty field in the evidence.
		for name, pin := range map[string]string{"definition": now.Definition, "binding": now.Binding, "artifact": now.Artifact, "runner": now.Runner} {
			if pin == "" {
				reasons = append(reasons, "no current "+name+" hash")
			}
		}
		passed, same, seen := false, false, false
		var changed []string
		for _, r := range runs {
			if r.Journey != id {
				continue
			}
			seen = true
			var diff []string
			if r.Definition != now.Definition {
				diff = append(diff, "definition changed")
			}
			if r.Binding != now.Binding {
				diff = append(diff, "binding changed")
			}
			if r.Artifact != now.Artifact {
				diff = append(diff, "product artifact changed")
			}
			if r.Runner != now.Runner {
				diff = append(diff, "runner changed")
			}
			switch {
			case len(diff) > 0:
				changed = append(changed, diff...)
			case r.Result == "pass":
				same, passed = true, true
			default:
				same = true
				reasons = append(reasons, "a run of these inputs ended "+r.Result)
			}
		}
		switch {
		case !seen:
			reasons = append(reasons, "no evidence")
		case !same:
			reasons = append(reasons, changed...)
		}
		if len(reasons) == 0 && passed {
			plan.Reuse = append(plan.Reuse, id)
		} else {
			plan.Run = append(plan.Run, Why{id, sorted(reasons)})
		}
	}
	return plan
}

func affectedFile(linksPath, evidencePath, pinsPath, out string) error {
	var l Links
	var e struct {
		Runs []Run `json:"runs"`
	}
	var pins Pins
	var p problems
	if err := readStrict(linksPath, &l); err != nil {
		p.add("%v", err)
	}
	if err := readStrict(evidencePath, &e); err != nil {
		p.add("%v", err)
	}
	if err := readStrict(pinsPath, &pins); err != nil {
		p.add("%v", err)
	}
	if err := p.err(); err != nil {
		return err
	}
	return writeJSON(out, affected(&l, e.Runs, pins))
}
