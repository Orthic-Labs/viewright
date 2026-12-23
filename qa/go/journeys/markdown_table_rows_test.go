package journeys

import (
	"fmt"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	markdownTableRowsDoc    = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	markdownTableRowsCells  = `[data-vr-pane-state="active"] .vr-pm-markdown-doc td, [data-vr-pane-state="active"] .vr-pm-markdown-doc th`
	markdownTableRowsSource = "# Table journey\n\n| Name | Qty |\n| --- | --- |\n| apple | 1 |\n| pear | 2 |\n\nClosing paragraph.\n"
	markdownTableRowsMenu   = `[role="menu"][aria-label="Row"]`
	markdownTableRowsButton = `button[aria-label="Row"][aria-haspopup="menu"]`
)

// markdownTableRowsCell is the cell whose text is text, as the Nth match of the live table's cells.
func markdownTableRowsCell(s *vr.Session, text string) vr.Locator {
	s.T.Helper()
	var at vr.Locator
	s.Eventually(fmt.Sprintf("the %q cell is in the table", text), 20*time.Second, func() bool {
		for i, m := range s.All(markdownTableRowsCells) {
			if vr.Squash(m.Text) == text {
				at = vr.Locator{Selector: markdownTableRowsCells, Nth: i}
				return true
			}
		}
		return false
	})
	return at
}

// markdownTableRowsCaretIn places the caret in the cell text with a real click, three clicks at most.
func markdownTableRowsCaretIn(s *vr.Session, text string) {
	s.T.Helper()
	s.ClickUntil("caret in the "+text+" cell", markdownTableRowsCell(s, text), 8*time.Second, func() bool {
		return s.CaretIn(vr.Locator{Text: text}).Inside
	})
}

// markdownTableRowsCommand opens the table toolbar's Row menu and runs item with a real click.
func markdownTableRowsCommand(s *vr.Session, item string) {
	s.T.Helper()
	s.Click(markdownTableRowsButton)
	s.WaitFor(markdownTableRowsMenu, "present", 10*time.Second)
	var at vr.Locator
	s.Eventually("the Row menu runs "+item, 20*time.Second, func() bool {
		for i, m := range s.All(markdownTableRowsMenu + " button") {
			if vr.Squash(m.Text) == item && !m.State.Disabled {
				at = vr.Locator{Selector: markdownTableRowsMenu + " button", Nth: i}
				return true
			}
		}
		return false
	})
	s.Click(at)
}

// markdownTableRowsCount waits until the live table has rows rows, header included.
func markdownTableRowsCount(s *vr.Session, rows int, limit time.Duration, what string) {
	s.T.Helper()
	s.Eventually(what, limit, func() bool {
		return s.Count(markdownTableRowsDoc+" tr") == rows
	})
}

// markdownTableRowsSplit splits a Markdown table line into its trimmed cells.
func markdownTableRowsSplit(line string) []string {
	parts := strings.Split(strings.Trim(strings.TrimSpace(line), "|"), "|")
	for i := range parts {
		parts[i] = strings.TrimSpace(parts[i])
	}
	return parts
}

func markdownTableRowsEmpty(cells []string) bool {
	if len(cells) == 0 {
		return false
	}
	for _, c := range cells {
		if c != "" {
			return false
		}
	}
	return true
}

func markdownTableRowsEqual(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// TestMarkdownTableRowCommandsReachTheSavedFile is the Rust test of the same name.
// The Rust journey scrolls the cell into view by script; the table is short and fits the window, so
// no scroll is needed. The caret is read with a Text locator, because the door takes no index for
// CaretIn. Not covered here, still in Rust: none.
func TestMarkdownTableRowCommandsReachTheSavedFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := s.Write("docs/table.md", []byte(markdownTableRowsSource))

		s.OpenFile(path)
		s.WaitActiveTab("/docs/table.md", 90*time.Second)
		markdownTableRowsCount(s, 3, 60*time.Second, "the table shows header, apple and pear")

		s.StartEditing()

		// Insert below pear: 4 rows.
		markdownTableRowsCaretIn(s, "pear")
		markdownTableRowsCommand(s, "Insert below")
		markdownTableRowsCount(s, 4, 10*time.Second, "Insert below adds a row to the page")

		// Insert above apple: 5 rows.
		markdownTableRowsCaretIn(s, "apple")
		markdownTableRowsCommand(s, "Insert above")
		markdownTableRowsCount(s, 5, 10*time.Second, "Insert above adds a row to the page")

		// Delete the pear row: 4 rows.
		markdownTableRowsCaretIn(s, "pear")
		markdownTableRowsCommand(s, "Delete row")
		markdownTableRowsCount(s, 4, 10*time.Second, "Delete row removes the pear row from the page")

		// Save with the app's own shortcut and wait for the file to change.
		s.Key(vr.Mod() + "+s")
		saved := string(s.WaitFile("table.md changes after save", path, 60*time.Second, func(b []byte) bool {
			return string(b) != markdownTableRowsSource
		}))
		s.Eventually("the tab is clean after save", 20*time.Second, func() bool {
			return !s.Exists(vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`)
		})

		// Check the rows in the file: header, empty, apple, empty.
		s.T.Logf("saved table.md:\n%s", saved)
		var body [][]string
		var table int
		for _, line := range strings.Split(saved, "\n") {
			if strings.HasPrefix(strings.TrimLeft(line, " \t"), "|") {
				table++
				body = append(body, markdownTableRowsSplit(line))
			}
		}
		s.Require(table == 5, "saved table has 5 rows (header, delimiter, 3 body): %d\n%s", table, saved)
		s.Require(markdownTableRowsEqual(body[0], []string{"Name", "Qty"}), "saved header row is Name, Qty\n%s", saved)
		for _, c := range body[1] {
			s.Require(strings.Contains(c, "---"), "saved delimiter row is kept\n%s", saved)
		}
		s.Require(markdownTableRowsEmpty(body[2]), "saved row 1 is the empty row inserted above apple\n%s", saved)
		s.Require(markdownTableRowsEqual(body[3], []string{"apple", "1"}), "saved row 2 is apple, 1\n%s", saved)
		s.Require(markdownTableRowsEmpty(body[4]), "saved row 3 is the empty row inserted below pear\n%s", saved)
		s.Require(!strings.Contains(saved, "pear"), "deleted pear row is gone from the file\n%s", saved)
		s.Require(strings.Contains(saved, "# Table journey") && strings.Contains(saved, "Closing paragraph."),
			"heading and closing paragraph kept\n%s", saved)
	})
}
