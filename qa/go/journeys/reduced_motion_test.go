package journeys

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	reducedMotionDoc      = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	reducedMotionSettings = `[role="dialog"]`
	reducedMotionChrome   = `.vr-chrome`
	reducedMotionSource   = "# Motion title\n\nparagraph for the reduced motion journey\n"
)

// reducedMotionMillis is the chrome's transition durations in milliseconds, as the page reads them.
// ok is false while the chrome is not in the page.
func reducedMotionMillis(s *vr.Session) ([]float64, bool) {
	s.T.Helper()
	m, ok := s.Look(vr.Locator{Selector: reducedMotionChrome, Styles: []string{"transition-duration"}})
	if !ok {
		return nil, false
	}
	var out []float64
	for _, part := range strings.Split(m.Style["transition-duration"], ",") {
		v := strings.TrimSpace(part)
		var n float64
		var err error
		if strings.HasSuffix(v, "ms") {
			n, err = strconv.ParseFloat(strings.TrimSuffix(v, "ms"), 64)
		} else {
			n, err = strconv.ParseFloat(strings.TrimSuffix(v, "s"), 64)
			n *= 1000
		}
		if err != nil {
			n = math.NaN()
		}
		out = append(out, n)
	}
	return out, true
}

// reducedMotionReduced says the chrome's every transition is under 1 ms.
func reducedMotionReduced(s *vr.Session) bool {
	ms, ok := reducedMotionMillis(s)
	if !ok {
		return false
	}
	for _, n := range ms {
		if !(n < 1) {
			return false
		}
	}
	return true
}

// reducedMotionFull says some transition of the chrome is at least 100 ms, its own timing.
func reducedMotionFull(s *vr.Session) bool {
	ms, ok := reducedMotionMillis(s)
	if !ok {
		return false
	}
	for _, n := range ms {
		if n >= 100 {
			return true
		}
	}
	return false
}

// reducedMotionStored is the motion the persisted settings document holds, "" when it holds none.
func reducedMotionStored(s *vr.Session) string {
	raw, err := s.Try("storage", map[string]any{"key": "vr.settings.v1"})
	if err != nil {
		return ""
	}
	var stored struct {
		Value string `json:"value"`
	}
	if json.Unmarshal(raw, &stored) != nil {
		return ""
	}
	var doc struct {
		Motion string `json:"motion"`
	}
	if json.Unmarshal([]byte(stored.Value), &doc) != nil {
		return ""
	}
	return doc.Motion
}

// reducedMotionClickButton clicks the first enabled button inside scope whose text is text.
func reducedMotionClickButton(s *vr.Session, scope, text string) {
	s.T.Helper()
	sel := scope + " button"
	index := -1
	s.Eventually(fmt.Sprintf("a button reads %q in %s", text, scope), 20*time.Second, func() bool {
		for i, m := range s.All(sel) {
			if vr.Squash(m.Text) == text && !m.State.Disabled {
				index = i
				return true
			}
		}
		return false
	})
	s.Click(vr.Locator{Selector: sel, Nth: index})
}

// reducedMotionOpenEditor opens Settings on the Editor section, where the Motion control lives.
func reducedMotionOpenEditor(s *vr.Session) {
	s.T.Helper()
	s.Click(`button[aria-label="Settings"]`)
	s.WaitFor(reducedMotionSettings, "present", 20*time.Second)
	reducedMotionClickButton(s, reducedMotionSettings, "Editor")
}

// reducedMotionChoose picks one Motion option and waits for it to be stored and applied to the root.
func reducedMotionChoose(s *vr.Session, option, value string) {
	s.T.Helper()
	reducedMotionClickButton(s, reducedMotionSettings, option)
	s.Eventually(fmt.Sprintf("motion %s committed", value), 30*time.Second, func() bool {
		return reducedMotionStored(s) == value
	})
	s.Eventually(fmt.Sprintf("data-motion %s on the root", value), 10*time.Second, func() bool {
		return s.Attr("html", "data-motion") == value
	})
}

// reducedMotionCloseSettings closes Settings.
func reducedMotionCloseSettings(s *vr.Session) {
	s.T.Helper()
	s.Click(`button[aria-label="Close settings"]`)
	s.WaitFor(reducedMotionSettings, "absent", 20*time.Second)
}

// TestReducedMotionSettingAppliesAndPersists is the Motion setting: "reduced" brings the app chrome's
// transition under 1 ms, "full" restores its own timing, the choice survives a restart, and the
// Markdown file on disk does not change.
//
// The "full" state proves the override of an OS reduced-motion preference only when the OS is set to
// reduce, as the Rust header says; the door does not set or read that OS setting.
func TestReducedMotionSettingAppliesAndPersists(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		file := s.Write("docs/motion.md", []byte(reducedMotionSource))
		s.OpenFile(file)
		s.WaitActiveTab("/docs/motion.md", 90*time.Second)
		s.Eventually("markdown live surface mounted", 60*time.Second, func() bool {
			return s.Exists(reducedMotionDoc)
		})

		// The owner's copy may hold a Motion choice. The baseline has no stored choice, so the choice goes
		// back to System first, as a person does in Settings.
		if reducedMotionStored(s) != "" {
			reducedMotionOpenEditor(s)
			reducedMotionClickButton(s, reducedMotionSettings, "system")
			s.Eventually("motion system committed", 30*time.Second, func() bool {
				stored := reducedMotionStored(s)
				return stored == "" || stored == "system"
			})
			reducedMotionCloseSettings(s)
		}

		s.Eventually("baseline chrome transition matches system motion preference", 20*time.Second, func() bool {
			return reducedMotionFull(s) || reducedMotionReduced(s)
		})

		reducedMotionOpenEditor(s)
		reducedMotionChoose(s, "reduced", "reduce")
		reducedMotionCloseSettings(s)
		s.Eventually("reduced: chrome transition under 1ms", 10*time.Second, func() bool {
			return reducedMotionReduced(s)
		})

		reducedMotionOpenEditor(s)
		reducedMotionChoose(s, "full", "full")
		reducedMotionCloseSettings(s)
		s.Eventually("full: chrome transition at its own timing", 10*time.Second, func() bool {
			return reducedMotionFull(s)
		})

		reducedMotionOpenEditor(s)
		reducedMotionChoose(s, "reduced", "reduce")
		reducedMotionCloseSettings(s)

		s.Restart()
		s.OpenFile(file)
		s.WaitActiveTab("/docs/motion.md", 90*time.Second)
		s.Eventually("markdown live surface mounted after the restart", 60*time.Second, func() bool {
			return s.Exists(reducedMotionDoc)
		})
		s.Eventually("reduce choice survives the restart", 30*time.Second, func() bool {
			return reducedMotionStored(s) == "reduce" && s.Attr("html", "data-motion") == "reduce"
		})
		s.Eventually("after restart: chrome transition under 1ms", 10*time.Second, func() bool {
			return reducedMotionReduced(s)
		})

		s.Unchanged(file, []byte(reducedMotionSource))
	})
}
