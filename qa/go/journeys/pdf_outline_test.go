package journeys

import (
	"bytes"
	"fmt"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	pdfOutlineFixture    = "src-tauri/qa-e2e/fixtures/outline-two-page.pdf"
	pdfOutlineDoc        = "outline-two-page.pdf"
	pdfOutlineButton     = `button[aria-label="Outline bookmarks"]`
	pdfOutlinePageField  = `input[aria-label="Page number"]`
	pdfOutlineWindowH    = 900
)

func pdfOutlineEntry(title string) string {
	return `button[title="` + title + `"]`
}

func pdfOutlinePage(s *vr.Session) string {
	m, _ := s.Look(pdfOutlinePageField)
	return m.Value()
}

// pdfOutlineVisible says whether page slot n has a height and sits in the upper half of the window
// and below its top edge. The window height stands in for the page's inner height.
func pdfOutlineVisible(s *vr.Session, n int) bool {
	m, ok := s.Look(fmt.Sprintf(`[data-page="%d"]`, n))
	return ok && m.Box.Height > 0 && m.Box.Y < pdfOutlineWindowH/2 && m.Box.Y+m.Box.Height > 0
}

// TestPDFOutlineEntriesNavigateToTheirPages is pdf_outline_entries_navigate_to_their_pages: Chapter Two
// shows page 2, Chapter One shows page 1, and the PDF on disk is unchanged for a second after navigation.
//
// Not covered here, still in Rust: the Rust test scrolls each outline entry into view by script before
// it clicks; this port clicks where the door reports the entry, so an entry outside the panel's
// visible part fails the click rather than being scrolled to.
func TestPDFOutlineEntriesNavigateToTheirPages(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		doc := s.Copy(pdfOutlineFixture, pdfOutlineDoc)
		source := s.Read(s.RepoFile(pdfOutlineFixture))
		s.OpenFile(doc)
		s.Eventually("page 1 shown on open", 90*time.Second, func() bool { return pdfOutlinePage(s) == "1" })

		s.ClickUntil("Outline bookmarks panel", pdfOutlineButton, 8*time.Second, func() bool {
			return s.Attr(pdfOutlineButton, "aria-pressed") == "true"
		})
		for _, title := range []string{"Chapter One", "Chapter Two"} {
			s.Eventually(fmt.Sprintf("outline lists %s", title), 20*time.Second, func() bool {
				return s.Exists(pdfOutlineEntry(title))
			})
		}

		for _, f := range []struct {
			title string
			page  int
		}{{"Chapter Two", 2}, {"Chapter One", 1}} {
			want := fmt.Sprint(f.page)
			s.ClickUntil(fmt.Sprintf("outline entry %s", f.title), pdfOutlineEntry(f.title), 8*time.Second, func() bool {
				return pdfOutlinePage(s) == want
			})
			s.Eventually(fmt.Sprintf("page %d is in the visible viewer after %s", f.page, f.title), 10*time.Second, func() bool {
				return pdfOutlineVisible(s, f.page)
			})
		}

		s.Never("the PDF bytes change by navigation", time.Second, func() bool {
			return !bytes.Equal(s.Read(doc), source)
		})
		s.Unchanged(doc, source)
	})
}
