package journeys

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	pdfEditFixture      = "src-tauri/qa-e2e/fixtures/proof-text-50page.pdf"
	pdfEditDoc          = "proof-text-50page.pdf"
	pdfEditSlot         = `[data-page="1"]`
	pdfEditEditor       = `[data-pdf-inline-text-editor]`
	pdfEditSourceEditor = `[data-pdf-inline-text-editor][data-draft-kind="sourceEdit"]`
	pdfEditAddEditor    = `[data-pdf-inline-text-editor][data-draft-kind="addText"]`
	pdfEditDirty        = vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`
	pdfEditEditButton   = `[aria-label="Edit PDF text"]`
	pdfEditAddedText    = "QA ADDED TEXT"
	pdfEditWindowHeight = 2400
)

// pdfEditPainted says whether page 1's canvas has a bitmap width above 0 and the slot is wider than 400.
func pdfEditPainted(s *vr.Session) bool {
	c, ok := s.Look(`[data-page="1"] canvas`)
	slot, slotOK := s.Look(pdfEditSlot)
	return ok && c.Attrs["width"] != "" && c.Attrs["width"] != "0" && slotOK && slot.Box.Width > 400
}

// pdfEditOnPage says whether a window point is on page 1, clear of the top bar and the bottom edge.
// The window height is the one the page measures (s.Height), which the system may have clamped.
func pdfEditOnPage(s *vr.Session, slot vr.Box, x, y float64) bool {
	return x > slot.X+4 && x < slot.X+slot.Width-4 && y > 120 && y < s.Height-70
}

func pdfEditLetter(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}

// pdfEditPickWord is the first run of letters, five or more, whose one-letter rotation differs from it.
// Rotating letters of the same word keeps the length and only uses glyphs the source font already has.
func pdfEditPickWord(text string) (start int, word, rotated string, ok bool) {
	for i := 0; i < len(text); {
		if !pdfEditLetter(text[i]) {
			i++
			continue
		}
		start = i
		for i < len(text) && pdfEditLetter(text[i]) {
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

type pdfEditCandidate struct {
	line  vr.PDFLine
	after string
}

// pdfEditCandidates lists the lines of page 1 that have a rotatable word, top line first. The
// replacement is the line with that word rotated: the same letters in the same font, so the same width.
//
// Ported in another form: the Rust test asks the product's engine which replacement it accepts. Here
// the first rotation is used without that check; if the app refuses it, the journey fails at the commit step.
func pdfEditCandidates(lines []vr.PDFLine) []pdfEditCandidate {
	var out []pdfEditCandidate
	for _, l := range lines {
		start, word, rotated, ok := pdfEditPickWord(l.Text)
		if !ok {
			continue
		}
		after := l.Text[:start] + rotated + l.Text[start+len(word):]
		out = append(out, pdfEditCandidate{line: l, after: after})
	}
	return out
}

// pdfEditEmptyPoints lists PDF points of page 1 clear of every line by the margins the Rust test uses:
// 190 to the right, 10 to the left, 40 above and 30 below. A point is clear when, for every box, one of
// the four margins holds. The boxes are the PDF reader's text lines (baseline to the largest font size),
// where the Rust test uses the engine's text islands.
func pdfEditEmptyPoints(lines []vr.PDFLine) [][2]float64 {
	media := vr.PDFLetter
	var out [][2]float64
	for y := media[3] - 60; y > media[1]+60; y -= 12 {
		for x := media[0] + 72; x < media[2]-200; x += 24 {
			clear := true
			for _, l := range lines {
				x0, y0, x1, y1 := l.X, l.Y, l.X+l.W, l.Y+l.H
				if !(x+190 < x0 || x-10 > x1 || y+40 < y0 || y-30 > y1) {
					clear = false
					break
				}
			}
			if clear {
				out = append(out, [2]float64{x, y})
			}
		}
	}
	return out
}

// pdfEditFirstOnPage is the window point of the first PDF point in chunk that is on page 1.
func pdfEditFirstOnPage(s *vr.Session, slot vr.Box, chunk [][2]float64) (float64, float64, bool) {
	for _, p := range chunk {
		x, y := vr.PDFPageToWindow(slot, vr.PDFLetter, p[0], p[1])
		if pdfEditOnPage(s, slot, x, y) {
			return x, y, true
		}
	}
	return 0, 0, false
}

// pdfEditReplaceLine opens the inline editor on the first of six candidates whose editor opens on
// exactly that line, selects its text, types the replacement and presses Enter. It returns the
// original and the new text.
func pdfEditReplaceLine(s *vr.Session, candidates []pdfEditCandidate, slot vr.Box) (string, string) {
	s.T.Helper()
	for i, c := range candidates {
		if i == 6 {
			break
		}
		x, y := vr.PDFPageToWindow(slot, vr.PDFLetter, c.line.X+c.line.W/2, c.line.Y+c.line.H/2)
		if !pdfEditOnPage(s, slot, x, y) {
			continue
		}
		s.ClickAt(x, y, 1)
		if !s.Within(4*time.Second, func() bool { return s.Exists(pdfEditSourceEditor) }) {
			s.Key("escape")
			s.Within(3*time.Second, func() bool { return !s.Exists(pdfEditEditor) })
			continue
		}
		draft := s.One(pdfEditEditor).Text
		if draft != c.line.Text {
			s.Key("escape")
			continue
		}
		s.ClickTimes(pdfEditEditor, 3)
		s.Type(c.after)
		s.Eventually("editor shows replaced text", 15*time.Second, func() bool {
			m, ok := s.Look(pdfEditEditor)
			return ok && m.Text == c.after
		})
		s.Key("enter")
		return draft, c.after
	}
	s.T.Fatal("replace a word: none of the first 6 editable lines opened an inline editor")
	return "", ""
}

// TestPDFTextEditSavesThroughTheRealEngine is pdf_text_edit_saves_through_the_real_engine: one word on
// page 1 is replaced and one text block is added with real input, the app saves, and the file on disk
// holds the new text and not the original.
//
// Not covered here, still in Rust: the app's failure paths for a refused replacement (the Rust test
// replaces only text the engine accepts); the check that page 1 is unrotated (the engine's rotation 0,
// which the door does not show); the scroll of page 1 to the top of the window (the door clicks only
// what the window shows, so a page scrolled out of view fails the journey); and the VIEWRIGHT_QA_SUBDIR,
// VIEWRIGHT_QA_NO_OPEN, VIEWRIGHT_QA_OPEN_MD and VIEWRIGHT_QA_TRACE diagnostic launches, which change the
// launch, not a check.
func TestPDFTextEditSavesThroughTheRealEngine(t *testing.T) {
	vr.Run(t, vr.Options{Height: pdfEditWindowHeight}, func(s *vr.Session) {
		doc := s.Copy(pdfEditFixture, pdfEditDoc)
		source := s.Read(doc)
		sourceSHA := vr.SHA256(source)
		sourceLines, err := vr.PDFLines(source, 1)
		if err != nil {
			t.Fatalf("source page 1 reads: %v", err)
		}
		candidates := pdfEditCandidates(sourceLines)
		s.Require(len(candidates) > 0, "fixture page 1 has no line with a word that can be rotated")
		empty := pdfEditEmptyPoints(sourceLines)
		s.Require(len(empty) > 0, "no empty area on page 1 for the added text")

		s.OpenFile(doc)
		s.Eventually("PDF page 1 painted", 60*time.Second, func() bool { return pdfEditPainted(s) })
		slot := s.One(pdfEditSlot).Box

		s.StartEditing()
		s.Click(pdfEditEditButton)
		s.WaitAttr(pdfEditEditButton, "aria-pressed", "true", 10*time.Second)

		original, replacement := pdfEditReplaceLine(s, candidates, slot)
		s.Eventually("replacement committed (editor closed, tab dirty)", 20*time.Second, func() bool {
			return !s.Exists(pdfEditEditor) && s.Exists(pdfEditDirty)
		})

		added := false
		for start := 0; start < len(empty) && !added; start += 40 {
			chunk := empty[start:min(start+40, len(empty))]
			x, y, ok := pdfEditFirstOnPage(s, slot, chunk)
			if !ok {
				continue
			}
			s.ClickAt(x, y, 1)
			if !s.Within(10*time.Second, func() bool { return s.Exists(pdfEditAddEditor) }) {
				t.Logf("click at (%.0f, %.0f) opened no add-text editor; trying the next empty point", x, y)
				continue
			}
			s.Type(pdfEditAddedText)
			s.Eventually("editor shows added text", 15*time.Second, func() bool {
				m, ok := s.Look(pdfEditEditor)
				return ok && m.Text == pdfEditAddedText
			})
			s.Key("enter")
			added = true
		}
		s.Require(added, "add text: no empty point in the viewport opened an add-text editor")
		s.Eventually("added text committed", 20*time.Second, func() bool { return !s.Exists(pdfEditEditor) })

		s.Key(vr.Mod() + "+s")
		saved := s.WaitFile("the PDF bytes change after save", doc, 90*time.Second, func(b []byte) bool {
			return vr.SHA256(b) != sourceSHA
		})
		s.Eventually("document clean after save", 60*time.Second, func() bool { return !s.Exists(pdfEditDirty) })

		if !bytes.HasPrefix(saved, []byte("%PDF")) {
			t.Fatal("saved file does not start with %PDF")
		}
		if vr.SHA256(saved) == sourceSHA {
			t.Fatal("saved file is byte-identical to the source")
		}
		savedLines, err := vr.PDFLines(saved, 1)
		if err != nil {
			t.Fatalf("saved PDF page 1 reads: %v", err)
		}
		texts := make([]string, len(savedLines))
		for i, l := range savedLines {
			texts[i] = l.Text
		}
		joined := strings.Join(texts, "\n")
		t.Logf("saved page 1 text: %s", joined)
		if !strings.Contains(joined, pdfEditAddedText) {
			t.Fatalf("saved page 1 lacks %q", pdfEditAddedText)
		}
		if !strings.Contains(joined, replacement) {
			t.Fatalf("saved page 1 lacks the replaced line text %q", replacement)
		}
		if strings.Contains(joined, original) {
			t.Fatalf("saved page 1 still has the original line text %q", original)
		}
	})
}
