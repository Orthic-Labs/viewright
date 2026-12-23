package journeys

import (
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

// The line replacement that the PDF editing and PDF reading journeys share.

const (
	pdfLineEditor       = `[data-pdf-inline-text-editor]`
	pdfLineSourceEditor = `[data-pdf-inline-text-editor][data-draft-kind="sourceEdit"]`
)

// pdfLineOnPage says whether a window point is on page 1, clear of the top bar and the bottom edge.
// The window height is the one the page measures (s.Height), which the system may have clamped.
func pdfLineOnPage(s *vr.Session, slot vr.Box, x, y float64) bool {
	return x > slot.X+4 && x < slot.X+slot.Width-4 && y > 120 && y < s.Height-70
}

func pdfLineLetter(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}

// pdfLinePickWord is the first run of letters, five or more, whose one-letter rotation differs from it.
// Rotating letters of the same word keeps the length and only uses glyphs the source font already has.
func pdfLinePickWord(text string) (start int, word, rotated string, ok bool) {
	for i := 0; i < len(text); {
		if !pdfLineLetter(text[i]) {
			i++
			continue
		}
		start = i
		for i < len(text) && pdfLineLetter(text[i]) {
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

type pdfLineCandidate struct {
	line  vr.PDFLine
	after string
}

// pdfLineCandidates lists the lines of page 1 that have a rotatable word, top line first. The
// replacement is the line with that word rotated: the same letters in the same font, so the same width.
//
// Ported in another form: the Rust test asks the product's engine which replacement it accepts. Here
// the first rotation is used without that check; if the app refuses it, the journey fails at the commit step.
func pdfLineCandidates(lines []vr.PDFLine) []pdfLineCandidate {
	var out []pdfLineCandidate
	for _, l := range lines {
		start, word, rotated, ok := pdfLinePickWord(l.Text)
		if !ok {
			continue
		}
		after := l.Text[:start] + rotated + l.Text[start+len(word):]
		out = append(out, pdfLineCandidate{line: l, after: after})
	}
	return out
}

// pdfLineReplace opens the inline editor on the first of six candidates whose editor opens on
// exactly that line, selects its text, types the replacement and presses Enter. It returns the
// original and the new text.
func pdfLineReplace(s *vr.Session, candidates []pdfLineCandidate, slot vr.Box) (string, string) {
	s.T.Helper()
	for i, c := range candidates {
		if i == 6 {
			break
		}
		x, y := vr.PDFPageToWindow(slot, vr.PDFLetter, c.line.X+c.line.W/2, c.line.Y+c.line.H/2)
		if !pdfLineOnPage(s, slot, x, y) {
			continue
		}
		s.ClickAt(x, y, 1)
		if !s.Within(4*time.Second, func() bool { return s.Exists(pdfLineSourceEditor) }) {
			s.Key("escape")
			s.Within(3*time.Second, func() bool { return !s.Exists(pdfLineEditor) })
			continue
		}
		draft := s.One(pdfLineEditor).Text
		if draft != c.line.Text {
			s.Key("escape")
			continue
		}
		s.ClickTimes(pdfLineEditor, 3)
		s.Type(c.after)
		s.Eventually("editor shows replaced text", 15*time.Second, func() bool {
			m, ok := s.Look(pdfLineEditor)
			return ok && m.Text == c.after
		})
		s.Key("enter")
		return draft, c.after
	}
	s.T.Fatal("replace a word: none of the first 6 editable lines opened an inline editor")
	return "", ""
}
