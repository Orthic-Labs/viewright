package window

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"runtime"
	"strings"
	"testing"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

// app connects the generated journeys to RightKit's own session (rightctl, through vr). It is the only
// handwritten part of this package. What the approved runner cannot do as a person would is a HOLD.
type app struct{ s *vr.Session }

func openDoor(t *testing.T, _ journey) door {
	t.Helper()
	d := &app{}
	// Run leaves the session open until the test's cleanup, which resets & closes it.
	vr.Run(t, vr.Options{}, func(s *vr.Session) { d.s = s })
	return d
}

func (a *app) artifact() (string, error) {
	f, err := os.Open(os.Getenv("VIEWRIGHT_QA_BIN"))
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (a *app) arrange(f fact) error {
	return unsupported("runner: the start fact " + f.name + " = " + f.value + " cannot be arranged")
}

// launch has nothing to do: every journey starts in a running app with an empty workspace.
func (a *app) launch() error { return nil }

func (a *app) relaunch() error { a.s.Restart(); return nil }

func (a *app) quit() error {
	return unsupported("runner: it ends the app only when the session closes, not as a person quits")
}

// openFiles hands each file over as the system does when a person double-clicks it.
func (a *app) openFiles(paths []string) error {
	for _, p := range paths {
		a.s.OpenFile(p)
	}
	return nil
}

func (a *app) openFolder(string) error {
	return unsupported("runner: the system's folder dialog cannot be used")
}

func (a *app) dropFiles(*spot, []string) error {
	return unsupported("runner: files cannot be dropped from another program")
}

func at(on spot) vr.Locator { return vr.Locator{Selector: on.selector, Frame: on.frame, Nth: on.index} }

func (a *app) click(on spot) error { a.s.Click(at(on)); return nil }

func (a *app) doubleClick(on spot) error { a.s.ClickTimes(at(on), 2); return nil }

func (a *app) rightClick(on spot) error {
	x, y := a.s.Point(at(on))
	_, err := a.s.Try("click", map[string]any{"x": x, "y": y, "button": "right", "count": 1})
	return err
}

func (a *app) choose(spot, string) error {
	return unsupported("runner: a choice in a system list cannot be picked by its label")
}

func (a *app) drag(from, to spot) error {
	x1, y1 := a.s.Point(at(from))
	x2, y2 := a.s.Point(at(to))
	a.s.Drag(x1, y1, x2, y2, 12)
	return nil
}

// chord reads the keys as the flows write them: "Ctrl+W (Cmd+W on macOS)", "Ctrl/Cmd+S", "Escape".
func chord(keys string) string {
	plain, mac, both := strings.Cut(keys, " (")
	if both && runtime.GOOS == "darwin" {
		plain, _, _ = strings.Cut(strings.TrimSuffix(mac, ")"), " on ")
	}
	plain = strings.ReplaceAll(strings.ToLower(strings.TrimSpace(plain)), " ", "")
	return strings.NewReplacer("ctrl/cmd", vr.Mod(), "cmd/ctrl", vr.Mod(), "mod", vr.Mod()).Replace(plain)
}

func (a *app) press(on *spot, keys string) error {
	if on != nil {
		a.s.Click(at(*on))
	}
	key := chord(keys)
	if key == vr.Mod()+"+c" || key == vr.Mod()+"+x" || key == vr.Mod()+"+v" {
		return unsupported("runner: " + keys + " uses the computer's own clipboard")
	}
	_, err := a.s.Try("key", map[string]any{"key": key})
	return err
}

func (a *app) typeText(on *spot, text string) error {
	if on != nil {
		a.s.Click(at(*on))
	}
	_, err := a.s.Try("type", map[string]any{"text": text})
	return err
}

func (a *app) replaceText(on *spot, text string) error {
	if on == nil {
		return unsupported("the step names no field")
	}
	a.s.SetField(at(*on), text)
	return nil
}

func (a *app) selectText(*spot, string) error {
	return unsupported("runner: a passage cannot be selected by its words")
}

func (a *app) scroll(on *spot, how string) error {
	dy := map[string]float64{"down": 600, "up": -600, "to the end": 100000, "to the start": -100000}[strings.ToLower(how)]
	if dy == 0 {
		return unsupported("runner: cannot scroll \"" + how + "\"")
	}
	x, y := a.s.Width/2, a.s.Height/2
	if on != nil {
		x, y = a.s.Point(at(*on))
	}
	a.s.Wheel(x, y, 0, dy)
	return nil
}

func (a *app) resize(size string) error {
	var w, h int
	if n, _ := fmt.Sscanf(strings.ReplaceAll(size, " ", ""), "%dx%d", &w, &h); n != 2 {
		return unsupported("runner: cannot size the window to \"" + size + "\"")
	}
	a.s.SetViewport(w, h)
	return nil
}

func (a *app) run([]string) (answer, error) {
	return answer{}, unsupported("a window journey runs no command")
}

func (a *app) read(selector, frame string) ([]element, error) {
	all, err := a.s.Find(vr.Locator{Selector: selector, Frame: frame})
	// A frame that is not there yet holds no element yet.
	if err != nil && frame != "" && (strings.Contains(err.Error(), "frame_not_found") || strings.Contains(err.Error(), "frame_unreadable")) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	out := []element{}
	for _, m := range all {
		name := m.Attrs["aria-label"]
		if name == "" {
			name = vr.Squash(m.Text)
		}
		if name == "" {
			name = m.Attrs["title"]
		}
		on := m.IsChecked()
		for _, attr := range []string{"aria-selected", "aria-pressed", "aria-checked"} {
			on = on || m.Attrs[attr] == "true"
		}
		out = append(out, element{name: name, text: vr.Squash(m.Text), value: m.Value(),
			visible: m.Visible, enabled: !m.State.Disabled && m.Attrs["aria-disabled"] != "true", selected: on, focused: m.State.Focused})
	}
	return out, nil
}

func (a *app) picture(name string) error { a.s.Screenshot(name); return nil }
