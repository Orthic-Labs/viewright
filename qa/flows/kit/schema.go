package main

// A validator for the keywords flow.schema.json uses. Every other keyword, and every
// keyword with a value of the wrong form, is an error, so no rule is silently skipped.

import (
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

type node struct {
	never                      bool
	ref                        *node
	types                      []string
	constant                   []any // empty or the one const value
	enum                       []any
	pattern                    string
	match                      func(string) bool
	minLength, minItems        *int
	maxItems                   *int
	minimum                    *big.Rat
	unique                     bool
	required                   []string
	properties                 map[string]*node
	additional, items          *node
	oneOf, allOf               []*node
	condition, then, otherwise *node
}

// lookAheads are the patterns Go's regexp cannot compile, chosen by their exact text.
var lookAheads = map[string]func(string) bool{
	`^(?!/)(?!.*\.\.)[^\\:]+$`: relativeName,
}

func relativeName(s string) bool {
	return s != "" && !strings.HasPrefix(s, "/") && !strings.Contains(s, "..") && !strings.ContainsAny(s, `\:`)
}

var escapePointer = strings.NewReplacer("~", "~0", "/", "~1")

type compiler struct {
	root any
	done map[string]*node
}

// at compiles the schema at a pointer such as "#/$defs/slug"; each is compiled once.
func (c *compiler) at(pointer string) (*node, error) {
	if n := c.done[pointer]; n != nil {
		return n, nil
	}
	rest, ok := strings.CutPrefix(pointer, "#")
	if !ok || (rest != "" && rest[0] != '/') {
		return nil, fmt.Errorf("%s: $ref must start with #/", pointer)
	}
	v := c.root
	for _, part := range strings.Split(rest, "/")[1:] {
		if list, isList := v.([]any); isList {
			i, err := strconv.Atoi(part)
			if err != nil || i < 0 || i >= len(list) {
				return nil, fmt.Errorf("%s: nothing is there", pointer)
			}
			v = list[i]
			continue
		}
		m, ok := v.(map[string]any)
		part = strings.ReplaceAll(strings.ReplaceAll(part, "~1", "/"), "~0", "~")
		if !ok || m[part] == nil {
			return nil, fmt.Errorf("%s: nothing is there", pointer)
		}
		v = m[part]
	}
	n := &node{}
	c.done[pointer] = n
	return n, c.fill(n, v, pointer)
}

func (c *compiler) fill(n *node, v any, pointer string) error {
	if allowed, ok := v.(bool); ok {
		n.never = !allowed
		return nil
	}
	m, ok := v.(map[string]any)
	if !ok {
		return fmt.Errorf("%s: a schema is an object or a boolean", pointer)
	}
	var keys []string
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	for _, key := range keys {
		if err := c.keyword(n, key, m[key], pointer+"/"+escapePointer.Replace(key)); err != nil {
			return err
		}
	}
	return nil
}

func (c *compiler) keyword(n *node, key string, v any, pointer string) error {
	bad := fmt.Errorf("%s: the value of %q has a wrong form", pointer, key)
	texts := func(v any) ([]string, error) {
		items, ok := v.([]any)
		if !ok {
			return nil, bad
		}
		var out []string
		for _, x := range items {
			s, ok := x.(string)
			if !ok {
				return nil, bad
			}
			out = append(out, s)
		}
		return out, nil
	}
	count := func() (*int, error) {
		x, ok := v.(json.Number)
		if !ok {
			return nil, bad
		}
		i, err := strconv.Atoi(x.String())
		if err != nil || i < 0 {
			return nil, bad
		}
		return &i, nil
	}
	sub := func() (*node, error) { return c.at(pointer) }
	list := func() ([]*node, error) {
		items, ok := v.([]any)
		if !ok || len(items) == 0 {
			return nil, bad
		}
		var out []*node
		for i, x := range items {
			child := &node{}
			if err := c.fill(child, x, fmt.Sprintf("%s/%d", pointer, i)); err != nil {
				return nil, err
			}
			out = append(out, child)
		}
		return out, nil
	}
	named := func() (map[string]*node, error) {
		m, ok := v.(map[string]any)
		if !ok {
			return nil, bad
		}
		out := map[string]*node{}
		for name := range m {
			child, err := c.at(pointer + "/" + escapePointer.Replace(name))
			if err != nil {
				return nil, err
			}
			out[name] = child
		}
		return out, nil
	}
	var err error
	switch key {
	case "$schema", "$id", "title", "description":
	case "$defs":
		_, err = named()
	case "$ref":
		s, ok := v.(string)
		if !ok {
			return bad
		}
		n.ref, err = c.at(s)
	case "type":
		if s, ok := v.(string); ok {
			n.types = []string{s}
		} else if n.types, err = texts(v); err != nil {
			return err
		}
		for _, t := range n.types {
			if !slices.Contains([]string{"object", "array", "string", "number", "integer", "boolean", "null"}, t) {
				return bad
			}
		}
		if len(n.types) == 0 {
			return bad
		}
	case "const":
		n.constant = []any{v}
	case "enum":
		items, ok := v.([]any)
		if !ok || len(items) == 0 {
			return bad
		}
		n.enum = items
	case "pattern":
		s, ok := v.(string)
		if !ok {
			return bad
		}
		n.pattern = s
		if n.match = lookAheads[s]; n.match == nil {
			r, err := regexp.Compile(s)
			if err != nil {
				return fmt.Errorf("%s: pattern %q does not compile: %w", pointer, s, err)
			}
			n.match = r.MatchString
		}
	case "minLength":
		n.minLength, err = count()
	case "minItems":
		n.minItems, err = count()
	case "maxItems":
		n.maxItems, err = count()
	case "minimum":
		x, ok := v.(json.Number)
		if !ok {
			return bad
		}
		if n.minimum, ok = new(big.Rat).SetString(x.String()); !ok {
			return bad
		}
	case "uniqueItems":
		b, ok := v.(bool)
		if !ok {
			return bad
		}
		n.unique = b
	case "required":
		n.required, err = texts(v)
	case "properties":
		n.properties, err = named()
	case "additionalProperties":
		n.additional, err = sub()
	case "items":
		n.items, err = sub()
	case "oneOf":
		n.oneOf, err = list()
	case "allOf":
		n.allOf, err = list()
	case "if":
		n.condition, err = sub()
	case "then":
		n.then, err = sub()
	case "else":
		n.otherwise, err = sub()
	default:
		return fmt.Errorf("%s: unknown keyword %q", pointer, key)
	}
	return err
}

// loadSchema compiles a whole schema document.
func loadSchema(data []byte) (*node, error) {
	var doc any
	if err := parseStrict(data, &doc); err != nil {
		return nil, err
	}
	c := &compiler{root: doc, done: map[string]*node{}}
	return c.at("#")
}

func typeIs(v any, name string) bool {
	switch v := v.(type) {
	case nil:
		return name == "null"
	case bool:
		return name == "boolean"
	case string:
		return name == "string"
	case []any:
		return name == "array"
	case map[string]any:
		return name == "object"
	case json.Number:
		r, ok := new(big.Rat).SetString(v.String())
		return name == "number" || (name == "integer" && ok && r.IsInt())
	}
	return false
}

// equal is JSON equality: numbers by value, everything else by type and content.
func equal(a, b any) bool {
	switch a := a.(type) {
	case json.Number:
		y, ok := b.(json.Number)
		if !ok {
			return false
		}
		p, ok1 := new(big.Rat).SetString(a.String())
		q, ok2 := new(big.Rat).SetString(y.String())
		return ok1 && ok2 && p.Cmp(q) == 0
	case []any:
		y, ok := b.([]any)
		return ok && slices.EqualFunc(a, y, equal)
	case map[string]any:
		y, ok := b.(map[string]any)
		if !ok || len(a) != len(y) {
			return false
		}
		for k, x := range a {
			other, ok := y[k]
			if !ok || !equal(x, other) {
				return false
			}
		}
		return true
	}
	return a == b
}

func (n *node) ok(v any) bool {
	var p problems
	n.validate(v, "", &p)
	return len(p) == 0
}

// validate adds one line per broken rule: the JSON pointer into the value and the rule.
func (n *node) validate(v any, at string, p *problems) {
	fail := func(format string, a ...any) {
		where := at
		if where == "" {
			where = "/"
		}
		p.add("%s: %s", where, fmt.Sprintf(format, a...))
	}
	if n.never {
		fail("false schema: not allowed here")
		return
	}
	if n.ref != nil {
		n.ref.validate(v, at, p)
	}
	if n.types != nil && !slices.ContainsFunc(n.types, func(t string) bool { return typeIs(v, t) }) {
		fail("type: must be %s", strings.Join(n.types, " or "))
	}
	if n.constant != nil && !equal(v, n.constant[0]) {
		fail("const: must be %v", n.constant[0])
	}
	if n.enum != nil && !slices.ContainsFunc(n.enum, func(x any) bool { return equal(v, x) }) {
		fail("enum: must be one of %v", n.enum)
	}
	switch v := v.(type) {
	case string:
		if n.match != nil && !n.match(v) {
			fail("pattern: must match %s", n.pattern)
		}
		if n.minLength != nil && utf8.RuneCountInString(v) < *n.minLength {
			fail("minLength: at least %d characters", *n.minLength)
		}
	case json.Number:
		if r, ok := new(big.Rat).SetString(v.String()); n.minimum != nil && (!ok || r.Cmp(n.minimum) < 0) {
			fail("minimum: at least %s", n.minimum.RatString())
		}
	case []any:
		if n.minItems != nil && len(v) < *n.minItems {
			fail("minItems: at least %d", *n.minItems)
		}
		if n.maxItems != nil && len(v) > *n.maxItems {
			fail("maxItems: at most %d", *n.maxItems)
		}
		for i, x := range v {
			if n.unique && slices.ContainsFunc(v[:i], func(y any) bool { return equal(x, y) }) {
				fail("uniqueItems: item %d is repeated", i)
			}
			if n.items != nil {
				n.items.validate(x, fmt.Sprintf("%s/%d", at, i), p)
			}
		}
	case map[string]any:
		for _, name := range n.required {
			if _, ok := v[name]; !ok {
				fail("required: %q is missing", name)
			}
		}
		for name, x := range v {
			child := n.properties[name]
			if child == nil {
				child = n.additional
			}
			if child != nil {
				child.validate(x, at+"/"+escapePointer.Replace(name), p)
			}
		}
	}
	for _, sub := range n.allOf {
		sub.validate(v, at, p)
	}
	if n.oneOf != nil {
		matched := 0
		for _, sub := range n.oneOf {
			if sub.ok(v) {
				matched++
			}
		}
		if matched != 1 {
			fail("oneOf: %d of %d forms match, exactly one must", matched, len(n.oneOf))
		}
	}
	if n.condition != nil {
		next := n.otherwise
		if n.condition.ok(v) {
			next = n.then
		}
		if next != nil {
			next.validate(v, at, p)
		}
	}
}

func validate(schemaPath, flows string) error {
	data, err := os.ReadFile(schemaPath)
	if err != nil {
		return errors.New("cannot read the schema")
	}
	schema, err := loadSchema(data)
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
		var v any
		if err := readStrict(name, &v); err != nil {
			p.add("%v", err)
			continue
		}
		var found problems
		schema.validate(v, "", &found)
		for _, line := range found {
			p.add("%s: %s", filepath.Base(name), line)
		}
	}
	return p.err()
}
