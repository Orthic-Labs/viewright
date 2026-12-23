package journeys

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"math"
	"regexp"
	"strconv"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

// The image viewer's controls, from @rightkit/media-ui's rendered markup.
const (
	imageViewerImage      = `[data-vr-pane-state="active"] img.rk-iv-img`
	imageViewerStage      = `[data-vr-pane-state="active"] [data-rk-image-stage]`
	imageViewerCanvas     = `[data-vr-pane-state="active"] .rk-iv-canvas-box`
	imageViewerZoomSelect = `select[aria-label="Zoom percent"]`
	imageViewerZoomIn     = `button[aria-label="Zoom in"]`
	imageViewerZoomOut    = `button[aria-label="Zoom out"]`
	imageViewerActual     = `button[aria-label="Actual size"]`
	imageViewerFit        = `button[aria-label="Fit to window"]`
	imageViewerRotateR    = `button[aria-label="Rotate right"]`
	imageViewerRotateL    = `button[aria-label="Rotate left"]`
	imageViewerW          = 16
	imageViewerH          = 8
)

var imageViewerAngle = regexp.MustCompile(`rotate\((-?[0-9.]+)deg\)`)

// imageViewerPNG is a 16 x 8 RGB gradient, so a rotation shows as a swap of painted width and height.
func imageViewerPNG() []byte {
	img := image.NewRGBA(image.Rect(0, 0, imageViewerW, imageViewerH))
	for y := 0; y < imageViewerH; y++ {
		for x := 0; x < imageViewerW; x++ {
			img.Set(x, y, color.RGBA{uint8(x * 16), uint8(y * 32), 160, 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

// imageViewerStart opens docs/pic.png, waits until it is decoded in the active pane and warms the
// stage up with one click, as the first click into a hidden window can be spent on activation.
func imageViewerStart(s *vr.Session) {
	s.OpenFile(s.Write("docs/pic.png", imageViewerPNG()))
	s.WaitActiveTab("/docs/pic.png", 90*time.Second)
	s.Eventually("pic.png decoded in the active pane", 60*time.Second, func() bool {
		m, ok := s.Look(imageViewerImage)
		return ok && m.Image != nil && m.Image.Complete && m.Image.NaturalWidth > 0
	})
	s.Click(imageViewerStage)
}

// imageViewerWaitWidth waits until the painted width satisfies cond, then returns the painted size.
func imageViewerWaitWidth(s *vr.Session, what string, cond func(w float64) bool) (float64, float64) {
	s.T.Helper()
	s.Eventually(what, 20*time.Second, func() bool {
		m, ok := s.Look(imageViewerImage)
		return ok && cond(m.Box.Width)
	})
	b := s.One(imageViewerImage).Box
	return b.Width, b.Height
}

func imageViewerNearWidth(n float64) func(float64) bool {
	return func(w float64) bool { return vr.Near(w, n, 1) }
}

// imageViewerRotation is the rotate(...) angle in degrees of the stage's inline style, NaN when absent.
func imageViewerRotation(s *vr.Session) float64 {
	style := s.Attr(imageViewerCanvas, "style")
	g := imageViewerAngle.FindStringSubmatch(style)
	if g == nil {
		return math.NaN()
	}
	v, err := strconv.ParseFloat(g[1], 64)
	if err != nil {
		return math.NaN()
	}
	return v
}

func imageViewerZoom(s *vr.Session) string {
	m, _ := s.Look(imageViewerZoomSelect)
	return m.Value()
}

// TestImageViewerShowsThePNG: the viewer mounts, the image decodes at the file's real size and is
// painted inside the stage.
func TestImageViewerShowsThePNG(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		imageViewerStart(s)
		m := s.One(imageViewerImage)
		natW, natH := 0, 0
		if m.Image != nil {
			natW, natH = m.Image.NaturalWidth, m.Image.NaturalHeight
		}
		s.Require(natW == imageViewerW && natH == imageViewerH,
			"natural size is the generated file's: expected [%d, %d], got [%d, %d]", imageViewerW, imageViewerH, natW, natH)

		img := m.Box
		stage := s.One(imageViewerStage).Box
		inside := img.Width > 0 && img.Height > 0 &&
			img.X >= stage.X-1 && img.X+img.Width <= stage.X+stage.Width+1 &&
			img.Y >= stage.Y-1 && img.Y+img.Height <= stage.Y+stage.Height+1
		s.Require(inside, "image is painted inside the stage: image %+v, stage %+v", img, stage)

		alerts := s.Count(`[role="alert"]`)
		s.Require(alerts == 0, "no alert after opening: %d alerts", alerts)
	})
}

// TestImageZoomControlsChangeThePaintedSize: Actual size, Zoom in, Fit and Zoom out change the
// painted size as the controls say, and fit never upscales past the image.
//
// Not covered here, still in Rust: typing digits into a focused zoom select (a native control
// keystroke path the Rust journey dropped too).
func TestImageZoomControlsChangeThePaintedSize(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		imageViewerStart(s)

		// Actual size: the select reads 100 and the painted width is the image's own.
		s.Click(imageViewerActual)
		s.Eventually("Actual size sets the zoom select to 100", 20*time.Second, func() bool {
			return imageViewerZoom(s) == "100"
		})
		actualW, _ := imageViewerWaitWidth(s, "Actual size paints the natural width", imageViewerNearWidth(imageViewerW))

		// Zoom in twice: strictly larger, and the select moved off 100.
		s.Click(imageViewerZoomIn)
		onceW, _ := imageViewerWaitWidth(s, "Zoom in enlarges the image", func(w float64) bool { return w > actualW+1 })
		s.Click(imageViewerZoomIn)
		twiceW, _ := imageViewerWaitWidth(s, "a second Zoom in enlarges it again", func(w float64) bool { return w > onceW+1 })
		s.Require(imageViewerZoom(s) != "100", "zoom select follows Zoom in: still 100")

		// Fit from the zoomed-in state: at most the natural size, and the Fit button reads pressed.
		s.Click(imageViewerFit)
		fitW, fitH := imageViewerWaitWidth(s, "Fit shrinks the zoomed image back", func(w float64) bool { return w < twiceW-1 })
		s.Require(!(fitW > imageViewerW+0.5 || fitH > imageViewerH+0.5),
			"Fit never upscales past the image: painted %v x %v", fitW, fitH)
		fit := s.One(imageViewerFit)
		s.Require(fit.Attrs["aria-pressed"] == "true", "Fit button reads pressed: %q", fit.Attrs["aria-pressed"])

		// Zoom out from fit: strictly smaller than the fitted image.
		s.Click(imageViewerZoomOut)
		imageViewerWaitWidth(s, "Zoom out shrinks the image", func(w float64) bool { return w < fitW-1 })
	})
}

// TestImageRotateControlsTurnTheImage: Rotate right and left turn the stage (painted width and
// height swap at 90 degrees), and rotating back returns it to 0 degrees. The Reset button is not
// pressed, as in Rust (with edits it raises a native confirm).
func TestImageRotateControlsTurnTheImage(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		imageViewerStart(s)

		// Actual size, so a rotation keeps the zoom and the painted box is the image's.
		s.Click(imageViewerActual)
		w0, h0 := imageViewerWaitWidth(s, "Actual size paints the natural width", imageViewerNearWidth(imageViewerW))
		s.Require(vr.Near(w0, imageViewerW, 1) && vr.Near(h0, imageViewerH, 1), "unrotated image is landscape: %v x %v", w0, h0)

		// Right: 90 degrees, width and height swap. The rotate buttons are editing tools.
		s.StartEditing()
		s.Click(imageViewerRotateR)
		w1, h1 := imageViewerWaitWidth(s, "Rotate right swaps the painted size", imageViewerNearWidth(imageViewerH))
		angle := imageViewerRotation(s)
		s.Require(angle == 90 && vr.Near(h1, imageViewerW, 1),
			"one Rotate right is 90 degrees: angle %v, painted %v x %v", angle, w1, h1)

		// Right again: 180 degrees, landscape again.
		s.Click(imageViewerRotateR)
		imageViewerWaitWidth(s, "a second Rotate right is landscape again", imageViewerNearWidth(imageViewerW))
		angle = imageViewerRotation(s)
		s.Require(angle == 180, "two Rotate right is 180 degrees: %v", angle)

		// Left from 180: back to 90, portrait.
		s.Click(imageViewerRotateL)
		imageViewerWaitWidth(s, "Rotate left from 180 is portrait", imageViewerNearWidth(imageViewerH))
		angle = imageViewerRotation(s)
		s.Require(angle == 90, "Rotate left from 180 is 90 degrees: %v", angle)

		// Left again: back to 0 degrees and landscape.
		s.Click(imageViewerRotateL)
		wr, hr := imageViewerWaitWidth(s, "Rotate left from 90 is landscape", imageViewerNearWidth(imageViewerW))
		angle = imageViewerRotation(s)
		s.Require(angle == 0 && vr.Near(hr, imageViewerH, 1),
			"Rotate left from 90 is 0 degrees: angle %v, painted %v x %v", angle, wr, hr)
	})
}
