package journeys

// The main document formats in the real app: a Markdown file and a plain text file are edited in
// their source editor and saved (asserted on the file on disk); a PNG, a DOCX and an HTML page and an
// MDX page are opened from the sidebar (asserted on what the active pane shows). The DOCX is edited
// and saved, then reopened with the edit in place.
//
// Ported in another form: the caret is placed by a click on the last source line (Rust set the DOM
// selection by script), and in the DOCX by a click on the painted paragraph and End (Rust focused the
// hidden editor by script). The Rust switch VIEWRIGHT_QA_NO_VIEWPORT is not read here: the window is
// always 1440 x 900.

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unicode/utf16"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	formatsTree         = `aside [role="treeitem"][data-vr-tree-path]`
	formatsTabs         = `[role="tablist"] [data-vr-tab-path]`
	formatsActive       = `[data-vr-pane-state="active"]`
	formatsDirty        = vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`
	formatsCM           = `[data-vr-pane-state="active"] .cm-content`
	formatsCMLines      = `[data-vr-pane-state="active"] .cm-content .cm-line`
	formatsImage        = `[data-vr-pane-state="active"] img.rk-iv-img`
	formatsHTMLFrame    = `[data-vr-pane-state="active"] iframe[title="HTML preview"], [data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`
	formatsDocxPages    = `[data-vr-pane-state="active"] .paged-editor__pages`
	formatsDocxEditable = `.paged-editor__hidden-pm .ProseMirror[contenteditable="true"]`
	formatsDocxText     = "Docx hello paragraph"
	formatsMDOriginal   = "# Title\n\nfirst paragraph\n"
	formatsMDMarker     = "VRQA-markdown-7f3a91"
	formatsMDX          = "# MDX preview heading\n\nmdx body paragraph\n"
	formatsTXTOriginal  = "plain note text\n"
	formatsTXTMarker    = "VRQA-text-2c8d44"
	formatsHTMLSource   = "<!doctype html><title>t</title><main><h1>Hello page</h1><p>para</p><p><a href=\"/next.html\">next</a></p></main>"
	formatsNS           = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
	formatsDecl         = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n"
)

func formatsNormal(path string) string {
	return strings.ReplaceAll(path, `\`, "/")
}

func formatsHasTab(s *vr.Session, suffix string) bool {
	for _, m := range s.All(formatsTabs) {
		if strings.HasSuffix(formatsNormal(m.Attrs["data-vr-tab-path"]), suffix) {
			return true
		}
	}
	return false
}

func formatsActiveText(s *vr.Session) string {
	m, _ := s.Look(formatsActive)
	return m.Text
}

// formatsPreviewServed: a preview frame served by the native preview protocol (the macOS custom
// scheme or the WebView2 http form).
func formatsPreviewServed(s *vr.Session, frame string) bool {
	src := s.Attr(frame, "src")
	return strings.HasPrefix(src, "viewright-preview://") || strings.HasPrefix(src, "http://viewright-preview.localhost/")
}

func formatsNoAlert(s *vr.Session, after string) {
	s.T.Helper()
	n := s.Count(`[role="alert"]`)
	s.Require(n == 0, "no error alert after %s: %d alerts", after, n)
}

func formatsOpenFromSidebar(s *vr.Session, name string) {
	s.T.Helper()
	suffix := "/docs/" + name
	sel := formatsTree + `[data-vr-tree-path$="` + name + `"]`
	var row vr.Locator
	s.Eventually("sidebar row "+name, 20*time.Second, func() bool {
		for i, r := range s.All(sel) {
			if strings.HasSuffix(formatsNormal(r.Attrs["data-vr-tree-path"]), suffix) {
				row = vr.Locator{Selector: sel, Nth: i}
				return true
			}
		}
		return false
	})
	s.ClickUntil("sidebar row "+name, row, 8*time.Second, func() bool {
		return strings.HasSuffix(formatsNormal(s.Attr(vr.ActiveTab, "data-vr-tab-path")), suffix)
	})
}

// formatsCMText is the source editor's text, one line per .cm-line.
func formatsCMText(s *vr.Session) string {
	var lines []string
	for _, m := range s.All(formatsCMLines) {
		lines = append(lines, m.Text)
	}
	return strings.Join(lines, "\n")
}

// formatsLineUnits is one source line's length in UTF-16 units, as the probe's caret Offset counts it.
// Match.Text is the line's innerText, where an empty line reads as one line break; the probe's text
// holds no such break, so it is left out. A zero-width character stays and counts as one unit.
func formatsLineUnits(text string) int {
	return len(utf16.Encode([]rune(strings.TrimSuffix(text, "\n"))))
}

// formatsCaretAtEnd says whether the source editor holds a collapsed caret, focused, at the end of its
// text. The probe's Offset is the UTF-16 length of the text before the caret, with no line breaks
// between .cm-line elements, so the end is the sum of the lines' own lengths.
func formatsCaretAtEnd(s *vr.Session) bool {
	_, ok := s.Look(formatsCM)
	// The probe reports the total line count; it lists 200 lines at most, so more cannot be compared.
	n := s.Count(formatsCMLines)
	s.Require(n <= 200, "source editor has %d lines; the caret end can be checked for 200 lines at most", n)
	end := 0
	for _, m := range s.All(formatsCMLines) {
		end += formatsLineUnits(m.Text)
	}
	c := s.CaretIn(formatsCM)
	return ok && c.Focused && c.Inside && c.Collapsed != nil && *c.Collapsed && c.Offset != nil && *c.Offset == end
}

// formatsTypeMarkerAtEnd puts the caret at the end of the source document by a click on its last
// line, types marker and waits until the editor shows it.
func formatsTypeMarkerAtEnd(s *vr.Session, what, marker string) {
	s.T.Helper()
	s.StartEditing()
	s.Eventually(what+": source editor mounted", 30*time.Second, func() bool { return s.Exists(formatsCM) })
	var lines int
	s.Eventually(what+": source editor has lines", 30*time.Second, func() bool {
		lines = s.Count(formatsCMLines)
		return lines > 0
	})
	s.ClickUntil(what+": caret at end of document", vr.Locator{Selector: formatsCMLines, Nth: lines - 1}, 8*time.Second, func() bool {
		return formatsCaretAtEnd(s)
	})
	s.Type(marker)
	s.Eventually(what+": editor shows marker", 15*time.Second, func() bool {
		return strings.Contains(formatsCMText(s), marker)
	})
}

// formatsSave saves with the platform shortcut and polls the file on disk until it holds marker.
// It returns the contents with line endings normalised to \n.
func formatsSave(s *vr.Session, what string, path, marker string) string {
	s.T.Helper()
	s.Key(vr.Mod() + "+s")
	content := s.WaitFile(what+": file on disk gains the marker", path, 90*time.Second, func(b []byte) bool {
		return strings.Contains(string(b), marker)
	})
	return strings.ReplaceAll(string(content), "\r\n", "\n")
}

// formatsTinyPNG is an 8 x 8 RGB gradient, so the image is not blank.
func formatsTinyPNG() []byte {
	const size = 8
	img := image.NewRGBA(image.Rect(0, 0, size, size))
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			img.Set(x, y, color.RGBA{uint8(x * 32), uint8(y * 32), 160, 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

// formatsTinyDocx is a minimal package with one paragraph.
func formatsTinyDocx(s *vr.Session) []byte {
	return s.StoredZip([]vr.ZipEntry{
		{Name: "[Content_Types].xml", Content: []byte(formatsDecl + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`)},
		{Name: "_rels/.rels", Content: []byte(formatsDecl + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)},
		{Name: "word/document.xml", Content: []byte(formatsDecl + `<w:document xmlns:w="` + formatsNS + `"><w:body><w:p><w:r><w:t>` + formatsDocxText + `</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:body></w:document>`)},
	})
}

// TestFormatsOpenEditAndSaveInTheRealApp: the main document formats open, edit and save in the app.
func TestFormatsOpenEditAndSaveInTheRealApp(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		// a. Fixtures.
		mdPath := s.Write("docs/edit.md", []byte(formatsMDOriginal))
		txtPath := s.Write("docs/note.txt", []byte(formatsTXTOriginal))
		s.Write("docs/pic.png", formatsTinyPNG())
		docxPath := s.Write("docs/doc.docx", formatsTinyDocx(s))
		s.Write("docs/page.html", []byte(formatsHTMLSource))
		s.Write("docs/deck.mdx", []byte(formatsMDX))
		var verified []map[string]any
		initialTabs := len(s.All(formatsTabs))

		// b. Launch with the Markdown file as the opened document.
		s.OpenFile(mdPath)
		s.WaitActiveTab("/docs/edit.md", 90*time.Second)

		// c. Markdown: switch to the raw source editor, type a marker at the end, save, read the file back.
		s.ClickUntil("Show raw Markdown source", `button[aria-label="Show raw Markdown source"]`, 8*time.Second, func() bool {
			m, ok := s.Look(`button[aria-label="Show raw Markdown source"]`)
			return ok && m.Attrs["aria-pressed"] == "true"
		})
		s.Eventually("markdown source editor shows the file text", 30*time.Second, func() bool {
			return strings.Contains(formatsCMText(s), "first paragraph")
		})
		formatsTypeMarkerAtEnd(s, "markdown", formatsMDMarker)
		mdSaved := formatsSave(s, "markdown", mdPath, formatsMDMarker)
		// Everything except the one inserted marker must be byte-for-byte the original.
		mdRest := strings.Replace(mdSaved, formatsMDMarker, "", 1)
		s.Require(mdRest == formatsMDOriginal, "markdown rest of file unchanged: expected %q after removing the marker, got %q (saved: %q)", formatsMDOriginal, mdRest, mdSaved)
		s.Eventually("markdown: tab clean after save", 30*time.Second, func() bool { return !s.Exists(formatsDirty) })
		formatsNoAlert(s, "markdown save")
		verified = append(verified, map[string]any{"format": "markdown", "file": "docs/edit.md", "tabSelected": true,
			"sourceEditorEdited": true, "savedOnDisk": true, "restOfFileUnchanged": true, "tabCleanAfterSave": true})

		// d. Plain text: open from the sidebar, its text is shown, type a marker, save, read back.
		formatsOpenFromSidebar(s, "note.txt")
		s.Eventually("note.txt text displayed", 30*time.Second, func() bool {
			return strings.Contains(formatsCMText(s), "plain note text")
		})
		formatsTypeMarkerAtEnd(s, "text", formatsTXTMarker)
		txtSaved := formatsSave(s, "text", txtPath, formatsTXTMarker)
		txtRest := strings.Replace(txtSaved, formatsTXTMarker, "", 1)
		s.Require(txtRest == formatsTXTOriginal, "text rest of file unchanged: expected %q after removing the marker, got %q", formatsTXTOriginal, txtRest)
		s.Eventually("text: tab clean after save", 30*time.Second, func() bool { return !s.Exists(formatsDirty) })
		formatsNoAlert(s, "text save")
		verified = append(verified, map[string]any{"format": "text", "file": "docs/note.txt", "tabSelected": true,
			"textDisplayed": true, "savedOnDisk": true, "restOfFileUnchanged": true, "tabCleanAfterSave": true})

		// e. Image: the viewer mounts an <img class="rk-iv-img"> in the active pane and it decodes.
		formatsOpenFromSidebar(s, "pic.png")
		s.Eventually("pic.png image decoded in the active pane", 60*time.Second, func() bool {
			m, ok := s.Look(formatsImage)
			return ok && m.Image != nil && m.Image.Complete && m.Image.NaturalWidth > 0
		})
		img := s.One(formatsImage).Image
		natural := []int{0, 0}
		if img != nil {
			natural = []int{img.NaturalWidth, img.NaturalHeight}
		}
		s.T.Logf("image natural size: %v", natural)
		formatsNoAlert(s, "image open")
		verified = append(verified, map[string]any{"format": "image", "file": "docs/pic.png", "tabSelected": true, "naturalSize": natural})

		// f. DOCX: the paged editor mounts in the active pane and shows the paragraph. Opened, then edited.
		formatsOpenFromSidebar(s, "doc.docx")
		s.Eventually("doc.docx paged editor mounted in the active pane", 90*time.Second, func() bool { return s.Exists(formatsDocxPages) })
		s.Eventually("doc.docx paragraph text shown in the active pane", 60*time.Second, func() bool {
			return strings.Contains(formatsActiveText(s), formatsDocxText)
		})
		formatsNoAlert(s, "docx open")
		verified = append(verified, map[string]any{"format": "docx", "file": "docs/doc.docx", "tabSelected": true,
			"pagedEditorMounted": true, "paragraphTextShown": formatsDocxText})

		// f2. DOCX save: type a marker into the paragraph and save. The package on disk must be a valid
		// ZIP that differs from the original and holds the required OOXML parts, and the tab is clean.
		docxOriginal := s.Read(docxPath)
		s.StartEditing()
		var paragraph vr.Locator
		s.Eventually("docx: the painted paragraph is on screen", 30*time.Second, func() bool {
			for i, m := range s.All(vr.Locator{Text: formatsDocxText}) {
				if m.Visible {
					paragraph = vr.Locator{Text: formatsDocxText, Nth: i}
					return true
				}
			}
			return false
		})
		s.Click(paragraph)
		s.Eventually("docx: editor focused before moving caret to end", 15*time.Second, func() bool {
			m, ok := s.Look(formatsDocxEditable)
			return ok && m.State.Focused && s.CaretIn(formatsDocxEditable).Inside
		})
		if vr.Mod() == "cmd" {
			s.Key("cmd+right")
		} else {
			s.Key("end")
		}
		s.Eventually("docx: caret at end of paragraph", 30*time.Second, func() bool {
			c := s.CaretIn(formatsDocxEditable)
			return c.Inside && c.Collapsed != nil && *c.Collapsed && c.Offset != nil && *c.Offset == len(formatsDocxText)
		})
		s.Type(" DOCXSAVED")
		s.Eventually("docx: editor shows marker", 15*time.Second, func() bool {
			return strings.Contains(formatsActiveText(s), "DOCXSAVED")
		})
		s.Key(vr.Mod() + "+s")
		docxSaved := s.WaitFile("docx: file on disk changes after save", docxPath, 90*time.Second, func(b []byte) bool {
			return !bytes.Equal(b, docxOriginal) && len(b) > 0
		})
		if !bytes.HasPrefix(docxSaved, []byte{0x50, 0x4b, 0x03, 0x04}) || !bytes.Contains(docxSaved, []byte{0x50, 0x4b, 0x05, 0x06}) {
			s.T.Fatalf("docx: saved bytes are a ZIP package: %d bytes, header %x", len(docxSaved), docxSaved[:min(4, len(docxSaved))])
		}
		s.Eventually("docx: tab clean after save", 30*time.Second, func() bool { return !s.Exists(formatsDirty) })
		formatsNoAlert(s, "docx save")
		// Required OOXML part names appear verbatim in the ZIP headers (names are ASCII).
		for _, part := range []string{"[Content_Types].xml", "_rels/.rels", "word/document.xml"} {
			s.Require(bytes.Contains(docxSaved, []byte(part)), "docx: saved package has required OOXML part: %s", part)
		}
		// Reopen: close the tab, open the saved file fresh from the sidebar, and assert the edit is shown.
		s.Key(vr.Mod() + "+w")
		s.Eventually("docx: tab closed before reopen", 30*time.Second, func() bool { return !formatsHasTab(s, "/docs/doc.docx") })
		formatsOpenFromSidebar(s, "doc.docx")
		s.Eventually("docx reopen: paged editor mounted", 90*time.Second, func() bool { return s.Exists(formatsDocxPages) })
		s.Eventually("docx reopen: saved edit present", 60*time.Second, func() bool {
			return strings.Contains(formatsActiveText(s), "DOCXSAVED")
		})
		formatsNoAlert(s, "docx reopen")
		verified = append(verified, map[string]any{"format": "docx", "file": "docs/doc.docx", "savedOnDisk": true,
			"zipPackage": true, "ooxmlParts": true, "reopenedWithEdit": true, "bytes": len(docxSaved), "tabCleanAfterSave": true})

		// g. HTML: a preview iframe (safe or interactive) mounts in the active pane.
		formatsOpenFromSidebar(s, "page.html")
		s.Eventually("page.html preview iframe mounted", 60*time.Second, func() bool { return s.Exists(formatsHTMLFrame) })
		// The Interactive frame is another origin, so its text is not readable from the page; Find looks inside it.
		htmlPreviewOpenFind(s)
		htmlPreviewFindOne(s, "Hello page")
		htmlPreviewCloseFind(s)
		formatsNoAlert(s, "html open")
		s.Eventually("html preview served from viewright-preview", 30*time.Second, func() bool {
			return formatsPreviewServed(s, `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`)
		})
		s.Eventually("site-root notice for a folder without a marker", 30*time.Second, func() bool {
			return s.Exists(`[data-vr-pane-state="active"] [data-vr-site-root-notice]`)
		})

		// MDX: the preview frame is served by the same protocol, compiles without an error card, and nothing alerts.
		formatsOpenFromSidebar(s, "deck.mdx")
		s.Eventually("mdx preview served from viewright-preview", 60*time.Second, func() bool {
			return formatsPreviewServed(s, `[data-vr-pane-state="active"] iframe[title="MDX preview"]`)
		})
		s.Never("an MDX error card is showing", 2*time.Second, func() bool {
			return s.Exists("[data-vr-mdx-error-card]")
		})
		formatsNoAlert(s, "mdx open")
		formatsOpenFromSidebar(s, "page.html")
		verified = append(verified, map[string]any{"format": "html", "file": "docs/page.html", "tabSelected": true,
			"previewIframeMounted": true, "frameTextFound": true})

		// h. One tab per opened file, the last opened one selected, nothing alerting.
		var tabs []string
		for _, m := range s.All(formatsTabs) {
			tabs = append(tabs, formatsNormal(m.Attrs["data-vr-tab-path"]))
		}
		s.T.Logf("tabs: %q", tabs)
		s.Require(len(tabs) == initialTabs+6, "one tab per opened file: expected %d tabs (%d pre-existing + 6), found %q", initialTabs+6, initialTabs, tabs)
		for _, suffix := range []string{"/docs/edit.md", "/docs/note.txt", "/docs/pic.png", "/docs/doc.docx", "/docs/page.html", "/docs/deck.mdx"} {
			found := false
			for _, tab := range tabs {
				if strings.HasSuffix(tab, suffix) {
					found = true
				}
			}
			s.Require(found, "one tab per opened file: no tab ends with %s; tabs: %q", suffix, tabs)
		}
		s.WaitActiveTab("/docs/page.html", 10*time.Second)
		formatsNoAlert(s, "all formats opened")

		metrics, err := json.MarshalIndent(map[string]any{
			"docx":     "opened from a generated stored-ZIP package; paged editor mounted and paragraph text shown",
			"tabCount": len(tabs),
			"tabs":     tabs,
			"formats":  verified,
		}, "", "  ")
		if err != nil {
			s.T.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(s.Evidence, "formats-metrics.json"), metrics, 0o644); err != nil {
			s.T.Fatal(err)
		}

		// i. Visual audit evidence only.
		if os.Getenv("VIEWRIGHT_QA_VISUAL") == "1" {
			s.Screenshot("formats-final")
		}
	})
}
