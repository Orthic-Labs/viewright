package main

import (
	"bytes"
	"embed"
	"errors"
	"fmt"
	"go/format"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

//go:embed runtime/window.go.txt runtime/terminal.go.txt runtime/shared.go.txt
var runtimeFiles embed.FS

type TargetBinding struct {
	Selector string `json:"selector,omitempty"`
	Frame    string `json:"frame,omitempty"` // the selector of the frame that holds the element
	Text     string `json:"text,omitempty"`
	Nth      int    `json:"nth,omitempty"`
	Hold     string `json:"hold,omitempty"`
}

type Held struct {
	Hold string `json:"hold"`
}

type Bindings struct {
	Targets    map[string]TargetBinding `json:"targets"`
	Actions    map[string]Held          `json:"actions"`
	Outcomes   map[string]Held          `json:"outcomes"`
	Journeys   map[string]Held          `json:"journeys"`
	WindowHold string                   `json:"window_hold"`
}

// loadBindings reads one area's bindings; a key that matches nothing in the flows is refused.
func loadBindings(dir string, a *Area) (Bindings, error) {
	var b Bindings
	name := filepath.Join(dir, a.Area+".json")
	if _, err := os.Stat(name); errors.Is(err, fs.ErrNotExist) {
		return b, nil
	}
	if err := readStrict(name, &b); err != nil {
		return b, fmt.Errorf("bindings %w", err)
	}
	targets := map[string]*Target{}
	note := func(t *Target) {
		if t != nil {
			// One unknown label is enough to forbid matching by text.
			if old := targets[t.key()]; old == nil || old.LabelKnown == nil || *old.LabelKnown {
				targets[t.key()] = t
			}
		}
	}
	actions, journeys, outs := map[string]bool{}, map[string]bool{}, map[string]bool{}
	for _, x := range a.Actions {
		actions[x.ID] = true
		note(x.Target)
		note(x.ToTarget)
		for i, o := range x.Outcomes {
			outs[fmt.Sprintf("%s/%d", x.ID, i)] = true
			note(o.Target)
		}
	}
	for _, j := range a.Journeys {
		journeys[j.ID] = true
		n := 0
		for _, s := range j.Path {
			for _, o := range s.Outcomes {
				outs[fmt.Sprintf("%s/%d", j.ID, n)] = true
				n++
				note(o.Target)
			}
		}
	}
	var p problems
	where := "bindings " + a.Area
	for key, t := range b.Targets {
		switch flow := targets[key]; {
		case flow == nil:
			p.add("%s: no target %q in the flows", where, key)
		case t.Hold != "" && t.Selector == "" && t.Frame == "" && t.Text == "" && t.Nth == 0:
		case t.Hold != "" || t.Selector == "":
			p.add("%s: target %q needs either a selector or only a hold", where, key)
		case t.Text != "exact" && t.Text != "contains" && t.Text != "none":
			p.add("%s: target %q: text must be exact, contains or none", where, key)
		case t.Text != "none" && flow.LabelKnown != nil && !*flow.LabelKnown:
			p.add("%s: target %q has no known label, so text must be none", where, key)
		case t.Nth < 0:
			p.add("%s: target %q: nth starts at 1", where, key)
		}
	}
	known := func(kind string, m map[string]Held, ids map[string]bool) {
		for key, h := range m {
			if !ids[key] {
				p.add("%s: no %s %q in the flows", where, kind, key)
			}
			if h.Hold == "" {
				p.add("%s: %s %q has an empty hold", where, kind, key)
			}
		}
	}
	known("action", b.Actions, actions)
	known("outcome", b.Outcomes, outs)
	known("journey", b.Journeys, journeys)
	return b, p.err()
}

// terminalJourney reports that a person does all of it in a terminal. Looking alone is not a command.
func terminalJourney(a *Area, j Journey) bool {
	runs := false
	for _, s := range j.Path {
		do := a.action(s.Action).Do
		runs = runs || do == "run command"
		if do != "run command" && do != "look" && !strings.HasPrefix(do, "another program ") {
			return false
		}
	}
	return runs
}

// onlyOn is the file name part that keeps a journey of one system out of the other's build.
func onlyOn(j Journey) string {
	switch strings.Join(sorted(j.Platforms), ",") {
	case "windows":
		return "_windows"
	case "macos":
		return "_darwin"
	}
	return ""
}

type hold struct {
	Journey string `json:"journey"`
	Step    int    `json:"step"`
	Reason  string `json:"reason"`
	// Partial holds one outcome only: the rest of the journey runs, & its result is "partial", never a pass.
	Partial bool `json:"partial,omitempty"`
}

// commandWords splits a typed command line; double quotes hold a name with spaces together.
func commandWords(line string) ([]string, bool) {
	var out []string
	var word strings.Builder
	open, started := false, false
	for _, r := range line {
		switch {
		case r == '"':
			open, started = !open, true
		case r == ' ' && !open:
			if started {
				out = append(out, word.String())
			}
			word.Reset()
			started = false
		default:
			word.WriteRune(r)
			started = true
		}
	}
	if started {
		out = append(out, word.String())
	}
	return out, !open
}

// commandArgs turns a run command value into arguments, without the program's own name.
func commandArgs(v value, product string) (value, string) {
	out := value{kind: "list", list: slices.Clone(v.list)}
	switch v.kind {
	case "text":
		words, ok := commandWords(v.text)
		if !ok {
			return out, "the command line has a quote that does not end"
		}
		for _, w := range words {
			out.list = append(out.list, arg{text: w})
		}
	case "file":
		out.list = []arg{{text: v.text, file: true}}
	case "number", "bool":
		return out, "the command's arguments are not text"
	}
	// A person types the program's name first: "viewright-cli info a.md" for the product ViewRight.
	if len(out.list) > 0 && !out.list[0].file && strings.HasPrefix(strings.ToLower(out.list[0].text), strings.ToLower(product)) {
		out.list = out.list[1:]
	}
	return out, ""
}

// stepValue is the value the runtime gets and, when the step cannot run, why.
func stepValue(a *Area, x *Action, s Step, terminal bool) (value, string) {
	v := effective(x, s)
	files := len(v.files()) > 0 || s.File != ""
	needText := v.kind != "text" && v.kind != "number"
	needTarget := func() string {
		if x.Target == nil {
			return x.Do + " has no target"
		}
		return ""
	}
	switch x.Do {
	case "run command":
		return commandArgs(v, a.Product)
	case "click", "double-click", "right-click":
		return v, needTarget()
	case "choose":
		if needText {
			return v, "choose has no text value"
		}
		return v, needTarget()
	case "drag":
		if x.Target == nil || x.ToTarget == nil {
			return v, "drag needs a target and a to_target"
		}
	case "press", "type", "replace text", "select text", "resize window", "scroll":
		if needText {
			return v, x.Do + " has no text value"
		}
	case "open file", "open folder", "drop files":
		if !files && v.kind != "text" && v.kind != "list" {
			return v, x.Do + " names no file"
		}
	case "another program writes":
		if s.File == "" || needText {
			return v, "another program writes needs the step's file and a text value"
		}
	case "another program deletes":
		if s.File == "" && v.kind != "file" && v.kind != "text" {
			return v, "another program deletes names no file"
		}
	case "launch", "quit", "relaunch":
		if terminal {
			return v, x.Do + " is not a command line step"
		}
	case "look":
	default:
		return v, "unsupported action " + x.Do
	}
	return v, ""
}

func screenOutcome(see string) bool {
	return !strings.HasPrefix(see, "file ") && !strings.HasPrefix(see, "output ") && see != "exit code is"
}

func goValue(v value) string {
	s := fmt.Sprintf("value{kind: %q", v.kind)
	if v.kind != "list" {
		return s + fmt.Sprintf(", text: %q}", v.text)
	}
	s += ", list: []arg{"
	for _, a := range v.list {
		if a.file {
			s += fmt.Sprintf("{text: %q, file: true},", a.text)
		} else {
			s += fmt.Sprintf("{text: %q},", a.text)
		}
	}
	return s + "}}"
}

// fields writes the non-empty string fields of a Go literal.
func fields(b *strings.Builder, pairs ...string) {
	for i := 0; i < len(pairs); i += 2 {
		if pairs[i+1] != "" {
			fmt.Fprintf(b, "%s: %q,\n", pairs[i], pairs[i+1])
		}
	}
}

func goTarget(b *strings.Builder, name string, t *Target, bound Bindings) {
	if t == nil {
		return
	}
	tb := bound.Targets[t.key()]
	fmt.Fprintf(b, "%s: &target{role: %q, name: %q, in: %q, selector: %q, frame: %q, match: %q, nth: %d},\n",
		name, t.Role, t.Name, t.In, tb.Selector, tb.Frame, tb.Text, tb.Nth)
}

// applied is the part of the bindings that bears on one journey; its digest is the binding digest.
type applied struct {
	Area       string                   `json:"area"`
	Targets    map[string]TargetBinding `json:"targets"`
	Holds      map[string]string        `json:"holds"`
	WindowHold string                   `json:"window_hold"`
}

type Digests struct {
	Definition string `json:"definition"`
	Binding    string `json:"binding,omitempty"`
}

// emit returns one journey's test function, its holds and its digests.
func emit(a *Area, j Journey, b Bindings, terminal bool) (string, []hold, Digests, error) {
	def, err := definition(a, j)
	if err != nil {
		return "", nil, Digests{}, err
	}
	used := applied{Area: a.Area, Targets: map[string]TargetBinding{}, Holds: map[string]string{}}
	var holds []hold
	add := func(step int, reason string) {
		if reason != "" {
			holds = append(holds, hold{Journey: j.ID, Step: step, Reason: reason})
		}
	}
	bound := func(step int, key string, m map[string]Held) {
		if h, ok := m[key]; ok {
			used.Holds[a.Area+"/"+key] = h.Hold
			add(step, h.Hold)
		}
	}
	bound(0, j.ID, b.Journeys)
	if !terminal {
		used.WindowHold = b.WindowHold
		add(0, b.WindowHold)
	}
	var s strings.Builder
	fields(&s, "id", j.ID, "title", j.Title, "definition", def)
	fmt.Fprintf(&s, "platforms: []string{%s},\n", quoted(sorted(j.Platforms)))
	fmt.Fprintf(&s, "start: start{\nscreen: %q,\n", a.Area+"/"+j.Start.Screen)
	if len(j.Start.Files) > 0 {
		s.WriteString("files: []startFile{\n")
		for _, f := range j.Start.Files {
			switch {
			case f.Text != nil:
				fmt.Fprintf(&s, "{name: %q, text: %q},\n", f.Name, *f.Text)
			case f.Base64 != nil:
				fmt.Fprintf(&s, "{name: %q, base64: %q},\n", f.Name, *f.Base64)
			default:
				add(0, "the sample file "+f.Name+" must be supplied: "+f.Sample)
			}
		}
		s.WriteString("},\n")
	}
	if len(j.Start.Open) > 0 {
		fmt.Fprintf(&s, "open: []string{%s},\n", quoted(j.Start.Open))
		if terminal {
			add(0, "a command line journey cannot have files open in tabs")
		}
	}
	var facts []string
	for k := range j.Start.Facts {
		facts = append(facts, k)
	}
	if len(facts) > 0 {
		s.WriteString("facts: []fact{\n")
		for _, k := range sorted(facts) {
			v := fmt.Sprint(j.Start.Facts[k])
			kind := "text"
			switch j.Start.Facts[k].(type) {
			case bool:
				kind = "bool"
			case string:
			default:
				kind = "number"
			}
			fmt.Fprintf(&s, "{name: %q, kind: %q, value: %q},\n", k, kind, v)
			if terminal {
				add(0, "the start fact "+k+" = "+v+" cannot be arranged")
			}
		}
		s.WriteString("},\n")
	}
	s.WriteString("},\nsteps: []step{\n")
	extra := 0
	for i, st := range j.Path {
		n := i + 1
		x := a.action(st.Action)
		bound(n, x.ID, b.Actions)
		v, why := stepValue(a, x, st, terminal)
		add(n, why)
		s.WriteString("{\n")
		fields(&s, "action", a.Area+"/"+x.ID, "do", x.Do, "says", x.Says, "file", st.File, "picture", st.Picture)
		if v.kind != "" {
			fmt.Fprintf(&s, "value: %s,\n", goValue(v))
		}
		targetHold := func(t *Target) {
			if t == nil || terminal {
				return
			}
			tb, ok := b.Targets[t.key()]
			switch {
			case !ok:
				add(n, "no binding for target "+t.key())
				return
			case tb.Hold != "":
				add(n, tb.Hold)
			}
			used.Targets[t.key()] = tb
		}
		targetHold(x.Target)
		targetHold(x.ToTarget)
		if !terminal {
			goTarget(&s, "target", x.Target, b)
			goTarget(&s, "to", x.ToTarget, b)
		} else if st.Picture != "" {
			add(n, "a command line journey cannot take a picture")
		}
		s.WriteString("outcomes: []outcome{\n")
		for k, o := range outcomes(x, st) {
			key := fmt.Sprintf("%s/%d", x.ID, k)
			if k >= len(x.Outcomes) {
				key = fmt.Sprintf("%s/%d", j.ID, extra)
				extra++
			}
			unseen := ""
			if terminal {
				if h, ok := b.Outcomes[key]; ok {
					used.Holds[a.Area+"/"+key] = h.Hold
					unseen = h.Hold
				} else if screenOutcome(o.See) {
					unseen = "a command line journey cannot see the screen: " + sentence(o)
				}
				if unseen != "" {
					holds = append(holds, hold{Journey: j.ID, Step: n, Reason: unseen, Partial: true})
				}
			} else {
				bound(n, key, b.Outcomes)
				if o.See == "looks" {
					add(n, "only a person's eye can judge: "+sentence(o))
				}
			}
			targetHold(o.Target)
			s.WriteString("{\n")
			fields(&s, "see", o.See, "says", sentence(o), "file", o.File, "field", o.Field, "held", unseen)
			if v := parseValue(o.Value); v.kind != "" {
				fmt.Fprintf(&s, "value: %s,\n", goValue(v))
			}
			if !terminal {
				goTarget(&s, "target", o.Target, b)
			}
			if o.WithinMS != nil {
				fmt.Fprintf(&s, "timed: true, within: %d,\n", *o.WithinMS)
			}
			s.WriteString("},\n")
		}
		s.WriteString("},\n},\n")
	}
	s.WriteString("},\n")
	digests := Digests{Definition: def}
	if digests.Binding, err = canonical(used); err != nil {
		return "", nil, digests, err
	}
	fields(&s, "binding", digests.Binding)
	var reasons []string
	for _, h := range holds {
		if !h.Partial {
			reasons = append(reasons, fmt.Sprintf("step %d: %s", h.Step, h.Reason))
		}
	}
	if len(reasons) > 0 {
		fmt.Fprintf(&s, "holds: []string{%s},\n", quoted(reasons))
	}
	code := fmt.Sprintf("\nfunc %s(t *testing.T) {\nplay(t, journey{\n%s})\n}\n", testName(j.ID), s.String())
	return code, holds, digests, nil
}

func testName(id string) string { return "Test" + strings.ReplaceAll(id, "-", "_") }

func quoted(s []string) string {
	var out []string
	for _, x := range s {
		out = append(out, fmt.Sprintf("%q", x))
	}
	return strings.Join(out, ", ")
}

func toml(s string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, r := range s {
		switch {
		case r == '"' || r == '\\':
			b.WriteByte('\\')
			b.WriteRune(r)
		case r < 0x20 || r == 0x7f:
			fmt.Fprintf(&b, "\\u%04X", r)
		default:
			b.WriteRune(r)
		}
	}
	b.WriteByte('"')
	return b.String()
}

func entry(b *strings.Builder, id, title string, platforms []string, surface, batch, reset, pkg, test string) {
	var p []string
	for _, x := range platforms {
		p = append(p, toml(x))
	}
	fmt.Fprintf(b, "[[journey]]\nid = %s\ntitle = %s\nplatforms = [%s]\nsurface = %s\ntier = \"fast\"\nclass = \"core\"\nbatch = %s\nreset = %s\ngo = { output = \"qa-go/viewright-flows-%s\", dir = \"qa/go/flows/%s\", test = %s }\n\n",
		toml(id), toml(title), strings.Join(p, ", "), toml(surface), toml(batch), toml(reset), pkg, pkg, test)
}

type listed struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Question string `json:"question,omitempty"`
}

// Frozen is OUT/plan.json. The plan.go files carry its digest and so are not listed in it.
type Frozen struct {
	Flows     map[string]string  `json:"flows"`
	Bindings  map[string]string  `json:"bindings"`
	Runtime   map[string]string  `json:"runtime"`
	Generated map[string]string  `json:"generated"`
	Journeys  map[string]Digests `json:"journeys"`
}

func hashFiles(dir string) (map[string]string, error) {
	names, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		return nil, err
	}
	out := map[string]string{}
	for _, name := range names {
		data, err := os.ReadFile(name)
		if err != nil {
			return nil, fmt.Errorf("%s: cannot read", filepath.Base(name))
		}
		out[filepath.Base(name)] = sum(data)
	}
	return out, nil
}

var generated = regexp.MustCompile(`^[a-z]+_journeys(_windows|_darwin)?_test\.go$`)

func generate(flows, bindings, out, manifest string) error {
	areas, err := loadAreas(flows)
	if err != nil {
		return err
	}
	if info, err := os.Stat(bindings); err != nil || !info.IsDir() {
		return errors.New("generate: the bindings folder does not exist")
	}
	var p problems
	bound := map[string]Bindings{}
	known := map[string]bool{}
	for _, a := range areas {
		known[a.Area+".json"] = true
		b, err := loadBindings(bindings, a)
		if err != nil {
			p.add("%v", err)
		}
		bound[a.Area] = b
	}
	files, err := filepath.Glob(filepath.Join(bindings, "*.json"))
	if err != nil {
		return err
	}
	for _, f := range files {
		if !known[filepath.Base(f)] {
			p.add("bindings %s: no such area", filepath.Base(f))
		}
	}
	if err := p.err(); err != nil {
		return err
	}
	// Everything is built before anything is written.
	frozen := Frozen{Runtime: map[string]string{}, Generated: map[string]string{}, Journeys: map[string]Digests{}}
	if frozen.Flows, err = hashFiles(flows); err != nil {
		return err
	}
	if frozen.Bindings, err = hashFiles(bindings); err != nil {
		return err
	}
	output := map[string][]byte{}
	pending, disputed, holds := []listed{}, []listed{}, []hold{}
	var toTOML strings.Builder
	for _, a := range areas {
		code := map[[2]string]string{}    // package & system -> functions
		terminal := map[string][]string{} // platforms -> test names
		var window []Journey
		journeys := slices.Clone(a.Journeys)
		slices.SortFunc(journeys, func(x, y Journey) int { return strings.Compare(x.ID, y.ID) })
		for _, j := range journeys {
			if j.State != "current" {
				def, err := definition(a, j)
				if err != nil {
					return err
				}
				frozen.Journeys[j.ID] = Digests{Definition: def}
				if j.State == "pending" {
					pending = append(pending, listed{ID: j.ID, Title: j.Title})
				} else {
					disputed = append(disputed, listed{ID: j.ID, Title: j.Title, Question: j.Question})
				}
				continue
			}
			isTerminal := terminalJourney(a, j)
			fn, h, digests, err := emit(a, j, bound[a.Area], isTerminal)
			if err != nil {
				return err
			}
			frozen.Journeys[j.ID] = digests
			holds = append(holds, h...)
			pkg := "window"
			if isTerminal {
				pkg = "terminal"
				key := strings.Join(sorted(j.Platforms), ",")
				terminal[key] = append(terminal[key], testName(j.ID))
			} else {
				window = append(window, j)
			}
			code[[2]string{pkg, onlyOn(j)}] += fn
		}
		for at, fns := range code {
			pkg := at[0]
			src := "// Code generated by flowkit. DO NOT EDIT.\n\npackage " + pkg + "\n\nimport \"testing\"\n" + fns
			formatted, err := format.Source([]byte(src))
			if err != nil {
				return fmt.Errorf("generate %s %s: %w", pkg, a.Area, err)
			}
			output[pkg+"/"+strings.ToLower(a.Area)+"_journeys"+at[1]+"_test.go"] = formatted
		}
		var sets []string
		for k := range terminal {
			sets = append(sets, k)
		}
		slices.Sort(sets)
		for _, k := range sets {
			id := "flow-terminal-" + strings.ToLower(a.Area)
			if len(sets) > 1 {
				id += "-" + strings.ReplaceAll(k, ",", "-")
			}
			list := "[\n"
			for _, name := range terminal[k] {
				list += "  " + toml(name) + ",\n"
			}
			entry(&toTOML, id, "User flows, terminal: "+a.Title, strings.Split(k, ","), "engine", "flows-terminal", "read-only", "terminal", list+"]")
		}
		for _, j := range window {
			name := testName(j.ID)
			entry(&toTOML, "flow-"+strings.ToLower(j.ID), j.Title, sorted(j.Platforms), "dev", "flows-window", "verified", "window", toml(name))
		}
	}
	for pkg, names := range map[string][]string{"window": {"window", "shared"}, "terminal": {"terminal", "shared"}} {
		for _, name := range names {
			source := "runtime/" + name + ".go.txt"
			data, err := runtimeFiles.ReadFile(source)
			if err != nil {
				return err
			}
			data = bytes.ReplaceAll(data, []byte("\r\n"), []byte("\n"))
			frozen.Runtime[source] = sum(data)
			data = bytes.Replace(data, []byte("\npackage runtime\n"), []byte("\npackage "+pkg+"\n"), 1)
			output[pkg+"/"+name+".go"] = data
		}
	}
	for name, data := range output {
		frozen.Generated[name] = sum(data)
	}
	plan, err := encode(frozen, "  ")
	if err != nil {
		return err
	}
	output["plan.json"] = plan
	for _, pkg := range []string{"window", "terminal"} {
		output[pkg+"/plan.go"] = []byte(fmt.Sprintf("// Code generated by flowkit. DO NOT EDIT.\n\npackage %s\n\n// planDigest is the SHA-256 of plan.json.\nconst planDigest = %q\n", pkg, sum(plan)))
	}
	// Old journey files of a removed area must not stay and run.
	for _, pkg := range []string{"window", "terminal"} {
		old, err := os.ReadDir(filepath.Join(out, pkg))
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
		for _, f := range old {
			if generated.MatchString(f.Name()) {
				if err := os.Remove(filepath.Join(out, pkg, f.Name())); err != nil {
					return err
				}
			}
		}
	}
	for name, data := range output {
		if err := writeFile(filepath.Join(out, name), data); err != nil {
			return err
		}
	}
	slices.SortFunc(pending, func(x, y listed) int { return strings.Compare(x.ID, y.ID) })
	slices.SortFunc(disputed, func(x, y listed) int { return strings.Compare(x.ID, y.ID) })
	slices.SortStableFunc(holds, func(x, y hold) int {
		if c := strings.Compare(x.Journey, y.Journey); c != 0 {
			return c
		}
		return x.Step - y.Step
	})
	for name, v := range map[string]any{"pending.json": pending, "disputed.json": disputed, "hold.json": holds} {
		if err := writeJSON(filepath.Join(out, name), v); err != nil {
			return err
		}
	}
	return writeFile(manifest, []byte(strings.TrimRight(toTOML.String(), "\n")+"\n"))
}
