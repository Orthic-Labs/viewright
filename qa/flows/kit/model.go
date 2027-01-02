package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"path"
	"path/filepath"
	"slices"
	"strings"
)

type Source struct {
	Path  string `json:"path"`
	Line  int    `json:"line"`
	Quote string `json:"quote"`
	Kind  string `json:"kind"`
	Dated string `json:"dated,omitempty"`
}

type Screen struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	Shows []string `json:"shows"`
}

type Target struct {
	Role       string `json:"role"`
	Name       string `json:"name"`
	In         string `json:"in,omitempty"`
	LabelKnown *bool  `json:"label_known,omitempty"`
}

func (t Target) key() string { return t.Role + "|" + t.Name + "|" + t.In }

type Outcome struct {
	See      string          `json:"see"`
	Target   *Target         `json:"target,omitempty"`
	File     string          `json:"file,omitempty"`
	Field    string          `json:"field,omitempty"`
	Value    json.RawMessage `json:"value,omitempty"`
	WithinMS *int            `json:"within_ms,omitempty"`
}

type Action struct {
	ID         string          `json:"id"`
	From       string          `json:"from"`
	To         string          `json:"to"`
	Do         string          `json:"do"`
	Target     *Target         `json:"target,omitempty"`
	ToTarget   *Target         `json:"to_target,omitempty"`
	Value      json.RawMessage `json:"value,omitempty"`
	TakesValue bool            `json:"takes_value,omitempty"`
	Says       string          `json:"says"`
	Outcomes   []Outcome       `json:"outcomes"`
}

type Step struct {
	Action   string          `json:"action"`
	Value    json.RawMessage `json:"value,omitempty"`
	File     string          `json:"file,omitempty"`
	Outcomes []Outcome       `json:"outcomes,omitempty"`
	Picture  string          `json:"picture,omitempty"`
}

type StartFile struct {
	Name   string  `json:"name"`
	Text   *string `json:"text,omitempty"`
	Base64 *string `json:"base64,omitempty"`
	Sample string  `json:"sample,omitempty"`
}

type Start struct {
	Screen string         `json:"screen"`
	Files  []StartFile    `json:"files,omitempty"`
	Open   []string       `json:"open,omitempty"`
	Facts  map[string]any `json:"facts,omitempty"`
}

type Journey struct {
	ID           string   `json:"id"`
	Title        string   `json:"title"`
	Actor        string   `json:"actor"`
	Goal         string   `json:"goal"`
	State        string   `json:"state"`
	Kind         string   `json:"kind"`
	Question     string   `json:"question,omitempty"`
	Platforms    []string `json:"platforms"`
	Start        Start    `json:"start"`
	Path         []Step   `json:"path"`
	Requirements []string `json:"requirements"`
	Issues       []string `json:"issues"`
	Workorders   []string `json:"workorders"`
	Sources      []Source `json:"sources"`
}

type Area struct {
	SchemaRef string    `json:"$schema,omitempty"`
	Schema    string    `json:"schema"`
	Product   string    `json:"product"`
	Area      string    `json:"area"`
	Title     string    `json:"title"`
	Screens   []Screen  `json:"screens"`
	Actions   []Action  `json:"actions"`
	Journeys  []Journey `json:"journeys"`
}

func (a *Area) action(id string) *Action {
	for i := range a.Actions {
		if a.Actions[i].ID == id {
			return &a.Actions[i]
		}
	}
	return nil
}

func (a *Area) screen(id string) *Screen {
	for i := range a.Screens {
		if a.Screens[i].ID == id {
			return &a.Screens[i]
		}
	}
	return nil
}

// arg is one text or one file name.
type arg struct {
	text string
	file bool
}

// value is a decoded flow value; kind is "" (absent), "invalid", "text", "number", "bool", "file" or "list".
type value struct {
	kind string
	text string
	list []arg
}

func fileName(v any) (string, bool) {
	m, ok := v.(map[string]any)
	if !ok || len(m) != 1 {
		return "", false
	}
	name, ok := m["file"].(string)
	return name, ok
}

func parseValue(raw json.RawMessage) value {
	if len(raw) == 0 {
		return value{}
	}
	var v any
	d := json.NewDecoder(bytes.NewReader(raw))
	d.UseNumber()
	if d.Decode(&v) != nil {
		return value{kind: "invalid"}
	}
	switch v := v.(type) {
	case string:
		return value{kind: "text", text: v}
	case json.Number:
		return value{kind: "number", text: v.String()}
	case bool:
		return value{kind: "bool", text: fmt.Sprint(v)}
	case map[string]any:
		if name, ok := fileName(v); ok {
			return value{kind: "file", text: name}
		}
	case []any:
		out := value{kind: "list"}
		for _, item := range v {
			if text, ok := item.(string); ok {
				out.list = append(out.list, arg{text: text})
			} else if name, ok := fileName(item); ok {
				out.list = append(out.list, arg{text: name, file: true})
			} else {
				return value{kind: "invalid"}
			}
		}
		return out
	}
	return value{kind: "invalid"}
}

func (v value) files() []string {
	var out []string
	if v.kind == "file" {
		out = append(out, v.text)
	}
	for _, a := range v.list {
		if a.file {
			out = append(out, a.text)
		}
	}
	return out
}

func (v value) String() string {
	switch v.kind {
	case "file":
		return "the file " + v.text
	case "list":
		var s []string
		for _, a := range v.list {
			s = append(s, a.text)
		}
		return strings.Join(s, " ")
	}
	return v.text
}

// effective is the value a step runs with.
func effective(a *Action, s Step) value {
	if a.TakesValue {
		return parseValue(s.Value)
	}
	return parseValue(a.Value)
}

func outcomes(a *Action, s Step) []Outcome {
	return append(slices.Clone(a.Outcomes), s.Outcomes...)
}

// loadAreas reads every flow file and checks the graph, so no command builds from broken flows.
func loadAreas(dir string) ([]*Area, error) {
	names, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		return nil, err
	}
	if len(names) == 0 {
		return nil, fmt.Errorf("no flow files (*.json) in the flows folder")
	}
	slices.Sort(names)
	var p problems
	var areas []*Area
	for _, name := range names {
		a := &Area{}
		if err := readStrict(name, a); err != nil {
			p.add("%v", err)
			continue
		}
		if want := strings.TrimSuffix(filepath.Base(name), ".json"); a.Area != want {
			p.add("%s: area %q does not match the file name", filepath.Base(name), a.Area)
		}
		areas = append(areas, a)
	}
	checkGraph(areas, &p)
	return areas, p.err()
}

func localName(name string) bool {
	return name != "" && !strings.ContainsAny(name, `\:`) && filepath.IsLocal(name)
}

func checkGraph(areas []*Area, p *problems) {
	journeys := map[string]string{}
	unique := func(seen map[string]string, kind, id, area string) {
		if other, ok := seen[id]; ok {
			p.add("%s: %s id %q is already used in %s", area, kind, id, other)
			return
		}
		seen[id] = area
	}
	for _, a := range areas {
		// Screen and action ids are unique within their area; journey ids across all.
		screens, actions := map[string]string{}, map[string]string{}
		for _, s := range a.Screens {
			unique(screens, "screen", s.ID, a.Area)
		}
		usedScreen, usedAction := map[string]bool{}, map[string]bool{}
		for _, x := range a.Actions {
			unique(actions, "action", x.ID, a.Area)
			for _, s := range []string{x.From, x.To} {
				if a.screen(s) == nil {
					p.add("%s: action %s: no screen %q", a.Area, x.ID, s)
				}
			}
			if parseValue(x.Value).kind == "invalid" {
				p.add("%s: action %s: the value has a wrong form", a.Area, x.ID)
			}
			for _, o := range x.Outcomes {
				checkOutcome(o, a.Area+": action "+x.ID, p)
			}
		}
		for _, j := range a.Journeys {
			unique(journeys, "journey", j.ID, a.Area)
			if !strings.HasPrefix(j.ID, "UJ-"+a.Area+"-") {
				p.add("%s: journey %s does not carry the area", a.Area, j.ID)
			}
			switch j.State {
			case "current", "pending":
				if len(j.Path) == 0 {
					p.add("%s: a %s journey needs a path", j.ID, j.State)
				}
			case "disputed":
				if len(j.Path) != 0 {
					p.add("%s: a disputed journey has an empty path", j.ID)
				}
			default:
				p.add("%s: unknown state %q", j.ID, j.State)
			}
			if a.screen(j.Start.Screen) == nil {
				p.add("%s: no start screen %q", j.ID, j.Start.Screen)
			}
			usedScreen[j.Start.Screen] = true
			at := j.Start.Screen
			for i, s := range j.Path {
				x := a.action(s.Action)
				if x == nil {
					p.add("%s step %d: no action %q", j.ID, i+1, s.Action)
					at = ""
					continue
				}
				usedAction[x.ID], usedScreen[x.From], usedScreen[x.To] = true, true, true
				if at != "" && x.From != at {
					p.add("%s step %d: path is broken: %s starts on %q, not on %q", j.ID, i+1, x.ID, x.From, at)
				}
				at = x.To
				if x.TakesValue && len(s.Value) == 0 {
					p.add("%s step %d: %s needs a value", j.ID, i+1, x.ID)
				}
				if !x.TakesValue && len(s.Value) != 0 {
					p.add("%s step %d: %s takes no value", j.ID, i+1, x.ID)
				}
				if parseValue(s.Value).kind == "invalid" {
					p.add("%s step %d: the value has a wrong form", j.ID, i+1)
				}
				for _, o := range s.Outcomes {
					checkOutcome(o, fmt.Sprintf("%s step %d", j.ID, i+1), p)
				}
				if j.State != "disputed" && len(outcomes(x, s)) == 0 {
					p.add("%s step %d: no outcome", j.ID, i+1)
				}
			}
			checkFiles(a, j, p)
		}
		for _, s := range a.Screens {
			if !usedScreen[s.ID] {
				p.add("%s: screen %s is not used", a.Area, s.ID)
			}
		}
		for _, x := range a.Actions {
			if !usedAction[x.ID] {
				p.add("%s: action %s is not used", a.Area, x.ID)
			}
		}
	}
}

// checkOutcome refuses checks that would be true of anything.
func checkOutcome(o Outcome, where string, p *problems) {
	v := parseValue(o.Value)
	if v.kind == "invalid" {
		p.add("%s: the value of %q has a wrong form", where, o.See)
	}
	if !strings.Contains(o.See, "contain") {
		return
	}
	empty := v.kind == "" || (v.kind == "list" && len(v.list) == 0) || (v.kind != "list" && v.text == "")
	for _, a := range v.list {
		empty = empty || a.text == ""
	}
	if empty {
		p.add("%s: %q needs a value that is not empty", where, o.See)
	}
}

// checkFiles requires each named file to be a start file or made by an earlier step.
func checkFiles(a *Area, j Journey, p *problems) {
	known, start := map[string]bool{}, map[string]bool{}
	know := func(name string) {
		for ; name != "." && name != "/" && name != ""; name = path.Dir(name) {
			known[name] = true
		}
	}
	for _, f := range j.Start.Files {
		if !localName(f.Name) {
			p.add("%s: file name %q leaves the work folder", j.ID, f.Name)
		}
		start[f.Name] = true
		know(f.Name)
	}
	for _, name := range j.Start.Open {
		if !known[name] {
			p.add("%s: open file %q is not in start.files", j.ID, name)
		}
	}
	for i, s := range j.Path {
		x := a.action(s.Action)
		if x == nil {
			continue
		}
		var made []string
		if x.Do == "another program writes" && s.File != "" {
			made = append(made, s.File)
		}
		refs := effective(x, s).files()
		if s.File != "" {
			refs = append(refs, s.File)
		}
		for _, o := range outcomes(x, s) {
			v := parseValue(o.Value)
			refs = append(refs, v.files()...)
			if o.See == "file is" && v.kind == "file" && !start[v.text] {
				p.add("%s step %d: %q compares with a file that is not in start.files", j.ID, i+1, v.text)
			}
			if o.File == "" {
				continue
			}
			if !localName(o.File) {
				p.add("%s step %d: file name %q leaves the work folder", j.ID, i+1, o.File)
			}
			switch o.See {
			case "file exists", "file is", "file contains":
				made = append(made, o.File)
			case "file absent":
			case "file unchanged":
				if !known[o.File] {
					p.add("%s step %d: %q cannot be unchanged, it does not exist before the step", j.ID, i+1, o.File)
				}
			default:
				refs = append(refs, o.File)
			}
		}
		for _, name := range refs {
			if !localName(name) {
				p.add("%s step %d: file name %q leaves the work folder", j.ID, i+1, name)
			} else if !known[name] && !slices.Contains(made, name) {
				p.add("%s step %d: file %q is not in start.files and no earlier step makes it", j.ID, i+1, name)
			}
		}
		for _, name := range made {
			know(name)
		}
	}
}
