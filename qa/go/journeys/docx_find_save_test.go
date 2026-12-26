package journeys

// Journeys of DOCX find on the paged surface, DOCX regex find, and DOCX Copy as Markdown (issues
// #231, #91 and #114, DOCX parts; the DOCX save of #246). Outcomes are read from the find status line,
// the highlights painted over the pages, the palette and the reopened page text, and from the bytes on
// disk. The Copy as Markdown journey writes and reads the system clipboard.

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	docxFindSaveTree         = `aside [role="treeitem"][data-vr-tree-path]`
	docxFindSavePages        = `[data-vr-pane-state="active"] .paged-editor__pages`
	docxFindSaveOverlay      = `[data-vr-pane-state="active"] .paged-editor__decoration-overlay`
	docxFindSaveFind         = `[role="search"][aria-label="Find in document"]`
	docxFindSaveStatus       = `[role="search"][aria-label="Find in document"] [role="status"]`
	docxFindSaveInput        = `[aria-label="Find text"]`
	docxFindSaveReplace      = `[aria-label="Replace with"]`
	docxFindSaveRegex        = `button[aria-label="Regex"]`
	docxFindSavePalette      = `[role="dialog"][aria-label="Command palette"]`
	docxFindSavePaletteInput = `[role="combobox"][aria-label="Search files and commands"]`
	docxFindSaveCopy         = `[role="option"][data-command="cmd:copy-as-markdown"]`
	docxFindSaveSentinel     = "VRQA-clipboard-sentinel-7c1e"
	docxFindSaveNS           = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
)

const docxFindSaveDecl = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n"

// docxFindSaveRun is one run of text, bold when asked.
func docxFindSaveRun(text string, bold bool) string {
	props := ""
	if bold {
		props = "<w:rPr><w:b/></w:rPr>"
	}
	return fmt.Sprintf(`<w:r>%s<w:t xml:space="preserve">%s</w:t></w:r>`, props, text)
}

// docxFindSavePara is one paragraph of runs; style "" is no paragraph style.
func docxFindSavePara(style string, runs ...string) string {
	props := ""
	if style != "" {
		props = fmt.Sprintf(`<w:pPr><w:pStyle w:val="%s"/></w:pPr>`, style)
	}
	return "<w:p>" + props + strings.Join(runs, "") + "</w:p>"
}

// docxFindSavePackage is a minimal Letter-size DOCX with a Normal and a Heading1 style around body.
func docxFindSavePackage(s *vr.Session, body string) []byte {
	sect := `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`
	return s.StoredZip([]vr.ZipEntry{
		{Name: "[Content_Types].xml", Content: []byte(docxFindSaveDecl + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`)},
		{Name: "_rels/.rels", Content: []byte(docxFindSaveDecl + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)},
		{Name: "word/_rels/document.xml.rels", Content: []byte(docxFindSaveDecl + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)},
		{Name: "word/styles.xml", Content: []byte(docxFindSaveDecl + `<w:styles xmlns:w="` + docxFindSaveNS + `"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/></w:style></w:styles>`)},
		{Name: "word/document.xml", Content: []byte(docxFindSaveDecl + `<w:document xmlns:w="` + docxFindSaveNS + `"><w:body>` + body + sect + `</w:body></w:document>`)},
	})
}

// docxFindSaveLedgerBody: three "Alpha" matches over two paragraphs, under a heading.
func docxFindSaveLedgerBody() string {
	return docxFindSavePara("Heading1", docxFindSaveRun("Ledger Summary", false)) +
		docxFindSavePara("", docxFindSaveRun("Alpha invoice line one. Alpha total due.", false)) +
		docxFindSavePara("", docxFindSaveRun("Beta section cites Alpha again.", false))
}

// docxFindSaveRegexBody: three "Ref-<digits>" matches.
func docxFindSaveRegexBody() string {
	return docxFindSavePara("", docxFindSaveRun("Order Ref-1001 shipped.", false)) +
		docxFindSavePara("", docxFindSaveRun("Orders Ref-1002 and Ref-1003 followed.", false))
}

// docxFindSaveCopyBody: a heading, a bold run followed by plain text, and a plain paragraph.
func docxFindSaveCopyBody() string {
	return docxFindSavePara("Heading1", docxFindSaveRun("Quarterly Report", false)) +
		docxFindSavePara("", docxFindSaveRun("Total due", true), docxFindSaveRun(" 4200 units", false)) +
		docxFindSavePara("", docxFindSaveRun("Plain body text for the copy check.", false))
}

func docxFindSavePagesText(s *vr.Session) string {
	m, _ := s.Look(docxFindSavePages)
	return m.Text
}

func docxFindSaveStatusIs(s *vr.Session, status string) bool {
	m, ok := s.Look(docxFindSaveStatus)
	return ok && m.Text == status
}

// docxFindSaveHighlights: the overlay holds exactly one active highlight and total in all, each
// with a box and a background that is not transparent.
func docxFindSaveHighlights(s *vr.Session, total int) bool {
	active := s.Count(docxFindSaveOverlay + " .vr-docx-search-active")
	all := s.Count(docxFindSaveOverlay + " .vr-docx-search-active, " + docxFindSaveOverlay + " .vr-docx-search-match")
	if active != 1 || all != total {
		return false
	}
	m, ok := s.Look(vr.Locator{Selector: docxFindSaveOverlay + " .vr-docx-search-active", Styles: []string{"background-color"}})
	bg := m.Style["background-color"]
	return ok && m.Box.Width > 0 && m.Box.Height > 0 && bg != "" && bg != "transparent" && bg != "rgba(0, 0, 0, 0)"
}

// docxFindSavePress presses chord until done holds, at most three presses: the first key into a
// hidden window can be spent on activating it.
func docxFindSavePress(s *vr.Session, chord, what string, done func() bool) {
	s.T.Helper()
	for i := 0; i < 3; i++ {
		s.Key(chord)
		if s.Within(6*time.Second, done) {
			return
		}
	}
	s.T.Fatalf("%s: %s never reached the expected state after three presses", what, chord)
}

func docxFindSaveNoAlert(s *vr.Session, after string) {
	s.T.Helper()
	n := s.Count(`[role="alert"]`)
	s.Require(n == 0, "no error alert after %s: %d alerts", after, n)
}

func docxFindSaveNormal(path string) string {
	return strings.ReplaceAll(path, `\`, "/")
}

func docxFindSaveHasTab(s *vr.Session, suffix string) bool {
	for _, m := range s.All(`[data-vr-tab-path]`) {
		if strings.HasSuffix(docxFindSaveNormal(m.Attrs["data-vr-tab-path"]), suffix) {
			return true
		}
	}
	return false
}

// docxFindSaveOpen opens docs/<name> by clicking its sidebar row, and waits until its tab is selected.
func docxFindSaveOpen(s *vr.Session, name string) {
	s.T.Helper()
	suffix := "/docs/" + name
	sel := fmt.Sprintf(`%s[data-vr-tree-path$="%s"]`, docxFindSaveTree, name)
	var row vr.Locator
	s.Eventually("sidebar row "+name, 20*time.Second, func() bool {
		for i, r := range s.All(sel) {
			if strings.HasSuffix(docxFindSaveNormal(r.Attrs["data-vr-tree-path"]), suffix) {
				row = vr.Locator{Selector: sel, Nth: i}
				return true
			}
		}
		return false
	})
	s.ClickUntil("sidebar row "+name, row, 8*time.Second, func() bool {
		return strings.HasSuffix(docxFindSaveNormal(s.Attr(vr.ActiveTab, "data-vr-tab-path")), suffix)
	})
}

func docxFindSaveIsZip(b []byte) bool {
	return bytes.HasPrefix(b, []byte{0x50, 0x4b, 0x03, 0x04}) && bytes.Contains(b, []byte{0x50, 0x4b, 0x05, 0x06})
}

// docxFindSaveNoTempResidue: an atomic save leaves no temporary sibling behind.
func docxFindSaveNoTempResidue(s *vr.Session, dir string) {
	s.T.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		s.T.Fatalf("list the docs folder after save: %v", err)
	}
	for _, e := range entries {
		if name := e.Name(); strings.Contains(name, ".rktmp-") || strings.HasSuffix(name, ".tmp") {
			s.T.Fatalf("no temporary file left beside the saved DOCX: %s", name)
		}
	}
}

func docxFindSaveBodyHas(s *vr.Session, text string) bool {
	m, ok := s.Look("body")
	return ok && strings.Contains(m.Text, text)
}

// TestDocxFindReplaceAndSaveOnThePagedSurface: Find, Replace current match, Replace all, then save,
// and reopen with the change in place.
//
// Ported in another form: the tab-closed check compares tab paths with backslashes read as "/" (Rust
// matched the raw path), which is stricter on Windows.
func TestDocxFindReplaceAndSaveOnThePagedSurface(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		original := docxFindSavePackage(s, docxFindSaveLedgerBody())
		path := s.Write("docs/ledger.docx", original)
		s.OpenFile(path)
		s.WaitActiveTab("/docs/ledger.docx", 90*time.Second)
		s.Eventually("DOCX pages laid out", 90*time.Second, func() bool { return s.Exists(docxFindSavePages + " .layout-page") })
		s.Eventually("DOCX text painted on the page", 60*time.Second, func() bool {
			return strings.Contains(docxFindSavePagesText(s), "Alpha invoice line one")
		})

		// a. Find opens; "Alpha" finds three matches, the first active.
		docxFindSavePress(s, vr.Mod()+"+f", "Find bar opens", func() bool { return s.Exists(docxFindSaveFind) })
		s.SetField(docxFindSaveInput, "Alpha")
		s.Eventually("find reports Match 1 of 3 for Alpha", 30*time.Second, func() bool { return docxFindSaveStatusIs(s, "Match 1 of 3") })
		s.Eventually("three highlights painted on the paged surface, one of them active", 30*time.Second, func() bool {
			return docxFindSaveHighlights(s, 3)
		})

		// b. Next match moves the active highlight to the second match.
		s.ClickUntil("Next match reaches Match 2 of 3", `button[aria-label="Next match"]`, 8*time.Second, func() bool {
			return docxFindSaveStatusIs(s, "Match 2 of 3")
		})

		// c. Replace current match: the second "Alpha" becomes "Gamma", the other two stay.
		s.StartEditing()
		s.ClickUntil("replace field shown", `button[title="Show replace field"]`, 8*time.Second, func() bool {
			return s.Exists(`[data-vr-find-replace-row]`)
		})
		s.SetField(docxFindSaveReplace, "Gamma")
		s.ClickUntil("Replace current match changes only the active match", `button[title="Replace current match"]`, 8*time.Second, func() bool {
			text := docxFindSavePagesText(s)
			return strings.Count(text, "Alpha") == 2 && strings.Count(text, "Gamma") == 1
		})

		// d. Replace all: no "Alpha" is left, three "Gamma" are painted, and the find reports no matches.
		s.ClickUntil("Replace all changes every match", `button[title="Replace all matches"]`, 8*time.Second, func() bool {
			text := docxFindSavePagesText(s)
			return strings.Count(text, "Alpha") == 0 && strings.Count(text, "Gamma") == 3 && docxFindSaveStatusIs(s, "No matches")
		})
		s.ClickUntil("Close find hides the bar", `button[title="Close find"]`, 8*time.Second, func() bool {
			return !s.Exists(docxFindSaveFind)
		})
		docxFindSaveNoAlert(s, "replacements")

		// e. Save with the shortcut: a changed ZIP package lands on disk, the tab is clean, and no
		// temporary sibling is left behind.
		s.Key(vr.Mod() + "+s")
		saved := s.WaitFile("saved DOCX on disk", path, 90*time.Second, func(b []byte) bool {
			return docxFindSaveIsZip(b) && !bytes.Equal(b, original)
		})
		s.Eventually("tab clean after save", 30*time.Second, func() bool { return !s.Exists(vr.ActiveTab + " [data-vr-tab-dirty-indicator]") })
		docxFindSaveNoTempResidue(s, filepath.Dir(path))
		docxFindSaveNoAlert(s, "docx save")

		// f. Reopen: close the tab, open the saved file from the sidebar, and read the painted text.
		s.Key(vr.Mod() + "+w")
		s.Eventually("tab closed before reopen", 30*time.Second, func() bool { return !docxFindSaveHasTab(s, "/docs/ledger.docx") })
		docxFindSaveOpen(s, "ledger.docx")
		s.Eventually("reopened DOCX pages laid out", 90*time.Second, func() bool { return s.Exists(docxFindSavePages + " .layout-page") })
		s.Eventually("reopened DOCX shows the saved replacements", 60*time.Second, func() bool {
			return strings.Contains(docxFindSavePagesText(s), "Gamma invoice line one. Gamma total due.")
		})
		pageText := docxFindSavePagesText(s)
		s.Require(!strings.Contains(pageText, "Alpha"), "no Alpha left after reopen: %q", pageText)
		for _, expected := range []string{
			"Ledger Summary",
			"Gamma invoice line one. Gamma total due.",
			"Beta section cites Gamma again.",
		} {
			s.Require(strings.Contains(pageText, expected), "reopened DOCX keeps the rest of the file: missing %q in %q", expected, pageText)
		}
		docxFindSaveNoAlert(s, "docx reopen")
		s.T.Logf("saved DOCX %d bytes; reopened page text %q", len(saved), pageText)
	})
}

// TestDocxRegexFindOnThePagedSurface: literal search finds nothing, Regex on finds the three matches
// with highlights, and an unbalanced pattern is reported. Find never changes the file.
func TestDocxRegexFindOnThePagedSurface(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		original := docxFindSavePackage(s, docxFindSaveRegexBody())
		path := s.Write("docs/orders.docx", original)
		s.OpenFile(path)
		s.WaitActiveTab("/docs/orders.docx", 90*time.Second)
		s.Eventually("DOCX text painted on the page", 90*time.Second, func() bool {
			return strings.Contains(docxFindSavePagesText(s), "Order Ref-1001 shipped.")
		})

		docxFindSavePress(s, vr.Mod()+"+f", "Find bar opens", func() bool { return s.Exists(docxFindSaveFind) })
		s.SetField(docxFindSaveInput, `Ref-[0-9]+`)

		// a. Regex is off by default: the pattern is searched literally and matches nothing.
		s.Eventually("regex off finds no matches for the pattern", 30*time.Second, func() bool { return docxFindSaveStatusIs(s, "No matches") })

		// b. Regex on: the pattern finds three matches, painted on the paged surface.
		s.ClickUntil("Regex toggle pressed", docxFindSaveRegex, 8*time.Second, func() bool {
			m, ok := s.Look(docxFindSaveRegex)
			return ok && m.Attrs["aria-pressed"] == "true"
		})
		s.Eventually("regex on finds Match 1 of 3", 30*time.Second, func() bool { return docxFindSaveStatusIs(s, "Match 1 of 3") })
		s.Eventually("three regex highlights painted on the paged surface, one of them active", 30*time.Second, func() bool {
			return docxFindSaveHighlights(s, 3)
		})

		// c. An unbalanced pattern is reported, not treated as no match.
		s.SetField(docxFindSaveInput, "(Ref")
		s.Eventually("invalid pattern reports Invalid regular expression", 30*time.Second, func() bool {
			return docxFindSaveStatusIs(s, "Invalid regular expression")
		})

		// d. Finding never modifies the package on disk.
		s.Unchanged(path, original)
		docxFindSaveNoAlert(s, "regex find")
	})
}

// TestDocxCopyAsMarkdownReachesTheClipboard: Copy as Markdown from the command palette puts the
// converted Markdown on the clipboard.
func TestDocxCopyAsMarkdownReachesTheClipboard(t *testing.T) {
	takeClipboard(t)
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		clipboardWrite(s.T, docxFindSaveSentinel)
		path := s.Write("docs/report.docx", docxFindSavePackage(s, docxFindSaveCopyBody()))
		s.OpenFile(path)
		s.WaitActiveTab("/docs/report.docx", 90*time.Second)
		s.Eventually("DOCX text painted on the page", 90*time.Second, func() bool {
			return strings.Contains(docxFindSavePagesText(s), "Plain body text for the copy check.")
		})

		// a. The palette opens; the query narrows it to the copy command.
		docxFindSavePress(s, vr.Mod()+"+shift+p", "command palette opens", func() bool { return s.Exists(docxFindSavePalette) })
		s.SetField(docxFindSavePaletteInput, "Copy as Markdown")
		s.Eventually("Copy as Markdown listed in the palette for a DOCX", 20*time.Second, func() bool { return s.Exists(docxFindSaveCopy) })

		// b. Running it reports the copy in the app's own toast.
		s.ClickUntil("Copy as Markdown reports Markdown copied", docxFindSaveCopy, 8*time.Second, func() bool {
			return docxFindSaveBodyHas(s, "Markdown copied")
		})

		// c. The clipboard holds the Markdown: the heading, the bold run and the plain paragraph.
		var clip string
		s.Eventually("copied Markdown reaches the clipboard", 30*time.Second, func() bool {
			clip = clipboardRead(s.T)
			return strings.Contains(clip, "# Quarterly Report")
		})
		for _, expected := range []string{"# Quarterly Report", "**Total due** 4200 units", "Plain body text for the copy check."} {
			s.Require(strings.Contains(clip, expected), "copied Markdown holds the document's heading, bold run and text: missing %q in %q", expected, clip)
		}
		s.Require(!strings.Contains(clip, "<w:"), "copied text is Markdown, not package XML: %q", clip)
		docxFindSaveNoAlert(s, "copy as Markdown")
		s.T.Logf("clipboard after copy: %q", clip)
	})
}
