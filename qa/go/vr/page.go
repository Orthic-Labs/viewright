package vr

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"
)

// Locator names elements of the page. Give one of Selector, Role or Text. Frame searches inside the
// frame that selector names; box positions are then the frame's own.
type Locator struct {
	Selector string
	Role     string
	Name     string // with Role
	Text     string
	Frame    string
	Styles   []string
	Nth      int // which match, from 0
}

// Match is one element as the door describes it.
type Match struct {
	Tag     string            `json:"tag"`
	Text    string            `json:"text"`
	Attrs   map[string]string `json:"attrs"`
	Visible bool              `json:"visible"`
	Box     Box               `json:"box"`
	State   State             `json:"state"`
	Style   map[string]string `json:"style"`
	Image   *Image            `json:"image"`
	Scroll  *Scroll           `json:"scroll"`
}

// Box is a place in window points.
type Box struct{ X, Y, Width, Height float64 }

// State is a control's state. A nil field does not apply to the element.
type State struct {
	Checked  *bool   `json:"checked"`
	Disabled bool    `json:"disabled"`
	Value    *string `json:"value"`
	Open     *bool   `json:"open"`
	Focused  bool    `json:"focused"` // always false inside a frame: ask CaretIn there
}

// Image is what a picture element holds.
type Image struct {
	Complete      bool `json:"complete"`
	NaturalWidth  int  `json:"naturalWidth"`
	NaturalHeight int  `json:"naturalHeight"`
}

// Scroll is the nearest scrolling box around an element.
type Scroll struct {
	Top          float64 `json:"top"`
	Left         float64 `json:"left"`
	Height       float64 `json:"height"`
	ClientHeight float64 `json:"clientHeight"`
}

// Caret is where the text cursor is, counted in characters from the start of the element.
type Caret struct {
	Count     int   `json:"count"`
	Inside    bool  `json:"inside"`
	Offset    *int  `json:"offset"`
	Collapsed *bool `json:"collapsed"`
	Focused   bool  `json:"focused"`
}

func (b Box) center() (float64, float64) { return b.X + b.Width/2, b.Y + b.Height/2 }

// IsChecked says whether the control reads checked.
func (m Match) IsChecked() bool { return m.State.Checked != nil && *m.State.Checked }

// Value is the text a field holds.
func (m Match) Value() string {
	if m.State.Value == nil {
		return ""
	}
	return *m.State.Value
}

// locate reads a journey's target: a selector string or a Locator.
func (s *Session) locate(target any) Locator {
	s.T.Helper()
	switch t := target.(type) {
	case string:
		return Locator{Selector: t}
	case Locator:
		return t
	}
	s.T.Fatalf("a target is a selector or a vr.Locator, not %T", target)
	return Locator{}
}

func (l Locator) params() map[string]any {
	p := map[string]any{}
	switch {
	case l.Selector != "":
		p["selector"] = l.Selector
	case l.Role != "":
		role := map[string]any{"role": l.Role}
		if l.Name != "" {
			role["name"] = l.Name
		}
		p["role"] = role
	default:
		p["text"] = l.Text
	}
	if l.Frame != "" {
		p["frame"] = l.Frame
	}
	return p
}

// Find lists the elements target names, or the door's refusal, such as a frame that is not there yet.
func (s *Session) Find(target any) ([]Match, error) {
	s.T.Helper()
	l := s.locate(target)
	p := l.params()
	p["all"] = true
	if l.Styles != nil {
		p["styles"] = l.Styles
	}
	reply, err := s.Try("dom", p)
	if err != nil {
		return nil, err
	}
	var r struct {
		Matches []Match `json:"matches"`
	}
	s.decode("dom", reply, &r)
	return r.Matches, nil
}

// All lists the elements target names. None is an empty list; a refused order fails the journey.
func (s *Session) All(target any) []Match {
	s.T.Helper()
	all, err := s.Find(target)
	if err != nil {
		s.T.Fatalf("read %v: %v", target, err)
	}
	return all
}

// Look is the element target names, if it is there now. A frame that is missing or cannot be read is
// "not there". Any other refusal says nothing about the element: it is asked again, then fails.
func (s *Session) Look(target any) (Match, bool) {
	s.T.Helper()
	l := s.locate(target)
	var all []Match
	var err error
	s.Within(10*time.Second, func() bool {
		all, err = s.Find(l)
		if err != nil && (strings.Contains(err.Error(), "frame_not_found") || strings.Contains(err.Error(), "frame_unreadable")) {
			all, err = nil, nil
		}
		return err == nil
	})
	if err != nil {
		s.T.Fatalf("read %v: %v", target, err)
	}
	if l.Nth >= len(all) {
		return Match{}, false
	}
	return all[l.Nth], true
}

// One waits up to 20 s for the element target names.
func (s *Session) One(target any) Match {
	s.T.Helper()
	var found Match
	s.Eventually(fmt.Sprintf("%v is there", target), 20*time.Second, func() bool {
		m, ok := s.Look(target)
		found = m
		return ok
	})
	return found
}

// Exists says whether target is in the page now.
func (s *Session) Exists(target any) bool {
	s.T.Helper()
	_, ok := s.Look(target)
	return ok
}

// Shown says whether target is in the page and visible now.
func (s *Session) Shown(target any) bool {
	s.T.Helper()
	m, ok := s.Look(target)
	return ok && m.Visible
}

// TextOf is the element's text with every run of white space as one space, "" when it is not there.
func (s *Session) TextOf(target any) string {
	s.T.Helper()
	m, _ := s.Look(target)
	return Squash(m.Text)
}

// Attr is the element's attribute, "" when the element or the attribute is not there.
func (s *Session) Attr(target any, name string) string {
	s.T.Helper()
	m, _ := s.Look(target)
	return m.Attrs[name]
}

// Squash trims text and turns every run of white space into one space.
func Squash(text string) string { return strings.Join(strings.Fields(text), " ") }

// WaitFor waits for a state of target: present, absent, visible, hidden, enabled, checked or open.
func (s *Session) WaitFor(target any, state string, limit time.Duration) {
	s.T.Helper()
	p := s.locate(target).params()
	p["state"] = state
	end := time.Now().Add(limit)
	for {
		// right-ctl ends an order after a minute, so a longer wait is several orders.
		p["timeoutMs"] = max(1, min(time.Until(end), 50*time.Second).Milliseconds())
		var r struct {
			Matched bool            `json:"matched"`
			Error   json.RawMessage `json:"error"`
		}
		s.decode("wait", s.Do("wait", p), &r)
		if r.Matched {
			return
		}
		if time.Now().After(end) {
			s.T.Fatalf("%v is not %s within %s: %s", target, state, limit, r.Error)
		}
	}
}

// WaitText waits until the element's text, white space squashed, is exactly text.
func (s *Session) WaitText(target any, text string, limit time.Duration) {
	s.T.Helper()
	last := ""
	if !s.Within(limit, func() bool { last = s.TextOf(target); return last == text }) {
		s.T.Fatalf("%v reads %q, not %q within %s", target, last, text, limit)
	}
}

// WaitAttr waits until the element's attribute is exactly value.
func (s *Session) WaitAttr(target any, name, value string, limit time.Duration) {
	s.T.Helper()
	last := ""
	if !s.Within(limit, func() bool { last = s.Attr(target, name); return last == value }) {
		s.T.Fatalf("%v has %s=%q, not %q within %s", target, name, last, value, limit)
	}
}

// point is where to click target, in window points. A position inside a frame starts at the frame.
// A target outside the window is brought in with the mouse wheel first.
func (s *Session) point(target any) (float64, float64) {
	s.T.Helper()
	l := s.locate(target)
	var x, y float64
	s.Eventually(fmt.Sprintf("%v can be clicked", target), 20*time.Second, func() bool {
		m, ok := s.Look(l)
		if !ok || !m.Visible || m.State.Disabled || m.Box.Width <= 0 || m.Box.Height <= 0 {
			return false
		}
		x, y = m.Box.center()
		if l.Frame != "" {
			outer, ok := s.Look(l.Frame)
			if !ok {
				return false
			}
			x, y = x+outer.Box.X, y+outer.Box.Y
		}
		top, bottom := 0.0, s.Height
		if strings.Contains(l.Selector, "treeitem") || strings.Contains(l.Selector, "data-vr-tree-path") {
			if nav, ok := s.Look(`aside nav[aria-label="Files"]`); ok && nav.Box.Height > 0 {
				top = max(top, nav.Box.Y+4)
				bottom = min(bottom, nav.Box.Y+nav.Box.Height-4)
			}
		} else if strings.HasPrefix(l.Selector, `[role="dialog"]`) {
			if dlg, ok := s.Look(`[role="dialog"]`); ok && dlg.Box.Height > 0 {
				top = max(top, dlg.Box.Y+8)
				bottom = min(bottom, dlg.Box.Y+dlg.Box.Height-8)
			}
		}
		if y >= top && y < bottom && x >= 0 && x < s.Width {
			return true
		}
		if x >= 0 && x < s.Width {
			mid := (top + bottom) / 2
			s.Wheel(x, mid, 0, y-mid)
		}
		return false
	})
	return x, y
}

// DoubleClickStart double-clicks near the left edge of target's first line so full-width HTML blocks
// (paragraphs, list items) are clicked on their text rather than trailing empty space.
func (s *Session) DoubleClickStart(target any) {
	s.T.Helper()
	l := s.locate(target)
	m := s.One(l)
	x := m.Box.X + min(12, m.Box.Width/2)
	y := m.Box.Y + min(12, m.Box.Height/2)
	if l.Frame != "" {
		outer := s.One(l.Frame)
		x += outer.Box.X
		y += outer.Box.Y
	}
	s.ClickAt(x, y, 2)
}

// ClickText clicks the enabled element among those selector names whose text is exactly text.
func (s *Session) ClickText(selector, text string) {
	s.T.Helper()
	target := Locator{Selector: selector}
	s.Eventually(fmt.Sprintf("%s reads %q and is enabled", selector, text), 20*time.Second, func() bool {
		all, _ := s.Find(selector)
		for i, m := range all {
			if Squash(m.Text) == text && !m.State.Disabled {
				target.Nth = i
				return true
			}
		}
		return false
	})
	s.Click(target)
}

// Point returns the clickable window-point coordinates of target, scrolling it into view first.
func (s *Session) Point(target any) (float64, float64) {
	s.T.Helper()
	return s.point(target)
}

// Click clicks the middle of target once.
func (s *Session) Click(target any) {
	s.T.Helper()
	x, y := s.point(target)
	s.ClickAt(x, y, 1)
}

// ClickTimes clicks the middle of target count times as one gesture: 2 is a double-click.
func (s *Session) ClickTimes(target any, count int) {
	s.T.Helper()
	x, y := s.point(target)
	s.ClickAt(x, y, count)
}

// ClickAt clicks a place in window points.
func (s *Session) ClickAt(x, y float64, count int) {
	s.T.Helper()
	s.Do("click", map[string]any{"x": x, "y": y, "button": "left", "count": count})
}

// ClickUntil clicks target until done holds, at most three times, waiting each between clicks.
func (s *Session) ClickUntil(what string, target any, each time.Duration, done func() bool) {
	s.T.Helper()
	for range 3 {
		s.Click(target)
		if s.Within(each, done) {
			return
		}
	}
	s.T.Fatalf("three clicks changed nothing: %s", what)
}

// Key presses one key or chord, such as "enter" or Mod()+"+s".
func (s *Session) Key(chord string) {
	s.T.Helper()
	s.Do("key", map[string]any{"key": chord})
}

// ClipboardKey presses a chord that writes the computer's clipboard, such as Mod()+"+c". A plain Key refuses
// one on a Mac. Only for a journey that called takeClipboard first.
func (s *Session) ClipboardKey(chord string) {
	s.T.Helper()
	s.Do("key", map[string]any{"key": chord, "clipboard": true})
}

// Type types text where the focus is.
func (s *Session) Type(text string) {
	s.T.Helper()
	s.Do("type", map[string]any{"text": text})
}

// SetField replaces what a field holds by typing, as a person does, and waits until it holds text.
func (s *Session) SetField(target any, text string) {
	s.T.Helper()
	s.Click(target)
	// The door reports no focus inside a frame: there, the text the field holds at the end is the proof.
	if s.locate(target).Frame == "" {
		s.Eventually(fmt.Sprintf("%v has the focus", target), 15*time.Second, func() bool {
			m, ok := s.Look(target)
			return ok && m.State.Focused
		})
	}
	if s.One(target).Value() != "" {
		s.ClickTimes(target, 3)
		s.Key("backspace")
		s.Eventually(fmt.Sprintf("%v is empty", target), 15*time.Second, func() bool {
			m, ok := s.Look(target)
			return ok && m.Value() == ""
		})
	}
	if text != "" {
		s.Type(text)
	}
	last := ""
	if !s.Within(15*time.Second, func() bool {
		m, _ := s.Look(target)
		last = m.Value()
		return last == text
	}) {
		s.T.Fatalf("%v holds %q after typing %q", target, last, text)
	}
}

// MoveTo moves the pointer without pressing.
func (s *Session) MoveTo(x, y float64) {
	s.T.Helper()
	s.Do("move", map[string]any{"x": x, "y": y})
}

// Drag presses at one place, moves in steps and releases at another.
func (s *Session) Drag(x1, y1, x2, y2 float64, steps int) {
	s.T.Helper()
	s.Do("drag", map[string]any{"x1": x1, "y1": y1, "x2": x2, "y2": y2, "steps": steps})
}

// Wheel turns the wheel over a place; dy above 0 scrolls down.
func (s *Session) Wheel(x, y, dx, dy float64) {
	s.T.Helper()
	s.Do("wheel", map[string]any{"x": x, "y": y, "dx": dx, "dy": dy})
}

// CaretIn is where the text cursor is relative to target.
func (s *Session) CaretIn(target any) Caret {
	s.T.Helper()
	var c Caret
	s.decode("caret", s.Do("caret", s.locate(target).params()), &c)
	return c
}

// OpenFile hands a document to the app and waits up to 90 s until its tab is the active one.
func (s *Session) OpenFile(path string) {
	s.T.Helper()
	s.Command("open", path)
	s.WaitActiveTab("/"+lastElement(path), 90*time.Second)
}

func lastElement(path string) string {
	path = strings.ReplaceAll(path, `\`, "/")
	return path[strings.LastIndex(path, "/")+1:]
}

// WaitActiveTab waits until the active tab's path ends with suffix, written with "/".
func (s *Session) WaitActiveTab(suffix string, limit time.Duration) {
	s.T.Helper()
	last := ""
	if !s.Within(limit, func() bool {
		last = s.Attr(ActiveTab, "data-vr-tab-path")
		return hasSuffixPath(strings.ReplaceAll(last, `\`, "/"), suffix)
	}) {
		s.T.Fatalf("the active tab is %q, not one ending %q within %s", last, suffix, limit)
	}
}

// StartEditing presses Edit, unless the document is already being edited.
func (s *Session) StartEditing() {
	s.T.Helper()
	done := func() bool { return s.Exists(`[data-vr-edit-toggle="done"]`) }
	if done() {
		return
	}
	s.ClickUntil("Edit starts editing", `[data-vr-edit-toggle="edit"]`, 8*time.Second, done)
}

// OpenFind opens the find bar with the shortcut, three times at most.
func (s *Session) OpenFind() {
	s.T.Helper()
	for range 3 {
		s.Key(Mod() + "+f")
		if s.Within(6*time.Second, func() bool { return s.Exists(FindInput) }) {
			return
		}
	}
	s.T.Fatal("the find bar never opened after three shortcuts")
}

// Near says whether two lengths differ by at most by.
func Near(a, b, by float64) bool { return math.Abs(a-b) <= by }

// Count is how many elements target names. All lists 200 at most.
func (s *Session) Count(target any) int {
	s.T.Helper()
	var r struct {
		Count int `json:"count"`
	}
	s.decode("dom", s.Do("dom", s.locate(target).params()), &r)
	return r.Count
}
