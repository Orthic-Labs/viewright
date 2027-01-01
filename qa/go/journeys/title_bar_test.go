package journeys

import (
	"bytes"
	"fmt"
	"image/png"
	"math"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const shellCopyDocument = `button[aria-label="Copy document contents"]`

// Without their sizes the Windows caption buttons collapse onto each other. macOS draws its own.
func TestCaptionButtonsSitSideBySide(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		s.WaitFor(vr.Workspace, "present", 10*time.Second)
		buttons := s.All(".rk-caption__btn")
		if runtime.GOOS == "darwin" {
			s.Require(len(buttons) == 0, "macOS has its own window buttons")
			return
		}
		s.Require(len(buttons) == 3, "three caption buttons")
		for i, b := range buttons {
			s.Require(b.Box.Width >= 40, "a caption button is at least 40 points wide")
			if i > 0 {
				before := buttons[i-1].Box
				s.Require(b.Box.X >= before.X+before.Width-0.5, "caption buttons do not overlap")
			}
		}
		last := buttons[2].Box
		s.Require(last.X+last.Width <= float64(s.Width)+0.5, "the close button is not cut off by the window edge")
	})
}

func TestCopyDocumentButtonPutsTheWholeFileOnTheClipboard(t *testing.T) {
	takeClipboard(t)
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		path := s.Write("docs/copy-me.md", []byte("# Copy me\n\nfirst paragraph\n\nlast paragraph\n"))
		clipboardWrite(t, "before")
		s.OpenFile(path)
		s.Click(shellCopyDocument)
		s.Eventually("the whole document is on the clipboard", 20*time.Second, func() bool {
			text := clipboardRead(t)
			return strings.Contains(text, "# Copy me") && strings.Contains(text, "last paragraph")
		})
	})
}

// An open dropdown covered the Windows caption buttons, so the first click on X only closed the dropdown.
func TestCaptionButtonsStayReachableUnderADropdown(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		if runtime.GOOS == "darwin" {
			s.WaitFor(vr.Workspace, "present", 10*time.Second)
			s.Require(!s.Exists(".rk-caption__btn"), "macOS has its own window buttons")
			return
		}
		s.OpenFile(s.Write("docs/reach.md", []byte("# Reach\n\nThe window buttons work.\n")))
		s.WaitActiveTab("/docs/reach.md", 60*time.Second)
		s.Click(`button[aria-label="Text size"]`)
		s.WaitFor("#vr-aa-popover", "present", 10*time.Second)
		for _, button := range []string{".rk-caption__btn:first-child", ".rk-caption__close"} {
			x, y := s.Point(button)
			s.MoveTo(x, y)
			s.Eventually("the pointer reaches "+button+" under an open dropdown", 5*time.Second, func() bool {
				return s.Exists(button + ":hover")
			})
		}
		s.Require(s.Exists("#vr-aa-popover"), "the dropdown is still open")
	})
}

// WebKit on macOS 27 painted a tab's file type as an empty strip: the letters were in the page but not on it.
func TestTabFileTypesArePainted(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		s.OpenFile(s.Write("docs/one.html", []byte("<p>one</p>")))
		s.WaitActiveTab("/docs/one.html", 60*time.Second)
		s.OpenFile(s.Write("docs/two.json", []byte("{}")))
		s.WaitActiveTab("/docs/two.json", 60*time.Second)
		strips := s.All("[data-vr-tab-path] .vr-tab-ficon")
		s.Require(len(strips) == 2, "both tabs have a file type strip, got %d", len(strips))
		s.Eventually("letters are painted on both strips", 10*time.Second, func() bool {
			img, err := png.Decode(bytes.NewReader(s.Screenshot("tab-file-types")))
			if err != nil {
				t.Fatal(err)
			}
			scale := float64(img.Bounds().Dx()) / s.Width
			for _, strip := range strips {
				b := strip.Box
				var darkest, lightest = math.MaxFloat64, 0.0
				// Inside the strip's rounded corners and the active tab's outline.
				for y := (b.Y + 6) * scale; y < (b.Y+b.Height-6)*scale; y++ {
					for x := (b.X + 4) * scale; x < (b.X+b.Width-4)*scale; x++ {
						r, g, bl, _ := img.At(int(x), int(y)).RGBA()
						sum := float64(r+g+bl) / 3 / 0xffff
						darkest, lightest = min(darkest, sum), max(lightest, sum)
					}
				}
				if lightest-darkest < 0.2 {
					return false
				}
			}
			return true
		})
	})
}

// Files used to open read-only until Edit was pressed.
func TestAFileOpensReadyToEdit(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		s.OpenFile(s.Write("docs/ready.md", []byte("# Ready\n\nfirst paragraph\n")))
		s.WaitFor(`[data-vr-edit-toggle="done"]`, "visible", 20*time.Second)
		s.WaitFor(`[data-vr-doc-status] [role="switch"]`, "visible", 10*time.Second)
	})
}

// Many open tabs used to shrink until only their file type was left.
func TestManyTabsKeepTheirNames(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		for i := range 11 {
			name := fmt.Sprintf("tab-%02d.md", i)
			s.OpenFile(s.Write("docs/"+name, []byte("# "+name+"\n")))
			s.WaitActiveTab(name, 20*time.Second)
		}
		names := s.All("[data-vr-tab-path] .vr-tab-name")
		s.Require(len(names) == 11, "every tab has a name")
		for _, n := range names {
			s.Require(n.Box.Width >= 60, "a tab's name has at least 60 points")
		}
	})
}
