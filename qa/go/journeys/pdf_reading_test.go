package journeys

import (
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	pdfReadingFixture       = "docs/qa/fixtures/pdf/proof-text-50page.pdf"
	pdfReadingDoc           = "proof-text-50page.pdf"
	pdfReadingPageField     = `input[aria-label="Page number"]`
	pdfReadingZoomField     = `input[aria-label="Zoom percentage"]`
	pdfReadingCanvas        = `[data-page="1"] canvas`
	pdfReadingSlot          = `[data-page="1"]`
	pdfReadingEditor        = `[data-pdf-inline-text-editor]`
	pdfReadingSourceEdit    = `[data-pdf-inline-text-editor][data-draft-kind="sourceEdit"]`
	pdfReadingDirty         = vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`
	pdfReadingEditButton    = `[aria-label="Edit PDF text"]`
	pdfReadingPalette       = `[role="dialog"][aria-label="Command palette"]`
	pdfReadingPaletteSearch = `[aria-label="Search files and commands"]`
	pdfReadingCopyCommand   = `[data-command="cmd:copy-as-markdown"]`
	pdfReadingSentinel      = "QA-SENTINEL-BEFORE-COPY-AS-MARKDOWN"
	pdfReadingPageOneText   = "external link below"
	pdfReadingWindowHeight  = 2400
)

// pdfReadingPage is what the page field reads now.
func pdfReadingPage(s *vr.Session) string {
	m, _ := s.Look(pdfReadingPageField)
	return m.Value()
}

// pdfReadingZoom is what the zoom field reads now.
func pdfReadingZoom(s *vr.Session) string {
	m, _ := s.Look(pdfReadingZoomField)
	return m.Value()
}

// pdfReadingPainted says whether page 1's canvas has a bitmap width above 0.
func pdfReadingPainted(s *vr.Session) bool {
	m, ok := s.Look(pdfReadingCanvas)
	n, err := strconv.Atoi(m.Attrs["width"])
	return ok && err == nil && n > 0
}

// pdfReadingOrientation is "portrait" or "landscape" from page 1's canvas box, "" while it is not drawn.
func pdfReadingOrientation(s *vr.Session) string {
	m, ok := s.Look(pdfReadingCanvas)
	if !ok || m.Box.Width <= 0 || m.Box.Height <= 0 {
		return ""
	}
	if m.Box.Height > m.Box.Width {
		return "portrait"
	}
	return "landscape"
}

// pdfReadingOnPage says whether a window point is on page 1, clear of the top bar and the bottom edge.
// The window height is the one the page measures (s.Height), which the system may have clamped.
func pdfReadingOnPage(s *vr.Session, slot vr.Box, x, y float64) bool {
	return x > slot.X+4 && x < slot.X+slot.Width-4 && y > 120 && y < s.Height-70
}

func pdfReadingLetter(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}

// pdfReadingPickWord is the first run of letters, five or more, whose one-letter rotation differs from it.
func pdfReadingPickWord(text string) (start int, word, rotated string, ok bool) {
	for i := 0; i < len(text); {
		if !pdfReadingLetter(text[i]) {
			i++
			continue
		}
		start = i
		for i < len(text) && pdfReadingLetter(text[i]) {
			i++
		}
		w := text[start:i]
		if len(w) >= 5 {
			if r := w[1:] + w[:1]; r != w {
				return start, w, r, true
			}
		}
	}
	return 0, "", "", false
}

type pdfReadingCandidate struct {
	line  vr.PDFLine
	after string
}

// pdfReadingCandidates lists the lines of page 1 that have a rotatable word, top line first. The
// replacement is the line with that word rotated: the same letters in the same font, so the same width.
func pdfReadingCandidates(lines []vr.PDFLine) []pdfReadingCandidate {
	var out []pdfReadingCandidate
	for _, l := range lines {
		start, word, rotated, ok := pdfReadingPickWord(l.Text)
		if !ok {
			continue
		}
		after := l.Text[:start] + rotated + l.Text[start+len(word):]
		out = append(out, pdfReadingCandidate{line: l, after: after})
	}
	return out
}

// pdfReadingReplaceLine opens the inline editor on the first of six candidates whose editor opens on
// exactly that line, selects its text, types the replacement and presses Enter. It returns the
// original and the new text.
func pdfReadingReplaceLine(s *vr.Session, candidates []pdfReadingCandidate, slot vr.Box) (string, string) {
	s.T.Helper()
	for i, c := range candidates {
		if i == 6 {
			break
		}
		x, y := vr.PDFPageToWindow(slot, vr.PDFLetter, c.line.X+c.line.W/2, c.line.Y+c.line.H/2)
		if !pdfReadingOnPage(s, slot, x, y) {
			continue
		}
		s.ClickAt(x, y, 1)
		if !s.Within(4*time.Second, func() bool { return s.Exists(pdfReadingSourceEdit) }) {
			s.Key("escape")
			s.Within(3*time.Second, func() bool { return !s.Exists(pdfReadingEditor) })
			continue
		}
		draft := s.One(pdfReadingEditor).Text
		if draft != c.line.Text {
			s.Key("escape")
			continue
		}
		s.ClickTimes(pdfReadingEditor, 3)
		s.Type(c.after)
		s.Eventually("the editor shows the replaced text", 15*time.Second, func() bool {
			m, ok := s.Look(pdfReadingEditor)
			return ok && m.Text == c.after
		})
		s.Key("enter")
		return draft, c.after
	}
	s.T.Fatal("replace a word: none of the first 6 editable lines opened an inline editor")
	return "", ""
}

// pdfReadingOpenPalette opens the command palette with the app's shortcut, three times at most.
func pdfReadingOpenPalette(s *vr.Session) {
	s.T.Helper()
	for range 3 {
		if s.Exists(pdfReadingPalette) {
			return
		}
		s.Key(vr.Mod() + "+shift+p")
		if s.Within(6*time.Second, func() bool { return s.Exists(pdfReadingPalette) }) {
			return
		}
	}
	s.T.Fatal("command palette opens: never opened after three shortcuts")
}

// TestPDFRotateTurnsThePageAndBack is pdf_rotate_turns_the_page_and_back: Rotate right makes page 1
// landscape, Rotate left makes it portrait again, and the PDF on disk is unchanged.
func TestPDFRotateTurnsThePageAndBack(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		doc := s.Copy(pdfReadingFixture, pdfReadingDoc)
		source := s.Read(doc)
		s.OpenFile(doc)
		s.Eventually("page 1 shown on open", 90*time.Second, func() bool { return pdfReadingPage(s) == "1" })
		s.Eventually("PDF page 1 painted", 60*time.Second, func() bool { return pdfReadingPainted(s) })

		if before := pdfReadingOrientation(s); before != "portrait" {
			t.Fatalf("page 1 starts portrait: ACTUAL %q EXPECTED \"portrait\"", before)
		}

		s.Click(`[aria-label="Rotate right"]`)
		s.Eventually("page 1 is landscape after Rotate right", 20*time.Second, func() bool {
			return pdfReadingOrientation(s) == "landscape"
		})

		s.Click(`[aria-label="Rotate left"]`)
		s.Eventually("page 1 is portrait after Rotate left", 20*time.Second, func() bool {
			return pdfReadingOrientation(s) == "portrait"
		})

		s.Unchanged(doc, source)
	})
}

// TestPDFLastPageIsRestoredAfterReopen is pdf_last_page_is_restored_after_reopen: page 7 is shown
// again after the app stops and the same document opens on the same data, and the PDF is unchanged.
func TestPDFLastPageIsRestoredAfterReopen(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		doc := s.Copy(pdfReadingFixture, pdfReadingDoc)
		source := s.Read(doc)
		s.OpenFile(doc)
		s.Eventually("page 1 shown on open", 90*time.Second, func() bool { return pdfReadingPage(s) == "1" })

		s.ClickTimes(pdfReadingPageField, 3)
		s.Type("7")
		s.Key("enter")
		s.Eventually("page 7 shown before closing", 30*time.Second, func() bool { return pdfReadingPage(s) == "7" })

		s.Restart()
		s.OpenFile(doc)
		shown := ""
		if !s.Within(90*time.Second, func() bool {
			shown = pdfReadingPage(s)
			return shown == "7"
		}) {
			t.Fatalf("last page restored after reopening: ACTUAL page %q EXPECTED page \"7\"", shown)
		}

		s.Unchanged(doc, source)
	})
}

// TestPDFUndoAndRedoAfterZoomChanges is pdf_undo_and_redo_after_zoom_changes: an edit on page 1 is
// undone to a clean tab after a zoom change, redone after another zoom change, and the saved file
// carries the redone text with no page error and no history error in the app log.
//
// Ported in another form: the Rust test asks the product's engine which replacement it accepts. This
// journey takes the first long word of each line and rotates it, which keeps the letters and so the
// width in the same font. If the app refuses that text, the journey fails at the commit step.
func TestPDFUndoAndRedoAfterZoomChanges(t *testing.T) {
	vr.Run(t, vr.Options{Height: pdfReadingWindowHeight}, func(s *vr.Session) {
		doc := s.Copy(pdfReadingFixture, pdfReadingDoc)
		source := s.Read(doc)
		sourceSHA := vr.SHA256(source)
		sourceLines, err := vr.PDFLines(source, 1)
		if err != nil {
			t.Fatalf("source page 1 reads: %v", err)
		}
		candidates := pdfReadingCandidates(sourceLines)
		s.Require(len(candidates) > 0, "fixture page 1 has no line with a word that can be rotated")

		s.OpenFile(doc)
		s.Eventually("PDF page 1 painted", 60*time.Second, func() bool {
			m, ok := s.Look(pdfReadingSlot)
			return pdfReadingPainted(s) && ok && m.Box.Width > 400
		})

		s.StartEditing()
		s.Click(pdfReadingEditButton)
		s.WaitAttr(pdfReadingEditButton, "aria-pressed", "true", 10*time.Second)

		original, replacement := pdfReadingReplaceLine(s, candidates, s.One(pdfReadingSlot).Box)
		s.Eventually("replacement committed (editor closed, tab dirty)", 20*time.Second, func() bool {
			return !s.Exists(pdfReadingEditor) && s.Exists(pdfReadingDirty)
		})

		zoomBefore := pdfReadingZoom(s)
		s.Click(`[aria-label="Zoom in"]`)
		s.Eventually("zoom changed by Zoom in", 15*time.Second, func() bool { return pdfReadingZoom(s) != zoomBefore })
		zoomed := pdfReadingZoom(s)

		s.Key(vr.Mod() + "+z")
		s.Eventually("undo returns the tab to clean", 20*time.Second, func() bool { return !s.Exists(pdfReadingDirty) })

		s.Click(`[aria-label="Zoom out"]`)
		s.Eventually("zoom changed by Zoom out", 15*time.Second, func() bool { return pdfReadingZoom(s) != zoomed })

		s.Key(vr.Mod() + "+shift+z")
		s.Eventually("redo makes the tab dirty again", 20*time.Second, func() bool { return s.Exists(pdfReadingDirty) })

		s.Key(vr.Mod() + "+s")
		saved := s.WaitFile("the PDF bytes change after save", doc, 90*time.Second, func(b []byte) bool {
			return vr.SHA256(b) != sourceSHA
		})
		s.Eventually("document clean after save", 60*time.Second, func() bool { return !s.Exists(pdfReadingDirty) })

		savedLines, err := vr.PDFLines(saved, 1)
		if err != nil {
			t.Fatalf("saved PDF page 1 reads: %v", err)
		}
		texts := make([]string, len(savedLines))
		for i, l := range savedLines {
			texts[i] = l.Text
		}
		joined := strings.Join(texts, "\n")
		t.Logf("saved page 1 text after redo: %s", joined)
		if !strings.Contains(joined, replacement) {
			t.Fatalf("redone text is on disk: ACTUAL page 1 lacks %q", replacement)
		}
		if strings.Contains(joined, original) {
			t.Fatalf("original text is gone from disk: ACTUAL page 1 still has %q", original)
		}

		if errs := s.PageErrors(); len(errs) > 0 {
			t.Fatalf("no page errors during undo and redo: ACTUAL %v", errs)
		}
		// The log can name the owner's files, so only the count is reported.
		historyErrors := 0
		for _, line := range strings.Split(strings.ToLower(s.Log()), "\n") {
			if strings.Contains(line, "history") && (strings.Contains(line, "null") || strings.Contains(line, "error")) {
				historyErrors++
			}
		}
		if historyErrors > 0 {
			t.Fatalf("no null-history errors in the log: ACTUAL %d line(s)", historyErrors)
		}
	})
}

// TestPDFCopyAsMarkdownPutsPageTextOnTheClipboard is pdf_copy_as_markdown_puts_page_text_on_the_clipboard:
// the palette's Copy as Markdown puts Markdown with the page 1 text on the clipboard.
//
// The test replaces the real clipboard: takeClipboard gates it before the app starts. The clipboard is
// written and read outside the app through clipboardWrite and clipboardRead, not through the door.
func TestPDFCopyAsMarkdownPutsPageTextOnTheClipboard(t *testing.T) {
	takeClipboard(t)
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		doc := s.Copy(pdfReadingFixture, pdfReadingDoc)
		s.OpenFile(doc)
		s.Eventually("page 1 shown on open", 90*time.Second, func() bool { return pdfReadingPage(s) == "1" })

		clipboardWrite(t, pdfReadingSentinel)
		if got := strings.TrimSpace(clipboardRead(t)); got != pdfReadingSentinel {
			t.Fatalf("clipboard sentinel set: the OS clipboard holds %q, not the sentinel", got)
		}

		pdfReadingOpenPalette(s)
		s.SetField(pdfReadingPaletteSearch, "Copy as Markdown")
		s.Eventually("Copy as Markdown listed for a PDF", 20*time.Second, func() bool {
			return s.Exists(pdfReadingCopyCommand)
		})

		s.ClickUntil("Copy as Markdown command", pdfReadingCopyCommand, 8*time.Second, func() bool {
			return !s.Exists(pdfReadingPalette)
		})

		copied := ""
		if !s.Within(60*time.Second, func() bool {
			copied = clipboardRead(t)
			return copied != pdfReadingSentinel && strings.Contains(copied, pdfReadingPageOneText)
		}) {
			t.Fatalf("clipboard carries Markdown with page 1 text: ACTUAL clipboard %q EXPECTED text containing %q",
				copied[:min(len(copied), 160)], pdfReadingPageOneText)
		}
		t.Logf("copied Markdown: %s", copied[:min(len(copied), 400)])
	})
}
