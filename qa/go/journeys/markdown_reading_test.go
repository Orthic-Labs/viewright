package journeys

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"
	"testing"
	"time"

	vr "github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	markdownReadingDoc      = `[data-vr-pane-state="active"] .vr-pm-markdown-doc`
	markdownReadingDialog   = `[role="dialog"]`
	markdownReadingSource   = "# Reading title\n\nfirst paragraph of the reading journey\n\nsecond paragraph\n"
	markdownReadingStoreKey = "vr.settings.v1"
	markdownReadingLineBase = 33.6 // 28 px x 1.2
)

// markdownReadingSettings is the persisted settings document. A nil field is not stored.
type markdownReadingSettings struct {
	FontSize   *float64 `json:"markdownFontSizePx"`
	LineHeight *float64 `json:"markdownLineHeight"`
	Width      *float64 `json:"markdownReadingWidthPx"`
}

// markdownReadingStored reads the persisted settings document from the app's boot cache.
func markdownReadingStored(s *vr.Session) markdownReadingSettings {
	s.T.Helper()
	var reply struct {
		Value string `json:"value"`
	}
	if err := json.Unmarshal(s.Do("storage", map[string]any{"key": markdownReadingStoreKey}), &reply); err != nil {
		s.T.Fatalf("storage reply: %v", err)
	}
	var st markdownReadingSettings
	if reply.Value != "" {
		if err := json.Unmarshal([]byte(reply.Value), &st); err != nil {
			s.T.Fatalf("settings document: %v", err)
		}
	}
	return st
}

type markdownReadingLayout struct {
	Size       string
	LineHeight float64
	Width      float64
}

// markdownReadingGeometry is the open tab's computed font size and line height, and its box width.
func markdownReadingGeometry(s *vr.Session) markdownReadingLayout {
	s.T.Helper()
	m := s.One(vr.Locator{Selector: markdownReadingDoc, Styles: []string{"font-size", "line-height"}})
	lh, err := strconv.ParseFloat(strings.TrimSuffix(m.Style["line-height"], "px"), 64)
	if err != nil {
		s.T.Fatalf("read line-height %q: %v", m.Style["line-height"], err)
	}
	return markdownReadingLayout{Size: m.Style["font-size"], LineHeight: lh, Width: m.Box.Width}
}

func markdownReadingWaitOpen(s *vr.Session) {
	s.T.Helper()
	s.OpenFile(s.Write("docs/read.md", []byte(markdownReadingSource)))
	s.WaitActiveTab("/docs/read.md", 90*time.Second)
	s.WaitFor(markdownReadingDoc, "present", 60*time.Second)
}

// markdownReadingOpenTypography opens Settings on the Typography section.
func markdownReadingOpenTypography(s *vr.Session) {
	s.T.Helper()
	s.Click(`button[aria-label="Settings"]`)
	s.WaitFor(markdownReadingDialog, "present", 20*time.Second)
	var typography vr.Locator
	s.Eventually("the Typography button", 20*time.Second, func() bool {
		for i, m := range s.All(markdownReadingDialog + " button") {
			if vr.Squash(m.Text) == "Typography" && !m.State.Disabled {
				typography = vr.Locator{Selector: markdownReadingDialog + " button", Nth: i}
				return true
			}
		}
		return false
	})
	s.Click(typography)
	s.WaitFor(markdownReadingDialog+` input[aria-label="Markdown font size"]`, "present", 20*time.Second)
}

func markdownReadingCloseSettings(s *vr.Session) {
	s.T.Helper()
	s.Click(`button[aria-label="Close settings"]`)
	s.WaitFor(markdownReadingDialog, "absent", 20*time.Second)
}

// markdownReadingSetSlider moves a Settings slider to its end with a key, as a person does: a click
// takes the focus, End or Home takes the slider to its maximum or minimum, and the value is read back.
func markdownReadingSetSlider(s *vr.Session, label, key string, want float64) {
	s.T.Helper()
	slider := markdownReadingDialog + ` input[aria-label="` + label + `"]`
	s.Click(slider)
	s.Key(key)
	s.Eventually(fmt.Sprintf("%s holds %v", label, want), 15*time.Second, func() bool {
		m, ok := s.Look(slider)
		v, err := strconv.ParseFloat(m.Value(), 64)
		return ok && err == nil && math.Abs(v-want) < 0.001
	})
}

// markdownReadingRevealButton scrolls the Settings dialog until the button is visible, with the wheel.
func markdownReadingRevealButton(s *vr.Session, selector string) {
	s.T.Helper()
	for range 5 {
		if s.Shown(selector) {
			return
		}
		dialog := s.One(markdownReadingDialog).Box
		s.Wheel(dialog.X+dialog.Width/2, dialog.Y+dialog.Height/2, 0, 200)
		s.Within(2*time.Second, func() bool { return s.Shown(selector) })
	}
	s.Eventually(selector+" is visible", 5*time.Second, func() bool { return s.Shown(selector) })
}

// TestMarkdownReadingSettingsApplyLivePersistAndNeverTouchTheFile is the Rust test of the same name.
//
// Not covered here, still in Rust:
//   - the --md-measure, --md-size and --md-leading variables on the document root: a fresh install
//     sets none, the sliders set 28px, 480px and 1.2, and Follow Typography and the reset clear them.
//     The door reads no custom property; the computed font size, line height and box width are checked.
//   - the left padding of the page: not an allowed style. The narrowing is checked as the box width.
//   - the restart reads the native settings document. The door cannot clear the boot cache
//     (localStorage.clear), so the restart check here reads what the boot cache holds.
func TestMarkdownReadingSettingsApplyLivePersistAndNeverTouchTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		mdPath := s.Write("docs/read.md", []byte(markdownReadingSource))
		before := s.Read(mdPath)

		markdownReadingWaitOpen(s)
		baseline := markdownReadingGeometry(s)

		// Size to the maximum (28px), spacing and width to the minimum (1.2, 480px).
		markdownReadingOpenTypography(s)
		markdownReadingSetSlider(s, "Markdown font size", "end", 28)
		markdownReadingSetSlider(s, "Markdown line spacing", "home", 1.2)
		markdownReadingSetSlider(s, "Markdown reading width", "home", 480)
		s.Eventually("the reading settings are committed", 30*time.Second, func() bool {
			st := markdownReadingStored(s)
			return st.FontSize != nil && *st.FontSize == 28 &&
				st.LineHeight != nil && math.Abs(*st.LineHeight-1.2) < 0.001 &&
				st.Width != nil && *st.Width == 480
		})
		markdownReadingCloseSettings(s)

		// The open tab's layout follows, live.
		s.Eventually("the computed size of the open tab is 28px", 30*time.Second, func() bool {
			return markdownReadingGeometry(s).Size == "28px"
		})
		live := markdownReadingGeometry(s)
		if math.Abs(live.LineHeight-markdownReadingLineBase) > 0.6 {
			s.T.Fatalf("computed line height is size x spacing: baseline %+v, live %+v", baseline, live)
		}
		// The 480px measure narrows the column.
		if live.Width >= baseline.Width {
			s.T.Fatalf("reading width narrowed the column: baseline %+v, live %+v", baseline, live)
		}
		if baseline.Size == live.Size {
			s.T.Fatalf("font size changed the computed size: baseline %+v, live %+v", baseline, live)
		}

		// Persistence across a real restart.
		s.Restart()
		s.OpenFile(mdPath)
		s.WaitActiveTab("/docs/read.md", 90*time.Second)
		s.WaitFor(markdownReadingDoc, "present", 60*time.Second)
		s.Eventually("the reading layout is restored after restart", 60*time.Second, func() bool {
			g := markdownReadingGeometry(s)
			return g.Size == "28px" && math.Abs(g.LineHeight-markdownReadingLineBase) <= 0.6 && vr.Near(g.Width, live.Width, 2)
		})

		// Follow Typography clears each override.
		markdownReadingOpenTypography(s)
		for _, f := range []struct {
			label string
			key   func(markdownReadingSettings) *float64
		}{
			{"Markdown font size", func(st markdownReadingSettings) *float64 { return st.FontSize }},
			{"Markdown line spacing", func(st markdownReadingSettings) *float64 { return st.LineHeight }},
			{"Markdown reading width", func(st markdownReadingSettings) *float64 { return st.Width }},
		} {
			button := markdownReadingDialog + ` button[aria-label="` + f.label + `: follow Typography"]`
			markdownReadingRevealButton(s, button)
			s.ClickUntil(f.label+": follow Typography clears the override", button, 8*time.Second, func() bool {
				return f.key(markdownReadingStored(s)) == nil
			})
		}
		markdownReadingCloseSettings(s)
		s.Eventually("the reset restores the baseline size", 10*time.Second, func() bool {
			return markdownReadingGeometry(s).Size == baseline.Size
		})

		// The Markdown file on disk is what the journey wrote: reading settings are styling only.
		s.Unchanged(mdPath, before)
		s.Eventually("the tab stays clean", 10*time.Second, func() bool {
			return !s.Exists(vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`)
		})
	})
}
