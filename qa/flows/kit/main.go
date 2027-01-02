// flowkit checks user flows and turns them into indexes, pages and Go journeys.
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// problems collects every error of one command so they are reported at once.
type problems []string

func (p *problems) add(format string, a ...any) { *p = append(*p, fmt.Sprintf(format, a...)) }

func (p problems) err() error {
	if len(p) == 0 {
		return nil
	}
	s := slices.Clone(p)
	slices.Sort(s)
	return errors.New(strings.Join(slices.Compact(s), "\n"))
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

var commands = map[string][]string{
	"check":    {"schema", "input", "flows"},
	"index":    {"flows", "input", "out"},
	"link":     {"links", "workorders", "out"},
	"affected": {"links", "evidence", "pins", "out"},
	"html":     {"flows", "out"},
	"generate": {"flows", "bindings", "out", "manifest"},
	"repeat":   {"flows", "input", "bindings", "work"},
	"controls": {"real", "refuse", "accept", "out"},
	"levels":   {"links", "hold", "real", "repeat", "controls", "out"},
}

func run(args []string) error {
	const usage = "usage: flowkit check|index|link|affected|html|generate|repeat|controls|levels [flags]"
	if len(args) == 0 || commands[args[0]] == nil {
		return errors.New(usage)
	}
	set := flag.NewFlagSet(args[0], flag.ContinueOnError)
	set.SetOutput(io.Discard)
	f := map[string]*string{}
	for _, name := range commands[args[0]] {
		f[name] = set.String(name, "", "")
	}
	if err := set.Parse(args[1:]); err != nil {
		return err
	}
	var p problems
	for _, name := range commands[args[0]] {
		if *f[name] == "" {
			p.add("%s: -%s is required", args[0], name)
		}
	}
	if set.NArg() > 0 {
		p.add("%s: unexpected argument %q", args[0], set.Arg(0))
	}
	if err := p.err(); err != nil {
		return err
	}
	v := func(name string) string { return *f[name] }
	switch args[0] {
	case "check":
		return check(v("schema"), v("input"), v("flows"))
	case "index":
		return indexFile(v("flows"), v("input"), v("out"))
	case "link":
		return linkFile(v("links"), v("workorders"), v("out"))
	case "affected":
		return affectedFile(v("links"), v("evidence"), v("pins"), v("out"))
	case "html":
		return htmlFile(v("flows"), v("out"))
	case "generate":
		return generate(v("flows"), v("bindings"), v("out"), v("manifest"))
	case "controls":
		return controlsFile(v("real"), v("refuse"), v("accept"), v("out"))
	case "levels":
		return levelsFile(v("links"), v("hold"), v("real"), v("repeat"), v("controls"), v("out"))
	}
	return repeat(v("flows"), v("input"), v("bindings"), v("work"))
}

func encode(v any, indent string) ([]byte, error) {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	e.SetIndent("", indent)
	err := e.Encode(v)
	return b.Bytes(), err
}

func writeJSON(path string, v any) error {
	data, err := encode(v, "  ")
	if err != nil {
		return err
	}
	return writeFile(path, data)
}

func writeFile(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}

func sum(data []byte) string {
	h := sha256.Sum256(data)
	return hex.EncodeToString(h[:])
}

// repeat builds everything twice and compares every file.
func repeat(flows, input, bindings, work string) error {
	if err := os.MkdirAll(work, 0o755); err != nil {
		return err
	}
	var trees [2]map[string]string
	for i := range trees {
		dir, err := os.MkdirTemp(work, "run-")
		if err != nil {
			return err
		}
		if err := indexFile(flows, input, filepath.Join(dir, "links.json")); err != nil {
			return err
		}
		if err := htmlFile(flows, filepath.Join(dir, "flows.html")); err != nil {
			return err
		}
		if err := generate(flows, bindings, filepath.Join(dir, "out"), filepath.Join(dir, "journeys.toml")); err != nil {
			return err
		}
		tree := map[string]string{}
		err = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return err
			}
			data, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			rel, err := filepath.Rel(dir, path)
			tree[filepath.ToSlash(rel)] = sum(data)
			return err
		})
		if err != nil {
			return err
		}
		trees[i] = tree
	}
	var p problems
	for name, h := range trees[0] {
		if trees[1][name] != h {
			p.add("repeat: %s differs", name)
		}
	}
	for name := range trees[1] {
		if _, ok := trees[0][name]; !ok {
			p.add("repeat: %s is only in the second run", name)
		}
	}
	if err := p.err(); err != nil {
		return err
	}
	fmt.Printf("%d files equal\n", len(trees[0]))
	return nil
}
