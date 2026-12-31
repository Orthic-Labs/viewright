package journeys

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	typingText = "Typing in a long document should feel like typing in a short one. "
	// The tester sends the sentence in one burst, so its longest frame can hold every letter. 30 ms a
	// letter keeps up with a fast typist; JSON on one line took about 250 ms before 0.4.10.
	typingMaxLetterMs = 30.0
)

type typingRow struct {
	Name    string  `json:"name"`
	TypeMs  int64   `json:"typeMs"`
	UndoMs  int64   `json:"undoMs"`
	Slow    int     `json:"slowFrames"`
	Longest float64 `json:"longestFrameMs"`
}

// TestBenchmarkTyping types a sentence into a long file of each text kind, then takes it back with
// Undo, and records the frames over 50 ms that came with it.
func TestBenchmarkTyping(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		var rows []typingRow
		for _, f := range benchFormats() {
			var field string
			switch f.Name {
			case "md":
				field = `[data-vr-pane-state="active"] .ProseMirror`
			case "txt", "json":
				field = `[data-vr-pane-state="active"] .cm-content`
			default:
				continue
			}
			path := f.Make(s, "docs/typing."+f.Name)
			s.OpenFile(path)
			s.WaitActiveTab("/docs/typing."+f.Name, 60*time.Second)
			s.StartEditing()
			if f.Name == "json" {
				// JSON opens as a tree; the file itself is behind Text.
				s.ClickText(`[data-vr-pane-state="active"] button`, "Text")
			}
			s.WaitFor(field, "present", 20*time.Second)
			// The middle of the whole field is far below the window; its first line is in it.
			line := vr.Locator{Selector: field + " > :is(p, .cm-line)"}
			s.ClickUntil(f.Name+": the caret is in the text", line, 5*time.Second, func() bool { return s.CaretIn(field).Inside })
			before := len(readSlowFrames(s))
			shown := func() bool { return strings.Contains(s.TextOf(field), strings.TrimSpace(typingText)) }

			from := time.Now()
			s.Type(typingText)
			s.Eventually(f.Name+": the typed sentence is shown", 20*time.Second, shown)
			row := typingRow{Name: f.Name, TypeMs: time.Since(from).Milliseconds()}
			from = time.Now()
			s.Eventually(f.Name+": Undo takes the sentence back", 20*time.Second, func() bool {
				if !shown() {
					return true
				}
				s.Key(vr.Mod() + "+z")
				return false
			})
			row.UndoMs = time.Since(from).Milliseconds()
			for _, frame := range readSlowFrames(s)[before:] {
				// Frames without a script are the looks this test takes at the page.
				if len(frame.Scripts) == 0 {
					continue
				}
				row.Slow++
				row.Longest = max(row.Longest, frame.Duration)
			}
			rows = append(rows, row)
		}
		slowFrames(s, "frames.json")
		raw, err := json.MarshalIndent(rows, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(s.Evidence, "typing.json"), raw, 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("\n%s", raw)
		s.Require(len(rows) == 3, "typed in %d kinds of file, want 3", len(rows))
		for _, r := range rows {
			letter := r.Longest / float64(len(typingText))
			s.Require(letter <= typingMaxLetterMs, "%s: %.0f ms a letter, ceiling %.0f ms", r.Name, letter, typingMaxLetterMs)
		}
	})
}
