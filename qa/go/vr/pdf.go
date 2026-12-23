package vr

import (
	"bytes"
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/ledongthuc/pdf"
)

// PDFLine is one line of text on a page: the glyphs that share a baseline, joined in reading order.
// X, Y, W and H are the line's box in PDF points, Y at the baseline and H the largest font size.
// The box comes from the glyph widths the file gives; it is not checked against the product's engine.
type PDFLine struct {
	Text       string
	X, Y, W, H float64
}

// PDFLetter is the media box of the sample PDFs, 612 x 792 pt. The reader does not read the box.
var PDFLetter = [4]float64{0, 0, 612, 792}

// PDFLines reads page (from 1) of the PDF held in data and groups its glyphs into lines, top line first.
func PDFLines(data []byte, page int) (lines []PDFLine, err error) {
	defer func() {
		if r := recover(); r != nil {
			lines, err = nil, fmt.Errorf("read page %d: %v", page, r)
		}
	}()
	doc, err := pdf.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, err
	}
	if page < 1 || page > doc.NumPage() {
		return nil, fmt.Errorf("page %d is not in a document of %d pages", page, doc.NumPage())
	}
	glyphs := doc.Page(page).Content().Text
	sort.SliceStable(glyphs, func(i, j int) bool { return glyphs[i].Y > glyphs[j].Y })
	var group []pdf.Text
	for _, g := range glyphs {
		if len(group) > 0 && math.Abs(group[0].Y-g.Y) > 0.3*group[0].FontSize {
			lines = append(lines, pdfJoinLine(group))
			group = nil
		}
		group = append(group, g)
	}
	if len(group) > 0 {
		lines = append(lines, pdfJoinLine(group))
	}
	return lines, nil
}

// pdfJoinLine joins the glyphs of one baseline. A space is added only where the gap between two
// glyphs is wider than a fifth of the font size and neither side already holds a space.
func pdfJoinLine(glyphs []pdf.Text) PDFLine {
	sort.SliceStable(glyphs, func(i, j int) bool { return glyphs[i].X < glyphs[j].X })
	line := PDFLine{X: glyphs[0].X, Y: glyphs[0].Y}
	var text strings.Builder
	end := glyphs[0].X
	for i, g := range glyphs {
		if g.S == "" {
			continue
		}
		if i > 0 && g.X-end > 0.2*g.FontSize && !strings.HasSuffix(text.String(), " ") && !strings.HasPrefix(g.S, " ") {
			text.WriteByte(' ')
		}
		text.WriteString(g.S)
		end = math.Max(end, g.X+g.W)
		line.H = math.Max(line.H, g.FontSize)
	}
	line.Text = text.String()
	line.W = end - line.X
	return line
}

// PDFPageToWindow maps a point of a page, in PDF points, to window points. The page is drawn in slot,
// its box on the window, and media is the page's media box. Scale is the slot's width over the media
// width, as the viewer draws it.
func PDFPageToWindow(slot Box, media [4]float64, x, y float64) (float64, float64) {
	scale := slot.Width / (media[2] - media[0])
	return slot.X + (x-media[0])*scale, slot.Y + (media[3]-y)*scale
}
