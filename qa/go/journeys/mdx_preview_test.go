package journeys

import (
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	mdxPreviewFrame     = `[data-vr-pane-state="active"] iframe[title="MDX preview"]`
	mdxPreviewErrorCard = `[data-vr-mdx-error-card]`
	mdxPreviewNext      = `button[aria-label="Next match"]`
)

// mdxPreviewDeck: `answer` is "Computed-42" only if MDX evaluated the expression; `Badge` renders its
// children only if the exported component was compiled.
const mdxPreviewDeck = `export const answer = 'Computed-' + (6 * 7);

export const Badge = ({ children }) => <mark>{children}</mark>;

# MDX journey heading

First paragraph with a needle in it.

Second paragraph with another needle.

{answer}

<Badge>Component-ok</Badge>
`

// mdxPreviewBroken is an unclosed element: the MDX compiler refuses it.
const mdxPreviewBroken = "# Broken document\n\n<div>never closed\n"

// mdxPreviewOpen writes docs/<name>, opens it and waits for its tab.
func mdxPreviewOpen(s *vr.Session, name, source string) string {
	path := s.Write("docs/"+name, []byte(source))
	s.OpenFile(path)
	s.WaitActiveTab("/docs/"+name, 90*time.Second)
	return path
}

// mdxPreviewStatus is the Find bar's status line, as the page holds it.
func mdxPreviewStatus(s *vr.Session) string {
	m, _ := s.Look(vr.FindState)
	return m.Text
}

// mdxPreviewCard is the error card's text, as the page holds it.
func mdxPreviewCard(s *vr.Session) string {
	m, _ := s.Look(mdxPreviewErrorCard)
	return m.Text
}

// mdxPreviewFind types query into the open Find bar and waits for the status line to read expect.
func mdxPreviewFind(s *vr.Session, query, expect string) {
	if expect != "No matches" {
		s.SetField(vr.FindInput, "zz-no-such-text-zz")
		s.Eventually("Find status resets to No matches", 30*time.Second, func() bool {
			return mdxPreviewStatus(s) == "No matches"
		})
	}
	s.SetField(vr.FindInput, query)
	s.Eventually(fmt.Sprintf("Find status for %q is %q", query, expect), 30*time.Second, func() bool {
		return mdxPreviewStatus(s) == expect
	})
	// The status can read expect for a prefix of the query and change later: it must hold for 2 s.
	s.Never(fmt.Sprintf("Find status for %q leaves %q", query, expect), 2*time.Second, func() bool {
		return mdxPreviewStatus(s) != expect
	})
}

// TestMDXPreviewRendersExpressionAndComponent opens a real .mdx file and checks that the preview
// frame is the opaque-origin sandbox, that an exported expression and a local component render (their
// text exists only after MDX compiled and ran them), that the source of the expression is not shown,
// that no error card shows, and that the file is unchanged on disk.
func TestMDXPreviewRendersExpressionAndComponent(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := mdxPreviewOpen(s, "deck.mdx", mdxPreviewDeck)
		s.WaitFor(mdxPreviewFrame, "present", 60*time.Second)

		// The frame is the opaque-origin sandbox: scripts yes, same-origin never.
		flags := strings.Fields(s.Attr(mdxPreviewFrame, "sandbox"))
		s.Require(slices.Contains(flags, "allow-scripts") && !slices.Contains(flags, "allow-same-origin"),
			"MDX frame sandbox is opaque: %q", flags)

		s.OpenFind()
		mdxPreviewFind(s, "Computed-42", "Match 1 of 1")
		mdxPreviewFind(s, "Component-ok", "Match 1 of 1")
		mdxPreviewFind(s, "MDX journey heading", "Match 1 of 1")
		// The source of the expression is not shown as text.
		mdxPreviewFind(s, "6 * 7", "No matches")

		s.Require(s.Count(mdxPreviewErrorCard) == 0, "no MDX error card for a valid file: card showing")
		s.Unchanged(path, []byte(mdxPreviewDeck))
	})
}

// TestMDXFindStepsThroughMatches checks that Find counts the matches in the preview, steps to the
// next one and reports "No matches" for absent text.
func TestMDXFindStepsThroughMatches(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		mdxPreviewOpen(s, "deck.mdx", mdxPreviewDeck)
		s.WaitFor(mdxPreviewFrame, "present", 60*time.Second)

		s.OpenFind()
		mdxPreviewFind(s, "needle", "Match 1 of 2")
		s.ClickUntil("Next match steps to 2 of 2", mdxPreviewNext, 8*time.Second, func() bool {
			return mdxPreviewStatus(s) == "Match 2 of 2"
		})
		mdxPreviewFind(s, "no-such-text-zzz", "No matches")
	})
}

// TestMDXSyntaxErrorShowsTheErrorCard opens a file that does not compile and checks that the error
// card appears, names the document, and that the file is unchanged on disk.
func TestMDXSyntaxErrorShowsTheErrorCard(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := mdxPreviewOpen(s, "broken.mdx", mdxPreviewBroken)
		s.Eventually("MDX error card appears", 60*time.Second, func() bool {
			return mdxPreviewCard(s) != ""
		})
		text := mdxPreviewCard(s)
		s.Require(strings.Contains(text, "broken.mdx"), "error card names broken.mdx: %q", text)
		s.T.Logf("error card: %s", text)
		s.Unchanged(path, []byte(mdxPreviewBroken))
	})
}
