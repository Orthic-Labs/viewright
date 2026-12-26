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
	markdownReadingPara     = `[data-vr-pane-state="active"] .vr-pm-markdown-doc p`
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

// markdownReadingSavedAsSet says whether the stored document holds the journey's three overrides.
func markdownReadingSavedAsSet(s *vr.Session) bool {
	st := markdownReadingStored(s)
	return st.FontSize != nil && *st.FontSize == 28 &&
		st.LineHeight != nil && math.Abs(*st.LineHeight-1.2) < 0.001 &&
		st.Width != nil && *st.Width == 480
}

// markdownReadingRootVar is the custom property name set inline on the document root, "" when none is.
// The page sets the Markdown reading variables as inline styles on the root element.
func markdownReadingRootVar(s *vr.Session, name string) string {
	s.T.Helper()
	for _, decl := range strings.Split(s.Attr("html", "style"), ";") {
		key, value, ok := strings.Cut(decl, ":")
		if ok && strings.TrimSpace(key) == name {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

type markdownReadingLayout struct {
	Size       string
	LineHeight float64
	Width      float64
}

// markdownReadingGeometry is the open tab's computed font size and line height, and the box width of
// its first paragraph: the document box itself keeps the width of the page.
func markdownReadingGeometry(s *vr.Session) markdownReadingLayout {
	s.T.Helper()
	m := s.One(vr.Locator{Selector: markdownReadingDoc, Styles: []string{"font-size", "line-height"}})
	lh, err := strconv.ParseFloat(strings.TrimSuffix(m.Style["line-height"], "px"), 64)
	if err != nil {
		s.T.Fatalf("read line-height %q: %v", m.Style["line-height"], err)
	}
	para := s.One(markdownReadingPara)
	return markdownReadingLayout{Size: m.Style["font-size"], LineHeight: lh, Width: para.Box.Width}
}

func markdownReadingWaitOpen(s *vr.Session, path string) {
	s.T.Helper()
	s.OpenFile(path)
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

// markdownReadingSetSlider moves a Settings slider to its end: clicking the track's left/right end
// works on macOS WebKit (which ignores End/Home on <input type="range">) as well as Windows WebView2.
func markdownReadingSetSlider(s *vr.Session, label, key string, want float64) {
	s.T.Helper()
	slider := markdownReadingDialog + ` input[aria-label="` + label + `"]`
	s.Click(slider)
	box := s.One(slider).Box
	edgeX := box.X + 2
	if key == "end" {
		edgeX = box.X + box.Width - 2
	}
	s.ClickAt(edgeX, box.Y+box.Height/2, 1)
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

// markdownReadingSetOverrides sets the journey's three overrides through the Settings sliders, and waits
// until the native store holds them.
func markdownReadingSetOverrides(s *vr.Session) {
	s.T.Helper()
	markdownReadingOpenTypography(s)
	markdownReadingSetSlider(s, "Markdown font size", "end", 28)
	markdownReadingSetSlider(s, "Markdown line spacing", "home", 1.2)
	markdownReadingSetSlider(s, "Markdown reading width", "home", 480)
	s.Eventually("the reading settings are committed", 30*time.Second, func() bool {
		return markdownReadingSavedAsSet(s)
	})
	markdownReadingCloseSettings(s)
}

// markdownReadingFollowTypography presses each "follow Typography" button once. Each override and its root
// variable must be set before its button is pressed, and the press must clear both; no button is skipped.
func markdownReadingFollowTypography(s *vr.Session) {
	s.T.Helper()
	markdownReadingOpenTypography(s)
	for _, f := range []struct {
		label, variable string
		key             func(markdownReadingSettings) *float64
	}{
		{"Markdown font size", "--md-size", func(st markdownReadingSettings) *float64 { return st.FontSize }},
		{"Markdown line spacing", "--md-leading", func(st markdownReadingSettings) *float64 { return st.LineHeight }},
		{"Markdown reading width", "--md-measure", func(st markdownReadingSettings) *float64 { return st.Width }},
	} {
		cleared := func() bool {
			return markdownReadingRootVar(s, f.variable) == "" && f.key(markdownReadingStored(s)) == nil
		}
		if markdownReadingRootVar(s, f.variable) == "" || f.key(markdownReadingStored(s)) == nil {
			s.T.Fatalf("no override before its Follow Typography press: %s (%s)", f.label, f.variable)
		}
		button := markdownReadingDialog + ` button[aria-label="` + f.label + `: follow Typography"]`
		markdownReadingRevealButton(s, button)
		s.ClickUntil(f.label+": follow Typography clears "+f.variable, button, 8*time.Second, cleared)
	}
	markdownReadingCloseSettings(s)
}

// TestMarkdownReadingSettingsApplyLivePersistAndNeverTouchTheFile is the Rust test of the same name.
//
// The journey first removes the saved settings and the page's storage and restarts, so it starts as a
// fresh install does: no --md-* override. It then sets the three overrides, Follow Typography presses
// each button, which needs its override, and the layout baseline is measured after. The Rust's padding
// check is the paragraph's width here: the page is full width, so the text narrows by exactly what the
// padding grows.
func TestMarkdownReadingSettingsApplyLivePersistAndNeverTouchTheFile(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		mdPath := s.Write("docs/read.md", []byte(markdownReadingSource))
		before := s.Read(mdPath)

		var forgot struct {
			Forgotten bool `json:"forgotten"`
		}
		if err := json.Unmarshal(s.Command("viewright.forget_settings"), &forgot); err != nil || !forgot.Forgotten {
			s.T.Fatalf("viewright.forget_settings: the saved settings were not removed (%v)", err)
		}
		s.Do("storage_clear", nil)
		s.Restart()

		markdownReadingWaitOpen(s, mdPath)
		s.Never("a fresh install has a Markdown reading override", 3*time.Second, func() bool {
			return markdownReadingRootVar(s, "--md-measure") != "" ||
				markdownReadingRootVar(s, "--md-size") != "" ||
				markdownReadingRootVar(s, "--md-leading") != ""
		})
		markdownReadingSetOverrides(s)
		markdownReadingFollowTypography(s)
		// The app's own reset wrote no override: the stored document holds none of the three.
		if st := markdownReadingStored(s); st.FontSize != nil || st.LineHeight != nil || st.Width != nil {
			s.T.Fatal("the stored reading settings still hold an override after Follow Typography")
		}
		baseline := markdownReadingGeometry(s)

		// Size to the maximum (28px), spacing and width to the minimum (1.2, 480px).
		markdownReadingSetOverrides(s)

		// The variables and the open tab's layout follow, live.
		s.Eventually("the variables and the computed size of the open tab are set", 30*time.Second, func() bool {
			return markdownReadingRootVar(s, "--md-size") == "28px" &&
				markdownReadingRootVar(s, "--md-measure") == "480px" &&
				markdownReadingRootVar(s, "--md-leading") == "1.2" &&
				markdownReadingGeometry(s).Size == "28px"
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

		// Persistence across a restart. The page storage is cleared first, so the new process can only
		// read the native settings document.
		s.Do("storage_clear", nil)
		s.Restart()
		s.OpenFile(mdPath)
		s.WaitActiveTab("/docs/read.md", 90*time.Second)
		s.WaitFor(markdownReadingDoc, "present", 60*time.Second)
		s.Eventually("the reading variables are restored after restart", 60*time.Second, func() bool {
			return markdownReadingRootVar(s, "--md-size") == "28px" &&
				markdownReadingRootVar(s, "--md-measure") == "480px" &&
				markdownReadingRootVar(s, "--md-leading") == "1.2"
		})
		s.Eventually("the reading settings are re-read from the native store", 30*time.Second, func() bool {
			return markdownReadingSavedAsSet(s)
		})
		s.Eventually("the reading layout is restored after restart", 60*time.Second, func() bool {
			g := markdownReadingGeometry(s)
			return g.Size == "28px" && math.Abs(g.LineHeight-markdownReadingLineBase) <= 0.6 && vr.Near(g.Width, live.Width, 2)
		})

		// Follow Typography clears each override and its variable.
		markdownReadingFollowTypography(s)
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
