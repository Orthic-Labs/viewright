package journeys

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	pdfEditFixture      = "docs/qa/fixtures/pdf/proof-text-50page.pdf"
	pdfEditDoc          = "proof-text-50page.pdf"
	pdfEditSlot         = `[data-page="1"]`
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
		if pdfLineOnPage(s, slot, x, y) {
			return x, y, true
		}
	}
	return 0, 0, false
}

// TestPDFTextEditSavesThroughTheRealEngine is pdf_text_edit_saves_through_the_real_engine: one word on
// page 1 is replaced and one text block is added with real input, the app saves, and the file on disk
// holds the new text and not the original.
func TestPDFTextEditSavesThroughTheRealEngine(t *testing.T) {
	vr.Run(t, vr.Options{Height: pdfEditWindowHeight}, func(s *vr.Session) {
		doc := s.Copy(pdfEditFixture, pdfEditDoc)
		source := s.Read(doc)
		sourceSHA := vr.SHA256(source)
		rotation, err := vr.PDFRotation(source, 1)
		if err != nil {
			t.Fatalf("source page 1 rotation reads: %v", err)
		}
		s.Require(rotation == 0, "the journey maps clicks only for unrotated pages: page 1 is rotated %d", rotation)
		sourceLines, err := vr.PDFLines(source, 1)
		if err != nil {
			t.Fatalf("source page 1 reads: %v", err)
		}
		candidates := pdfLineCandidates(sourceLines)
		s.Require(len(candidates) > 0, "fixture page 1 has no line with a word that can be rotated")
		empty := pdfEditEmptyPoints(sourceLines)
		s.Require(len(empty) > 0, "no empty area on page 1 for the added text")

		s.OpenFile(doc)
		s.Eventually("PDF page 1 painted", 60*time.Second, func() bool { return pdfEditPainted(s) })
		slot := s.One(pdfEditSlot).Box

		s.StartEditing()
		s.Click(pdfEditEditButton)
		s.WaitAttr(pdfEditEditButton, "aria-pressed", "true", 10*time.Second)

		original, replacement := pdfLineReplace(s, candidates, slot)
		s.Eventually("replacement committed (editor closed, tab dirty)", 20*time.Second, func() bool {
			return !s.Exists(pdfLineEditor) && s.Exists(pdfEditDirty)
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
				m, ok := s.Look(pdfLineEditor)
				return ok && m.Text == pdfEditAddedText
			})
			s.Key("enter")
			added = true
		}
		s.Require(added, "add text: no empty point in the viewport opened an add-text editor")
		s.Eventually("added text committed", 20*time.Second, func() bool { return !s.Exists(pdfLineEditor) })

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
