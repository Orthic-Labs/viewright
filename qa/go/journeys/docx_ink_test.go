package journeys

// The DOCX blank-render defect class (bogusyogi/viewright#265): a WeChat-like .docx whose section
// carries a zero page size (no content width) and has no w:docDefaults must paint visible ink. A text
// element counts only when it has a box, is visible and has a colour that is neither transparent nor
// page white. Opening is read-only.
//
// Ported in another form: the ink count reads the leaf elements (`*:not(:has(*))`) under the page's
// layout, so text that sits beside child elements in a mixed element is not counted.

import (
	"fmt"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	docxInkPages  = `[data-vr-pane-state="active"] .paged-editor__pages`
	docxInkASCII  = "SYN-2026-0265"
	docxInkCJK    = "示例贸易有限公司"
	docxInkNS     = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
	docxInkDecl   = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n"
	docxInkYaHei  = "微软雅黑"
	docxInkSimSun = "SimSun"
)

// docxInkRun is one WeChat-export run: an east-Asian font hint, explicit black, 10.5pt.
func docxInkRun(font, text string) string {
	return fmt.Sprintf(`<w:r><w:rPr><w:rFonts w:eastAsia="%s" w:hint="eastAsia"/><w:color w:val="000000"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:eastAsia="zh-CN"/></w:rPr><w:t xml:space="preserve">%s</w:t></w:r>`, font, text)
}

// docxInkPara is one paragraph of runs; jc "" is no justification.
func docxInkPara(texts []string, font, jc string) string {
	runs := ""
	for _, t := range texts {
		runs += docxInkRun(font, t)
	}
	jcXML := ""
	if jc != "" {
		jcXML = fmt.Sprintf(`<w:jc w:val="%s"/>`, jc)
	}
	return fmt.Sprintf(`<w:p><w:pPr><w:snapToGrid w:val="0"/>%s<w:rPr><w:rFonts w:eastAsia="%s"/><w:lang w:eastAsia="zh-CN"/></w:rPr></w:pPr>%s</w:p>`, jcXML, font, runs)
}

func docxInkTable(widths []int, rows [][]string) string {
	grid := ""
	for _, w := range widths {
		grid += fmt.Sprintf(`<w:gridCol w:w="%d"/>`, w)
	}
	border := ""
	for _, b := range []string{"top", "left", "bottom", "right", "insideH", "insideV"} {
		border += fmt.Sprintf(`<w:%s w:val="single" w:sz="4" w:space="0" w:color="000000"/>`, b)
	}
	trs := ""
	total := 0
	for _, w := range widths {
		total += w
	}
	for _, cells := range rows {
		tcs := ""
		for i, c := range cells {
			tcs += fmt.Sprintf(`<w:tc><w:tcPr><w:tcW w:w="%d" w:type="dxa"/></w:tcPr>%s</w:tc>`, widths[i], docxInkPara([]string{c}, docxInkSimSun, ""))
		}
		trs += "<w:tr>" + tcs + "</w:tr>"
	}
	return fmt.Sprintf(`<w:tbl><w:tblPr><w:tblW w:w="%d" w:type="dxa"/><w:tblBorders>%s</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>%s</w:tblGrid>%s</w:tbl>`, total, border, grid, trs)
}

// docxInkPackage is the synthetic WeChat-like package: pgSz of 0 and no w:docDefaults.
func docxInkPackage(s *vr.Session) []byte {
	body := docxInkPara([]string{"合同编号 Contract No.：", docxInkASCII}, docxInkYaHei, "center") +
		docxInkPara([]string{"甲方 Party A：", docxInkCJK}, docxInkYaHei, "") +
		docxInkTable([]int{900, 3000, 3000}, [][]string{
			{"序号 No.", "品名", "Description"},
			{"1", "合成样品", "Synthetic Sample"},
		}) +
		docxInkPara([]string{"备注 Remark：", "本文件为合成回归样本。"}, docxInkYaHei, "")
	sect := `<w:sectPr><w:pgSz w:w="0" w:h="0"/><w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"/><w:docGrid w:type="lines" w:linePitch="312"/></w:sectPr>`
	return s.StoredZip([]vr.ZipEntry{
		{Name: "[Content_Types].xml", Content: []byte(docxInkDecl + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`)},
		{Name: "_rels/.rels", Content: []byte(docxInkDecl + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)},
		{Name: "word/_rels/document.xml.rels", Content: []byte(docxInkDecl + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)},
		{Name: "word/styles.xml", Content: []byte(docxInkDecl + `<w:styles xmlns:w="` + docxInkNS + `"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`)},
		{Name: "word/document.xml", Content: []byte(docxInkDecl + `<w:document xmlns:w="` + docxInkNS + `"><w:body>` + body + sect + `</w:body></w:document>`)},
	})
}

// docxInkInkless says whether a computed colour paints no ink: fully transparent, or page white.
func docxInkInkless(color string) bool {
	var digits strings.Builder
	for _, r := range color {
		if (r >= '0' && r <= '9') || r == '.' || r == ',' {
			digits.WriteRune(r)
		}
	}
	parts := strings.Split(digits.String(), ",")
	if len(parts) < 3 {
		return true
	}
	if len(parts) > 3 {
		a, err := strconv.ParseFloat(parts[3], 64)
		if (err == nil && a == 0) || parts[3] == "" {
			return true
		}
	}
	white := true
	for _, p := range parts[:3] {
		v, err := strconv.ParseFloat(p, 64)
		if err != nil || v < 245 {
			white = false
		}
	}
	return white
}

// docxInkCount counts the leaf text elements of the active pages that have a box, a visible
// non-hidden state, an opacity above 0 and a colour that paints ink.
func docxInkCount(s *vr.Session) int {
	n := 0
	leaves := s.All(vr.Locator{
		Selector: docxInkPages + " .layout-page *:not(:has(*))",
		Styles:   []string{"color", "opacity", "visibility"},
	})
	for _, m := range leaves {
		if strings.TrimSpace(m.Text) == "" || m.Box.Width <= 0 || m.Box.Height <= 0 {
			continue
		}
		if m.Style["visibility"] == "hidden" {
			continue
		}
		if op, err := strconv.ParseFloat(m.Style["opacity"], 64); err != nil || op <= 0 {
			continue
		}
		if docxInkInkless(m.Style["color"]) {
			continue
		}
		n++
	}
	return n
}

// TestWechatLikeDocxWithZeroPageSizePaintsInk: the WeChat-like DOCX opens, paints visible ink and
// shows its runs, with no alert, and the package on disk is untouched.
func TestWechatLikeDocxWithZeroPageSizePaintsInk(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		original := docxInkPackage(s)
		path := s.Write("docs/wechat-like.docx", original)
		s.OpenFile(path)
		s.WaitActiveTab("/docs/wechat-like.docx", 90*time.Second)
		s.Eventually("DOCX pages laid out", 90*time.Second, func() bool { return s.Exists(docxInkPages + " .layout-page") })

		// The page can exist a frame or two before layout paints it, so poll for a painted box and text.
		s.Eventually("DOCX page has a painted box and text", 60*time.Second, func() bool {
			page, ok := s.Look(docxInkPages + " .layout-page")
			pages, _ := s.Look(docxInkPages)
			return ok && page.Box.Width > 0 && page.Box.Height > 0 && strings.TrimSpace(pages.Text) != ""
		})
		ink := docxInkCount(s)
		s.Require(ink > 0, "rendered text shows visible ink in the painted pages: text nodes present but none with ink")

		pages, _ := s.Look(docxInkPages)
		for _, expected := range []string{docxInkASCII, docxInkCJK} {
			s.Require(strings.Contains(pages.Text, expected), "rendered text holds the document's runs: missing %q in %q", expected, pages.Text)
		}
		alerts := s.Count(`[role="alert"]`)
		s.Require(alerts == 0, "no error alert after opening the DOCX: %d alerts", alerts)

		// Opening is read-only: the package on disk is untouched.
		s.Unchanged(path, original)
		s.T.Logf("ink nodes %d", ink)
	})
}
