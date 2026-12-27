package fixture

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

var (
	// HTML element IDs stripped by DOMPurify SANITIZE_DOM to prevent DOM clobbering (5ef42677).
	clobberedHTMLID = regexp.MustCompile(`(?i)\bid\s*=\s*["'](target|name|submit|action|attributes|children)["']`)
	// Unfiltered sidebar tree queries hit the DOM probe's 200-match cap on populated machines (c7fd2c0e).
	unfilteredTreePath = regexp.MustCompile(`data-vr-tree-path\]`)
	// Hardcoded tab counts ignore pre-existing owner session tabs (5ef42677, f5a63353).
	hardcodedTabCount = regexp.MustCompile(`len\(tabs\)\s*==\s*[0-9]+\b`)
	// Dev product commands defined in viewright-dev/src/main.rs.
	devCommandLiteral = regexp.MustCompile(`"(viewright\.[a-z0-9_]+)"`)
)

// TestJourneyStaticGuardrails checks every Go journey file in qa/go/journeys for recurring
// platform and QA harness regressions before any app binary is launched.
func TestJourneyStaticGuardrails(t *testing.T) {
	journeysDir := filepath.Join("..", "journeys")
	entries, err := os.ReadDir(journeysDir)
	if err != nil {
		t.Fatalf("read %s: %v", journeysDir, err)
	}

	devMainPath := filepath.Join("..", "..", "..", "src-tauri", "viewright-dev", "src", "main.rs")
	devMainBytes, err := os.ReadFile(devMainPath)
	if err != nil {
		t.Fatalf("read %s: %v", devMainPath, err)
	}
	registeredDevCmds := map[string]bool{}
	for _, m := range devCommandLiteral.FindAllStringSubmatch(string(devMainBytes), -1) {
		registeredDevCmds[m[1]] = true
	}

	fset := token.NewFileSet()
	checkedFiles := 0

	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasSuffix(name, "_test.go") {
			continue
		}
		checkedFiles++
		fullPath := filepath.Join(journeysDir, name)
		rawBytes, err := os.ReadFile(fullPath)
		if err != nil {
			t.Fatalf("read %s: %v", fullPath, err)
		}
		src := string(rawBytes)
		lines := strings.Split(src, "\n")

		// 1. No DOMPurify-clobbered HTML fixture IDs (5ef42677).
		if m := clobberedHTMLID.FindString(src); m != "" {
			t.Errorf("%s: HTML fixture uses DOMPurify-clobbered attribute %q (use e.g. id=\"para\")", name, m)
		}

		// 2. No unfiltered s.All / s.Find on sidebar [data-vr-tree-path] without basename narrowing (c7fd2c0e).
		for i, line := range lines {
			trimmed := strings.TrimSpace(line)
			if strings.HasPrefix(trimmed, "//") {
				continue
			}
			if (strings.Contains(line, ".All(") || strings.Contains(line, ".Find(")) &&
				unfilteredTreePath.MatchString(line) && !strings.Contains(line, `data-vr-tree-path$=`) {
				t.Errorf("%s:%d: unfiltered sidebar [data-vr-tree-path] query hits 200-match cap; narrow with [data-vr-tree-path$=...]", name, i+1)
			}
		}

		// 3. No hardcoded len(tabs) == <digit> ignoring pre-existing owner session tabs (5ef42677, f5a63353).
		for i, line := range lines {
			if hardcodedTabCount.MatchString(line) {
				t.Errorf("%s:%d: hardcoded tab count %q ignores pre-existing owner session tabs; compare against initialTabs + N", name, i+1, strings.TrimSpace(line))
			}
		}

		// AST checks on calls inside the journey file.
		fileAST, err := parser.ParseFile(fset, fullPath, rawBytes, 0)
		if err != nil {
			t.Fatalf("parse %s: %v", fullPath, err)
		}
		hasPlatformKeyGuard := strings.Contains(src, "vr.Mod()") || strings.Contains(src, "runtime.GOOS")

		// Collect string constants so s.All(formatsTree) is checked identically to string literals.
		stringConsts := map[string]string{}
		for _, decl := range fileAST.Decls {
			gen, ok := decl.(*ast.GenDecl)
			if !ok || gen.Tok != token.CONST {
				continue
			}
			for _, spec := range gen.Specs {
				vs, ok := spec.(*ast.ValueSpec)
				if !ok {
					continue
				}
				for i, ident := range vs.Names {
					if i < len(vs.Values) {
						if lit, ok := vs.Values[i].(*ast.BasicLit); ok && lit.Kind == token.STRING {
							if val, err := strconv.Unquote(lit.Value); err == nil {
								stringConsts[ident.Name] = val
							}
						}
					}
				}
			}
		}

		ast.Inspect(fileAST, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			pos := fset.Position(call.Pos())

			// 2b. No unfiltered s.All / s.Find on a sidebar [data-vr-tree-path] constant or literal (c7fd2c0e).
			if (sel.Sel.Name == "All" || sel.Sel.Name == "Find") && len(call.Args) == 1 {
				var target string
				switch arg := call.Args[0].(type) {
				case *ast.BasicLit:
					if arg.Kind == token.STRING {
						target, _ = strconv.Unquote(arg.Value)
					}
				case *ast.Ident:
					target = stringConsts[arg.Name]
				}
				if unfilteredTreePath.MatchString(target) && !strings.Contains(target, `data-vr-tree-path$=`) {
					t.Errorf("%s:%d: %s(%q) hits the 200-match DOM cap on populated machines; narrow with [data-vr-tree-path$=...]", name, pos.Line, sel.Sel.Name, target)
				}
			}

			// 4. Unguarded Key("end") / Key("home") fails on macOS WKWebView (e6bf26dd, 5ef42677).
			if sel.Sel.Name == "Key" && len(call.Args) == 1 {
				if lit, ok := call.Args[0].(*ast.BasicLit); ok && lit.Kind == token.STRING {
					if val, err := strconv.Unquote(lit.Value); err == nil {
						if (val == "end" || val == "home") && !hasPlatformKeyGuard {
							t.Errorf("%s:%d: unguarded Key(%q) behaves differently on macOS; branch on vr.Mod() or runtime.GOOS", name, pos.Line, val)
						}
					}
				}
			}

			// 5. Every Command("viewright....") must exist in viewright-dev/src/main.rs (cfe89356, 5ef42677).
			if sel.Sel.Name == "Command" && len(call.Args) >= 1 {
				if lit, ok := call.Args[0].(*ast.BasicLit); ok && lit.Kind == token.STRING {
					if val, err := strconv.Unquote(lit.Value); err == nil && strings.HasPrefix(val, "viewright.") {
						if !registeredDevCmds[val] {
							t.Errorf("%s:%d: Command(%q) is not registered in src-tauri/viewright-dev/src/main.rs", name, pos.Line, val)
						}
					}
				}
			}

			// 6. Disallow arbitrary time.Sleep in journeys except documented probe/debounce sleeps.
			if ident, ok := sel.X.(*ast.Ident); ok && ident.Name == "time" && sel.Sel.Name == "Sleep" {
				if name != "shell_test.go" && name != "markdown_caret_test.go" && name != "pdf_reading_test.go" {
					t.Errorf("%s:%d: time.Sleep in journey; wait on a named condition with s.Eventually instead", name, pos.Line)
				}
			}

			return true
		})
	}

	if checkedFiles == 0 {
		t.Fatal("expected at least one journey *_test.go file to check")
	}
}
