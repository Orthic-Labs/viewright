package journeys

// Journeys of the image viewer's keyboard focus, brightness edit, Save, reopen and dirty close
// (issues #356, #228, #172 and the image part of #246).
//
// Not driven, as in Rust: Save As (a native save dialog the door cannot answer) and the Paint handoff
// (it starts another application).
//
// Tab order is read from the door: the viewer's controls in document order, enabled and rendered,
// labelled as the Rust journey labels them. A brightness slider's name comes from the k-th
// `label.rk-iv-slider` of the viewer, matched to the k-th range input by its box.

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	imageSaveFocusImage        = `[data-vr-pane-state="active"] img.rk-iv-img`
	imageSaveFocusHost         = `[data-vr-image-host]`
	imageSaveFocusScope        = `:is([data-vr-image-host], .vr-image-capsule)`
	imageSaveFocusTabStops     = `:is([data-vr-image-host], .vr-image-capsule) button, :is([data-vr-image-host], .vr-image-capsule) select, :is([data-vr-image-host], .vr-image-capsule) input, :is([data-vr-image-host], .vr-image-capsule) textarea, :is([data-vr-image-host], .vr-image-capsule) [tabindex]`
	imageSaveFocusSliderNames  = `[data-vr-image-host] label.rk-iv-slider .rk-iv-slider-label`
	imageSaveFocusSliders      = `[data-vr-image-host] label.rk-iv-slider input[type="range"]`
	imageSaveFocusSliderValues = `[data-vr-image-host] label.rk-iv-slider .rk-iv-slider-value`
	imageSaveFocusUndo         = `:is([data-vr-image-host], .vr-image-capsule) button[aria-label="Undo last edit"]`
	imageSaveFocusRedo         = `:is([data-vr-image-host], .vr-image-capsule) button[aria-label="Redo edit"]`
	imageSaveFocusDirty        = vr.ActiveTab + ` [data-vr-tab-dirty-indicator]`
	imageSaveFocusPrompt       = `[role="alertdialog"][aria-label="Save changes?"]`
	imageSaveFocusW            = 16
	imageSaveFocusH            = 8
)

// imageSaveFocusCapsule is every control of the capsule and the stage that is enabled before an edit.
var imageSaveFocusCapsule = []string{
	"Fit to window", "Actual size", "Crop", "Adjust", "Add text", "Export size",
	"Reset edits and view", "Zoom out", "Zoom percent", "Zoom in", "Rotate left", "Rotate right",
	"Flip horizontal", "Flip vertical", "image stage",
}

var imageSaveFocusSig = []byte("\x89PNG\r\n\x1a\n")

// imageSaveFocusPNG is a 16 x 8 RGB gradient: red grows with x, green with y, blue is fixed.
func imageSaveFocusPNG() []byte {
	img := image.NewRGBA(image.Rect(0, 0, imageSaveFocusW, imageSaveFocusH))
	for y := 0; y < imageSaveFocusH; y++ {
		for x := 0; x < imageSaveFocusW; x++ {
			img.Set(x, y, color.RGBA{uint8(x * 16), uint8(y * 32), 160, 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

// imageSaveFocusStart writes docs/pic.png with data, opens it and waits until it is decoded.
// The stage is not clicked: keyboard focus must come from Tab alone.
func imageSaveFocusStart(s *vr.Session, data []byte) string {
	path := s.Write("docs/pic.png", data)
	s.OpenFile(path)
	s.WaitActiveTab("/docs/pic.png", 90*time.Second)
	s.Eventually("pic.png decoded in the active pane", 60*time.Second, func() bool { return imageSaveFocusDecoded(s) })
	return path
}

func imageSaveFocusDecoded(s *vr.Session) bool {
	m, ok := s.Look(imageSaveFocusImage)
	return ok && m.Image != nil && m.Image.Complete && m.Image.NaturalWidth > 0
}

type imageSaveFocusStop struct {
	Label string
	Raw   int // index among every match of imageSaveFocusTabStops
}

type imageSaveFocusTabState struct {
	Stops  []imageSaveFocusStop
	Active int // index in Stops, -1 when focus is outside the viewer
}

func imageSaveFocusLabel(m vr.Match, names, ranges []vr.Match) string {
	if strings.Contains(m.Attrs["class"], "rk-iv-stage") {
		return "image stage"
	}
	if v := m.Attrs["aria-label"]; v != "" {
		return v
	}
	if v := m.Attrs["title"]; v != "" {
		return v
	}
	if m.Tag == "input" && m.Attrs["type"] == "range" {
		for k, r := range ranges {
			if r.Box == m.Box && k < len(names) {
				return vr.Squash(names[k].Text)
			}
		}
	}
	return m.Tag
}

func imageSaveFocusRead(s *vr.Session) imageSaveFocusTabState {
	s.T.Helper()
	names := s.All(imageSaveFocusSliderNames)
	ranges := s.All(imageSaveFocusSliders)
	st := imageSaveFocusTabState{Active: -1}
	// A control that is not rendered has no place at all; a rendered one of zero size has one, and Tab can reach it.
	for raw, m := range s.All(vr.Locator{Selector: imageSaveFocusTabStops, Styles: []string{"display", "visibility"}}) {
		if m.State.Disabled {
			continue
		}
		if tab, ok := m.Attrs["tabindex"]; ok {
			if n, err := strconv.Atoi(tab); err == nil && n < 0 {
				continue
			}
		}
		if runtime.GOOS == "darwin" && m.Tag == "input" && m.Attrs["type"] == "color" {
			// macOS WKWebView skips native NSColorWell <input type="color"> in Tab order.
			continue
		}
		if !m.Visible && (m.Style["display"] == "none" || m.Style["visibility"] == "hidden" || m.Box == (vr.Box{})) {
			continue
		}
		if m.State.Focused {
			st.Active = len(st.Stops)
		}
		st.Stops = append(st.Stops, imageSaveFocusStop{Label: imageSaveFocusLabel(m, names, ranges), Raw: raw})
	}
	return st
}

// imageSaveFocusPress sends one Tab or Shift+Tab and waits for the focus to move. A wait that times
// out is not an error here: the caller reads where focus is.
func imageSaveFocusPress(s *vr.Session, key string, before int) {
	s.Key(key)
	s.Within(2*time.Second, func() bool { return imageSaveFocusRead(s).Active != before })
}

// imageSaveFocusTo presses Tab or Shift+Tab until the stop at target holds focus, returning its live stop.
func imageSaveFocusTo(s *vr.Session, label string, target, maxSteps int) imageSaveFocusStop {
	s.T.Helper()
	key := "tab"
	for i := 0; i < maxSteps; i++ {
		st := imageSaveFocusRead(s)
		if st.Active == target && target < len(st.Stops) {
			return st.Stops[target]
		}
		// The Autosave switch lies between the open panel and the capsule. On it, outside the viewer,
		// the walk keeps its direction.
		if st.Active > target {
			key = "shift+tab"
		} else if st.Active >= 0 {
			key = "tab"
		}
		imageSaveFocusPress(s, key, st.Active)
	}
	s.T.Fatalf("%s: Tab never moved keyboard focus to this control", label)
	return imageSaveFocusStop{}
}

// imageSaveFocusBlur clicks a blank place of the window outside the image viewer, and requires that focus
// is then outside the viewer, so that the Tab walk starts with no focus in it.
func imageSaveFocusBlur(s *vr.Session) {
	s.T.Helper()
	host := s.One(imageSaveFocusHost).Box
	inHost := func(x, y float64) bool {
		return x >= host.X && x < host.X+host.Width && y >= host.Y && y < host.Y+host.Height
	}
	// Not the top corners: they are the title bar, where a press starts a move of the native window and
	// can bring the hidden app to the front.
	for _, p := range [][2]float64{{4, s.Height - 4}, {s.Width - 4, s.Height - 4}} {
		if inHost(p[0], p[1]) {
			continue
		}
		s.ClickAt(p[0], p[1], 1)
		s.Eventually("focus is outside the image viewer after a click outside it", 5*time.Second, func() bool {
			return imageSaveFocusRead(s).Active == -1
		})
		return
	}
	s.T.Fatal("no blank place of the window outside the image viewer to click")
}

// imageSaveFocusReach presses Tab from the top of the page until focus enters the image viewer. It first
// clicks outside the viewer, so the walk starts with no focus in it.
func imageSaveFocusReach(s *vr.Session) {
	s.T.Helper()
	s.StartEditing()
	imageSaveFocusBlur(s)
	for i := 0; i < 120; i++ {
		active := imageSaveFocusRead(s).Active
		if active >= 0 {
			return
		}
		imageSaveFocusPress(s, "tab", active)
	}
	s.T.Fatal("reach the image viewer by Tab: focus never entered the image viewer in 120 Tab presses")
}

// imageSaveFocusRing checks that the focused stop holds keyboard focus and shows the shared
// light ring: a 1px box-shadow in the accent at 35% (light: 36, 111, 96) or 50% (dark: 146, 217, 200).
// The browser reports a mixed colour as parts of one: 36/255 is 0.1411, 146/255 is 0.5725.
// On macOS, hidden rightkit-control windows never activate the app (!NSWindow.isKeyWindow), so
// WKWebView suppresses :focus-visible even though real Tab focus lands on the element; when
// :focus-visible is suppressed on darwin, verify focus alone and let Windows WebView2 (plus
// key-window macOS runs) verify the rendered :focus-visible copper box-shadow.
func imageSaveFocusRing(s *vr.Session, what string, stop imageSaveFocusStop) {
	s.T.Helper()
	var lastShadow string
	var lastFocused, lastVisible bool
	ok := s.Within(3*time.Second, func() bool {
		m, found := s.Look(vr.Locator{Selector: imageSaveFocusTabStops, Nth: stop.Raw, Styles: []string{"box-shadow"}})
		shadow := m.Style["box-shadow"]
		fv := s.Exists(imageSaveFocusScope + " :focus-visible")
		lastShadow, lastFocused, lastVisible = shadow, m.State.Focused, fv
		if !found || !m.State.Focused {
			return false
		}
		if runtime.GOOS == "darwin" && !fv {
			return true
		}
		light := strings.Contains(shadow, "0.1411") && strings.Contains(shadow, "/ 0.35)")
		dark := strings.Contains(shadow, "0.5725") && strings.Contains(shadow, "/ 0.5)")
		return fv && (light || dark) && strings.Contains(shadow, " 1px")
	})
	s.Require(ok, "%s: focus ring on %s: no shared focus ring (focused=%v focusVisible=%v shadow=%q)", what, stop.Label, lastFocused, lastVisible, lastShadow)
}

// imageSaveFocusWalk walks every tab stop of the viewer in order by keyboard, checks the focus ring
// on each, and returns the labels walked.
func imageSaveFocusWalk(s *vr.Session, what string) []string {
	s.T.Helper()
	st := imageSaveFocusRead(s)
	if len(st.Stops) == 0 {
		s.T.Fatalf("%s: the image viewer has no tab stops", what)
	}
	labels := make([]string, len(st.Stops))
	for i, stop := range st.Stops {
		labels[i] = stop.Label
		live := imageSaveFocusTo(s, stop.Label, i, len(st.Stops)+8)
		imageSaveFocusRing(s, what, live)
	}
	return labels
}

func imageSaveFocusRequire(s *vr.Session, what string, labels []string, wanted ...string) {
	s.T.Helper()
	for _, w := range wanted {
		if !slices.Contains(labels, w) {
			s.T.Fatalf("%s: no control labelled %q among %q", what, w, labels)
		}
	}
}

func imageSaveFocusPressed(s *vr.Session, label string) bool {
	found, pressed := false, ""
	for _, m := range s.All(imageSaveFocusScope + " button") {
		if m.Attrs["aria-label"] == label {
			found, pressed = true, m.Attrs["aria-pressed"]
		}
	}
	return found && pressed == "true"
}

// imageSaveFocusOpenTool opens a capsule tool with Enter on its button, and waits until it reads pressed.
func imageSaveFocusOpenTool(s *vr.Session, label string) {
	s.T.Helper()
	st := imageSaveFocusRead(s)
	target := -1
	for i, stop := range st.Stops {
		if stop.Label == label {
			target = i // the capsule comes after any open panel, so the last match is its button
		}
	}
	if target < 0 {
		s.T.Fatalf("%s: no capsule control %q", label, label)
	}
	imageSaveFocusTo(s, label, target, len(st.Stops)+8)
	s.Key("enter")
	s.Eventually(label+" tool opens", 10*time.Second, func() bool { return imageSaveFocusPressed(s, label) })
}

func imageSaveFocusBrightnessIndex(s *vr.Session) int {
	for k, n := range s.All(imageSaveFocusSliderNames) {
		if strings.TrimSpace(n.Text) == "Brightness" {
			return k
		}
	}
	return -1
}

// imageSaveFocusDrag drags the brightness slider from its middle to 90% of its track, then waits
// until the slider reads above its default of 100.
func imageSaveFocusDrag(s *vr.Session) {
	s.T.Helper()
	var track vr.Box
	s.Eventually("brightness slider is on screen", 20*time.Second, func() bool {
		k := imageSaveFocusBrightnessIndex(s)
		sliders := s.All(imageSaveFocusSliders)
		if k < 0 || k >= len(sliders) {
			return false
		}
		track = sliders[k].Box
		return track.Width > 0 && track.Height > 0
	})
	y := track.Y + track.Height/2
	s.Drag(track.X+track.Width*0.5, y, track.X+track.Width*0.9, y, 12)
	s.Eventually("the drag raises brightness above 100", 10*time.Second, func() bool {
		k := imageSaveFocusBrightnessIndex(s)
		values := s.All(imageSaveFocusSliderValues)
		if k < 0 || k >= len(values) {
			return false
		}
		n, err := strconv.ParseFloat(strings.TrimSpace(values[k].Text), 64)
		return err == nil && !math.IsInf(n, 0) && !math.IsNaN(n) && n > 100
	})
}

// imageSaveFocusBrightnessEdit opens Adjust, drags brightness, and waits for the edit to mark the
// image dirty and enable Undo.
func imageSaveFocusBrightnessEdit(s *vr.Session) {
	s.T.Helper()
	imageSaveFocusOpenTool(s, "Adjust")
	imageSaveFocusDrag(s)
	s.Eventually("the brightness drag marks the image dirty", 30*time.Second, func() bool { return s.Exists(imageSaveFocusDirty) })
	s.Eventually("the brightness drag enables Undo", 10*time.Second, func() bool {
		m, ok := s.Look(imageSaveFocusUndo)
		return ok && !m.State.Disabled
	})
}

func imageSaveFocusUndoRedoDisabled(s *vr.Session) bool {
	u, okU := s.Look(imageSaveFocusUndo)
	r, okR := s.Look(imageSaveFocusRedo)
	return okU && okR && u.State.Disabled && r.State.Disabled
}

// imageSaveFocusSave saves in place with the platform shortcut, waits until the file on disk holds
// a new PNG and the dirty mark clears, and returns the bytes written.
func imageSaveFocusSave(s *vr.Session, path string, original []byte) []byte {
	s.T.Helper()
	s.Key(vr.Mod() + "+s")
	saved := s.WaitFile("Save writes the edited png in place", path, 60*time.Second, func(b []byte) bool {
		return !bytes.Equal(b, original) && bytes.HasPrefix(b, imageSaveFocusSig)
	})
	s.Eventually("Save clears the dirty mark", 30*time.Second, func() bool { return !s.Exists(imageSaveFocusDirty) })
	return saved
}

// imageSaveFocusCheck says why data is not the original brightened only, or "" when it is: same
// size, opaque, no channel darker than the original (one level of rounding allowed), at least one
// channel visibly brighter, and the red gradient still rising left to right.
func imageSaveFocusCheck(data []byte) string {
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return "not a png: " + err.Error()
	}
	b := img.Bounds()
	w, h := b.Dx(), b.Dy()
	if w != imageSaveFocusW || h != imageSaveFocusH {
		return fmt.Sprintf("painted %d x %d, expected %d x %d", w, h, imageSaveFocusW, imageSaveFocusH)
	}
	brighter := false
	prevR := 0
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			c := color.NRGBAModel.Convert(img.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA)
			if c.A != 255 {
				return fmt.Sprintf("alpha %d at %d,%d", c.A, x, y)
			}
			orig := [3]int{x * 16, y * 32, 160}
			v := [3]int{int(c.R), int(c.G), int(c.B)}
			for ch := 0; ch < 3; ch++ {
				if v[ch] < orig[ch]-1 {
					return fmt.Sprintf("channel %d darkened at %d,%d: %d < %d", ch, x, y, v[ch], orig[ch])
				}
				if v[ch] >= orig[ch]+8 {
					brighter = true
				}
			}
			if x > 0 && v[0]+1 < prevR {
				return fmt.Sprintf("red gradient reversed at %d,%d", x, y)
			}
			prevR = v[0]
		}
	}
	if !brighter {
		return "no channel is brighter than the original"
	}
	return ""
}

func imageSaveFocusHasTab(s *vr.Session, suffix string) bool {
	for _, m := range s.All(`[data-vr-tab-path]`) {
		if strings.HasSuffix(strings.ReplaceAll(m.Attrs["data-vr-tab-path"], `\`, "/"), suffix) {
			return true
		}
	}
	return false
}

// imageSaveFocusPromptButton clicks the enabled button of the Save changes? prompt with the text.
func imageSaveFocusPromptButton(s *vr.Session, text string) {
	s.T.Helper()
	for i, b := range s.All(imageSaveFocusPrompt + " button") {
		if strings.TrimSpace(b.Text) == text && !b.State.Disabled {
			s.Click(vr.Locator{Selector: imageSaveFocusPrompt + " button", Nth: i})
			return
		}
	}
	s.T.Fatalf("no enabled button %q in the Save changes? prompt", text)
}

// TestImageControlsShowAFocusRingByKeyboard: Tab from the top of the page reaches the image viewer,
// then every enabled control in its capsule and stage is walked in Tab order, and each one holds
// keyboard focus with the copper ring. Undo and Redo are disabled before an edit.
func TestImageControlsShowAFocusRingByKeyboard(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		imageSaveFocusStart(s, imageSaveFocusPNG())
		imageSaveFocusReach(s)
		labels := imageSaveFocusWalk(s, "image viewer controls")
		imageSaveFocusRequire(s, "image viewer controls", labels, imageSaveFocusCapsule...)
		s.Require(imageSaveFocusUndoRedoDisabled(s), "Undo and Redo are disabled before any edit")
		imageSaveFocusOpenTool(s, "Adjust")
		panel := imageSaveFocusWalk(s, "adjust panel")
		imageSaveFocusRequire(s, "adjust panel", panel, "Brightness", "Contrast")
	})
}

// TestImageToolPanelsShowAFocusRingByKeyboard: Crop, Add text and Export size are opened with Enter
// on their capsule buttons, and every enabled control of each panel is walked the same way.
func TestImageToolPanelsShowAFocusRingByKeyboard(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		imageSaveFocusStart(s, imageSaveFocusPNG())
		imageSaveFocusReach(s)
		imageSaveFocusOpenTool(s, "Crop")
		crop := imageSaveFocusWalk(s, "crop panel")
		imageSaveFocusRequire(s, "crop panel", crop, "Apply crop", "Cancel crop", "Clear crop")
		imageSaveFocusOpenTool(s, "Add text")
		imageSaveFocusWalk(s, "text panel")
		imageSaveFocusOpenTool(s, "Export size")
		imageSaveFocusWalk(s, "export size panel")
	})
}

// TestImageBrightnessSaveAndReopen: dragging the brightness slider marks the image dirty; Save
// writes the file in place and only the brightness changed; reopening shows the saved file and
// leaves its bytes alone.
//
// Ported in another form: the saved PNG's pixels are decoded from the bytes on disk by Go's
// image/png; Rust decoded them in the page's canvas.
func TestImageBrightnessSaveAndReopen(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		original := imageSaveFocusPNG()
		path := imageSaveFocusStart(s, original)
		imageSaveFocusReach(s)
		imageSaveFocusBrightnessEdit(s)
		// The brightness drag gave the slider pointer focus; move focus by keyboard before walking.
		imageSaveFocusPress(s, "tab", imageSaveFocusRead(s).Active)
		labels := imageSaveFocusWalk(s, "edited image viewer controls")
		imageSaveFocusRequire(s, "edited image viewer controls", labels, "Undo last edit")

		saved := imageSaveFocusSave(s, path, original)
		s.Require(bytes.HasPrefix(saved, imageSaveFocusSig), "saved file is a png: signature mismatch")
		if msg := imageSaveFocusCheck(saved); msg != "" {
			s.T.Fatalf("the saved png is the original brightened only: %s", msg)
		}

		// Reopen the same file on the same QA home.
		s.Restart()
		s.OpenFile(path)
		s.WaitActiveTab("/docs/pic.png", 90*time.Second)
		s.Eventually("reopened image decoded", 60*time.Second, func() bool { return imageSaveFocusDecoded(s) })
		m := s.One(imageSaveFocusImage)
		natW, natH := 0, 0
		if m.Image != nil {
			natW, natH = m.Image.NaturalWidth, m.Image.NaturalHeight
		}
		s.Require(natW == imageSaveFocusW && natH == imageSaveFocusH,
			"reopened image is the saved 16x8 file: [%d, %d]", natW, natH)
		s.Require(!s.Exists(imageSaveFocusDirty), "reopened image is clean")
		s.Unchanged(path, saved)
	})
}

// TestImageDirtyCloseAsksBeforeDiscarding: an edited image asks "Save changes?" on close. Cancel
// keeps the tab and its edit; "Don't save" closes it and the file stays byte-identical.
func TestImageDirtyCloseAsksBeforeDiscarding(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		original := imageSaveFocusPNG()
		path := imageSaveFocusStart(s, original)
		imageSaveFocusReach(s)
		imageSaveFocusBrightnessEdit(s)

		s.Key(vr.Mod() + "+w")
		s.Eventually("close asks Save changes?", 20*time.Second, func() bool { return s.Exists(imageSaveFocusPrompt) })
		imageSaveFocusPromptButton(s, "Cancel")
		s.Eventually("Cancel dismisses the prompt", 20*time.Second, func() bool { return !s.Exists(imageSaveFocusPrompt) })
		s.WaitActiveTab("/docs/pic.png", 10*time.Second)
		s.Eventually("Cancel keeps the edit (still dirty)", 10*time.Second, func() bool { return s.Exists(imageSaveFocusDirty) })

		s.Key(vr.Mod() + "+w")
		s.Eventually("close asks Save changes? again", 20*time.Second, func() bool { return s.Exists(imageSaveFocusPrompt) })
		imageSaveFocusPromptButton(s, "Don't save")
		s.Eventually("Don't save closes the image tab", 30*time.Second, func() bool {
			return !imageSaveFocusHasTab(s, "/docs/pic.png")
		})
		s.Unchanged(path, original)
	})
}
