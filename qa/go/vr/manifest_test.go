package vr

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// The hidden group must include every non-clipboard journey exactly once.
func TestManifestMatchesAllJourneys(t *testing.T) {
	files, err := filepath.Glob("../journeys/*_test.go")
	if err != nil {
		t.Fatal(err)
	}
	source := map[string]bool{}
	for _, file := range files {
		tree, err := parser.ParseFile(token.NewFileSet(), file, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range tree.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || !strings.HasPrefix(fn.Name.Name, "Test") || fn.Name.Name == "TestMain" {
				continue
			}
			clipboard := false
			ast.Inspect(fn.Body, func(node ast.Node) bool {
				if call, ok := node.(*ast.CallExpr); ok {
					if name, ok := call.Fun.(*ast.Ident); ok && name.Name == "takeClipboard" {
						clipboard = true
					}
				}
				return true
			})
			source[fn.Name.Name] = clipboard
		}
	}
	data, err := os.ReadFile("../../../journeys.toml")
	if err != nil {
		t.Fatal(err)
	}
	goTest := regexp.MustCompile("test = \"(Test[A-Za-z0-9_]+)\"")
	quoted := regexp.MustCompile("\"([A-Za-z0-9_-]+)\"")
	seen := map[string]bool{}
	var members []string
	for _, entry := range strings.Split(string(data), "[[journey]]")[1:] {
		match := goTest.FindStringSubmatch(entry)
		if match == nil {
			if strings.Contains(entry, "id = \"hidden\"") {
				_, list, ok := strings.Cut(entry, "members = [")
				if !ok {
					t.Fatal("hidden group has no members")
				}
				list, _, ok = strings.Cut(list, "]")
				if !ok {
					t.Fatal("hidden group is incomplete")
				}
				for _, name := range quoted.FindAllStringSubmatch(list, -1) {
					members = append(members, name[1])
				}
			}
			continue
		}
		if !strings.Contains(entry, "dir = \"qa/go/journeys\"") {
			continue // Another folder's journey. One of this folder's filed there is reported as unlisted below.
		}
		name := match[1]
		clipboard, ok := source[name]
		if !ok || seen[name] {
			t.Errorf("unknown or repeated journey %s", name)
			continue
		}
		seen[name] = true
		if clipboard {
			if !strings.Contains(entry, "tokens = [\"clipboard\"]") || !strings.Contains(entry, "batch = \"clipboard\"") || !strings.Contains(entry, "reset = \"verified\"") {
				t.Errorf("%s must be in the clipboard batch, with its token and a verified reset", name)
			}
		} else if !strings.Contains(entry, "batch = \"hidden\"") || !strings.Contains(entry, "reset = \"verified\"") {
			t.Errorf("%s lacks a verified hidden reset", name)
		}
	}
	for name := range source {
		if !seen[name] {
			t.Errorf("unlisted journey %s", name)
		}
	}
	group := map[string]bool{}
	for _, name := range members {
		clipboard, ok := source[name]
		if !ok || clipboard || group[name] {
			t.Errorf("invalid hidden group member %s", name)
		}
		group[name] = true
	}
	for name, clipboard := range source {
		if !clipboard && !group[name] {
			t.Errorf("hidden group omits %s", name)
		}
	}
}
