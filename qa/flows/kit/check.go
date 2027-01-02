package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

// pattern adds leading negative look-aheads ("^(?!a)(?!b)rest") to Go's regexp; the schema uses them.
type pattern struct {
	source string
	not    []*regexp.Regexp
	rest   *regexp.Regexp
}

func (p *pattern) String() string { return p.source }

func (p *pattern) MatchString(s string) bool {
	for _, n := range p.not {
		if n.MatchString(s) {
			return false
		}
	}
	return p.rest.MatchString(s)
}

func compilePattern(source string) (jsonschema.Regexp, error) {
	p := &pattern{source: source}
	rest := source
	for strings.HasPrefix(rest, "^(?!") {
		depth, end := 1, -1
		for i := 4; i < len(rest) && end < 0; i++ {
			switch rest[i] {
			case '\\':
				i++
			case '(':
				depth++
			case ')':
				if depth--; depth == 0 {
					end = i
				}
			}
		}
		if end < 0 {
			return nil, fmt.Errorf("unclosed look-ahead in %q", source)
		}
		n, err := regexp.Compile("^(?:" + rest[4:end] + ")")
		if err != nil {
			return nil, err
		}
		p.not = append(p.not, n)
		rest = "^" + rest[end+1:]
	}
	r, err := regexp.Compile(rest)
	if err != nil {
		return nil, err
	}
	p.rest = r
	return p, nil
}

func validate(schemaPath, flows string) error {
	data, err := os.ReadFile(schemaPath)
	if err != nil {
		return fmt.Errorf("cannot read the schema")
	}
	doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	if err != nil {
		return fmt.Errorf("schema: %w", err)
	}
	// A fixed address keeps machine paths out of the messages.
	const address = "https://flowkit.invalid/flow.schema.json"
	c := jsonschema.NewCompiler()
	c.UseRegexpEngine(compilePattern)
	if err := c.AddResource(address, doc); err != nil {
		return fmt.Errorf("schema: %w", err)
	}
	schema, err := c.Compile(address)
	if err != nil {
		return fmt.Errorf("schema: %w", err)
	}
	names, err := filepath.Glob(filepath.Join(flows, "*.json"))
	if err != nil {
		return err
	}
	slices.Sort(names)
	var p problems
	for _, name := range names {
		data, err := os.ReadFile(name)
		if err != nil {
			p.add("%s: cannot read", filepath.Base(name))
			continue
		}
		v, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
		if err == nil {
			err = schema.Validate(v)
		}
		if err != nil {
			p.add("%s: %v", filepath.Base(name), err)
		}
	}
	return p.err()
}

func fold(s string) string { return strings.Join(strings.Fields(s), " ") }

// requirements reads the id and state of every JSON requirement object in the product files.
func requirements(input string, p *problems) map[string]string {
	idText := regexp.MustCompile(`"id"\s*:\s*"(VR-[A-Z]{2,8}-\d{3})"`)
	states := map[string]string{}
	set := func(id, state string) {
		old, ok := states[id]
		if ok && old != "" && state != "" && old != state {
			p.add("input: requirement %s has two states", id)
		}
		if !ok || state != "" {
			states[id] = state
		}
	}
	var walk func(any)
	walk = func(v any) {
		switch v := v.(type) {
		case map[string]any:
			if id, _ := v["id"].(string); strings.HasPrefix(id, "VR-") {
				state, _ := v["state"].(string)
				set(id, state)
			}
			for _, x := range v {
				walk(x)
			}
		case []any:
			for _, x := range v {
				walk(x)
			}
		}
	}
	names, _ := filepath.Glob(filepath.Join(input, "structured", "product", "*.md"))
	slices.Sort(names)
	for _, name := range names {
		data, err := os.ReadFile(name)
		if err != nil {
			p.add("input: cannot read %s", filepath.Base(name))
			continue
		}
		for i := 0; i < len(data); i++ {
			if data[i] != '{' && data[i] != '[' {
				continue
			}
			d := json.NewDecoder(bytes.NewReader(data[i:]))
			var v any
			if d.Decode(&v) == nil {
				walk(v)
				i += int(d.InputOffset()) - 1
			}
		}
		// An id outside readable JSON exists but has no state.
		for _, m := range idText.FindAllSubmatch(data, -1) {
			set(string(m[1]), "")
		}
	}
	if len(states) == 0 {
		p.add("input: no requirement ids in structured/product/*.md")
	}
	return states
}

func checkInput(input string, areas []*Area) error {
	var p problems
	states := requirements(input, &p)
	lines := map[string][]string{}
	for _, a := range areas {
		for _, j := range a.Journeys {
			approved := false
			for _, id := range j.Requirements {
				state, ok := states[id]
				if !ok {
					p.add("%s: requirement %s is not in the input", j.ID, id)
				}
				approved = approved || state == "current"
			}
			for _, s := range j.Sources {
				approved = approved || s.Kind == "decision"
				if !localName(s.Path) {
					p.add("%s: source path %q must be relative to the input folder", j.ID, s.Path)
					continue
				}
				text, ok := lines[s.Path]
				if !ok {
					data, err := os.ReadFile(filepath.Join(input, s.Path))
					if err == nil {
						text = strings.Split(string(data), "\n")
					}
					lines[s.Path] = text
				}
				switch {
				case text == nil:
					p.add("%s: source %s does not exist", j.ID, s.Path)
				case s.Line < 1 || s.Line > len(text):
					p.add("%s: source %s has no line %d", j.ID, s.Path, s.Line)
				case fold(s.Quote) == "" || !strings.Contains(fold(text[s.Line-1]), fold(s.Quote)):
					p.add("%s: quote %q is not on %s line %d", j.ID, s.Quote, s.Path, s.Line)
				}
			}
			if j.State == "current" && !approved {
				p.add("%s: current, but no requirement is current and no source is a decision", j.ID)
			}
		}
	}
	return p.err()
}

func check(schema, input, flows string) error {
	var p problems
	if err := validate(schema, flows); err != nil {
		p.add("%v", err)
	}
	areas, err := loadAreas(flows)
	if err != nil {
		p.add("%v", err)
	}
	if err := checkInput(input, areas); err != nil {
		p.add("%v", err)
	}
	return p.err()
}
