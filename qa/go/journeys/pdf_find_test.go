package journeys

import (
	"bytes"
	"fmt"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	pdfFindPageText     = "Alpha  Beta gamma delta"
	pdfFindDoubleSpace  = "Alpha  Beta"
	pdfFindSingleSpace  = "Alpha Beta"
	pdfFindRegexPattern = `Alp[a-z]+\s+Be[a-z]+`
	pdfFindInvalid      = "(Alpha"
	pdfFindRegexToggle  = `button[aria-label="Regex"]`
	pdfFindMarks        = `[data-page="1"] mark`
	pdfFindSlot         = `[data-page="1"]`
)

// pdfFindBuildPDF is a one-page PDF with text drawn in Helvetica at 24 pt, with the xref table computed
// as the Rust journey computes it. Its "%%EOF" is literal, as in the Rust original.
func pdfFindBuildPDF(text string) []byte {
	content := fmt.Sprintf("BT /F1 24 Tf 72 700 Td (%s) Tj ET", text)
	objects := []string{
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		fmt.Sprintf("<< /Length %d >>\nstream\n%s\nendstream", len(content), content),
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	}
	var out bytes.Buffer
	out.WriteString("%PDF-1.4\n")
	offsets := make([]int, 0, len(objects))
	for i, body := range objects {
		offsets = append(offsets, out.Len())
		fmt.Fprintf(&out, "%d 0 obj\n%s\nendobj\n", i+1, body)
	}
	xref := out.Len()
	fmt.Fprintf(&out, "xref\n0 %d\n0000000000 65535 f \n", len(objects)+1)
	for _, offset := range offsets {
		fmt.Fprintf(&out, "%010d 00000 n \n", offset)
	}
	fmt.Fprintf(&out, "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(objects)+1, xref)
	return out.Bytes()
}

// pdfFindStatus types query into the Find field and waits until the status line reads exactly want.
func pdfFindStatus(s *vr.Session, query, want string) {
	s.T.Helper()
	s.SetField(vr.FindInput, query)
	s.Eventually(fmt.Sprintf("Find status for %q reads %q", query, want), 30*time.Second, func() bool {
		m, ok := s.Look(vr.FindState)
		return ok && m.Text == want
	})
}

// pdfFindPage is what the page field reads now.
// pdfFindWaitStatus waits until the Find status reads want, without typing the query again.
func pdfFindWaitStatus(s *vr.Session, want string) {
	s.T.Helper()
	s.Eventually(fmt.Sprintf("Find status reads %q", want), 30*time.Second, func() bool {
		m, ok := s.Look(vr.FindState)
		return ok && m.Text == want
	})
}

// pdfFindPage is what the page field reads now.
func pdfFindPage(s *vr.Session) string {
	m, _ := s.Look(`input[aria-label="Page number"]`)
	return m.Value()
}

// TestPDFFindDoubleSpacePhraseHighlightsPageText is pdf_find_double_space_phrase_highlights_page_text:
// the double-space phrase and the single-space phrase each report one match, the highlight covers the
// phrase inside page 1, and finding never changes the PDF on disk.
func TestPDFFindDoubleSpacePhraseHighlightsPageText(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		doc := s.Write("find-spacing.pdf", pdfFindBuildPDF(pdfFindPageText))
		source := s.Read(doc)
		s.OpenFile(doc)
		s.Eventually("page 1 shown on open", 90*time.Second, func() bool { return pdfFindPage(s) == "1" })

		s.OpenFind()
		pdfFindStatus(s, pdfFindDoubleSpace, "Match 1 of 1")
		pdfFindStatus(s, pdfFindSingleSpace, "Match 1 of 1")

		s.Eventually("highlight drawn on page 1", 30*time.Second, func() bool { return s.Count(pdfFindMarks) > 0 })
		slot := s.One(pdfFindSlot).Box
		marks := s.All(pdfFindMarks)
		if len(marks) == 0 {
			t.Fatal("highlight covers the phrase: no marks on page 1")
		}
		for _, m := range marks {
			if got := vr.Squash(m.Text); got != "Alpha Beta" {
				t.Fatalf("highlight covers the phrase: ACTUAL %q EXPECTED \"Alpha Beta\"", got)
			}
		}
		for _, m := range marks {
			b := m.Box
			inside := b.Width > 0 && b.Height > 0 &&
				b.X >= slot.X-1 && b.X+b.Width <= slot.X+slot.Width+1 &&
				b.Y >= slot.Y-1 && b.Y+b.Height <= slot.Y+slot.Height+1
			if !inside {
				t.Fatalf("highlights sit inside the page 1 slot: ACTUAL mark at %+v outside slot %+v", b, slot)
			}
		}

		s.Unchanged(doc, source)
	})
}

// TestPDFFindRegexMatchesAndLiteralDoesNot is pdf_find_regex_matches_and_literal_does_not: the regex
// matches the phrase with the toggle on, finds nothing with it off, matches again, and an unbalanced
// pattern is reported as invalid. The PDF on disk is unchanged.
func TestPDFFindRegexMatchesAndLiteralDoesNot(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		doc := s.Write("find-regex.pdf", pdfFindBuildPDF(pdfFindPageText))
		source := s.Read(doc)
		s.OpenFile(doc)
		s.Eventually("page 1 shown on open", 90*time.Second, func() bool { return pdfFindPage(s) == "1" })
		s.OpenFind()

		toggle := func(on bool) {
			want := "false"
			if on {
				want = "true"
			}
			s.ClickUntil(fmt.Sprintf("Regex toggle to %v", on), pdfFindRegexToggle, 8*time.Second, func() bool {
				return s.Attr(pdfFindRegexToggle, "aria-pressed") == want
			})
		}

		toggle(true)
		pdfFindStatus(s, pdfFindRegexPattern, "Match 1 of 1")
		// The toggle alone must update the status: no query is typed again.
		toggle(false)
		pdfFindWaitStatus(s, "No matches")
		toggle(true)
		pdfFindWaitStatus(s, "Match 1 of 1")
		pdfFindStatus(s, pdfFindInvalid, "Invalid regular expression")

		s.Unchanged(doc, source)
	})
}
