package main

import (
	"fmt"
	"html"
	"slices"
	"strings"
)

// sentence says one outcome in words a person reads.
func sentence(o Outcome) string {
	what := o.File
	if o.Target != nil {
		what = o.Target.Role + " \"" + o.Target.Name + "\""
		if o.Target.In != "" {
			what += " in " + o.Target.In
		}
	}
	v := parseValue(o.Value).String()
	var s string
	switch o.See {
	case "shown", "not shown", "enabled", "disabled", "selected", "not selected", "focused":
		s = what + " is " + o.See
	case "text is", "value is", "count is", "text contains", "text does not contain", "file contains":
		s = what + ": " + o.See + " \"" + v + "\""
	case "file is":
		s = "the file " + what + " holds \"" + v + "\""
	case "file unchanged", "file exists", "file absent":
		s = "the file " + what + strings.TrimPrefix(o.See, "file")
	case "output field is":
		s = "the printed field " + o.Field + " is \"" + v + "\""
	case "looks":
		s = what + " looks: " + v
	default:
		s = o.See + " \"" + v + "\""
	}
	if o.WithinMS != nil {
		s += fmt.Sprintf(" (within %d ms)", *o.WithinMS)
	}
	return s
}

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>User flows</title>
<style>
:root{--bg:#fbfaf8;--card:#fff;--ink:#23272e;--soft:#69707a;--line:#dcd8d0;--accent:#2f6f8f}
@media (prefers-color-scheme: dark){:root{--bg:#15171a;--card:#1d2025;--ink:#e4e6ea;--soft:#9aa1ac;--line:#343941;--accent:#7fc0dd}}
body{margin:0 auto;max-width:52rem;padding:1rem;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
article{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:1rem;margin:1rem 0}
h3{margin:0 0 .25rem}.soft{color:var(--soft);font-size:.9rem}.map{overflow:auto;border:1px solid var(--line);border-radius:10px}
svg{display:block}rect{fill:var(--card);stroke:var(--line)}text{fill:var(--ink);font:12px system-ui,sans-serif;text-anchor:middle}
path{fill:none;stroke:var(--accent);stroke-width:1.2}marker path{fill:var(--accent)}
a{color:var(--accent)}
</style></head><body>
`

const (
	boxW, boxH = 170, 40
	gapX, gapY = 40, 90
)

func short(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}

// graph draws screens in layers by distance from a start screen; actions are numbered edges.
func graph(b *strings.Builder, a *Area) {
	e := html.EscapeString
	layer := map[string]int{}
	var queue []string
	for _, j := range a.Journeys {
		if _, ok := layer[j.Start.Screen]; !ok {
			layer[j.Start.Screen] = 0
			queue = append(queue, j.Start.Screen)
		}
	}
	slices.Sort(queue)
	actions := slices.Clone(a.Actions)
	slices.SortFunc(actions, func(x, y Action) int { return strings.Compare(x.ID, y.ID) })
	for len(queue) > 0 {
		at := queue[0]
		queue = queue[1:]
		for _, x := range actions {
			if _, ok := layer[x.To]; x.From == at && !ok {
				layer[x.To] = layer[at] + 1
				queue = append(queue, x.To)
			}
		}
	}
	var ids []string
	for _, s := range a.Screens {
		ids = append(ids, s.ID)
	}
	rows := map[int][]string{}
	last, wide := 0, 1
	for _, id := range sorted(ids) {
		l := layer[id]
		rows[l] = append(rows[l], id)
		last, wide = max(last, l), max(wide, len(rows[l]))
	}
	type point struct{ x, y int }
	at := map[string]point{}
	for l, row := range rows {
		for i, id := range row {
			at[id] = point{gapX + i*(boxW+gapX), 20 + l*(boxH+gapY)}
		}
	}
	width, height := gapX+wide*(boxW+gapX)+60, 40+last*(boxH+gapY)+boxH
	fmt.Fprintf(b, "<div class=\"map\"><svg width=\"%d\" height=\"%d\" viewBox=\"0 0 %d %d\" role=\"img\" aria-label=\"screens and actions\">\n", width, height, width, height)
	fmt.Fprintf(b, "<defs><marker id=\"tip-%s\" viewBox=\"0 0 8 8\" refX=\"7\" refY=\"4\" markerWidth=\"7\" markerHeight=\"7\" orient=\"auto\"><path d=\"M0 0L8 4L0 8z\"/></marker></defs>\n", e(a.Area))
	numbers := map[[2]string][]string{}
	var pairs [][2]string
	for i, x := range actions {
		k := [2]string{x.From, x.To}
		if numbers[k] == nil {
			pairs = append(pairs, k)
		}
		numbers[k] = append(numbers[k], fmt.Sprint(i+1))
	}
	for _, k := range pairs {
		from, to := at[k[0]], at[k[1]]
		var d string
		var lx, ly int
		switch {
		case k[0] == k[1]:
			x, y := from.x+boxW, from.y+10
			d = fmt.Sprintf("M%d %dC%d %d %d %d %d %d", x, y, x+35, y-12, x+35, y+32, x, y+20)
			lx, ly = x+30, y+14
		case to.y > from.y:
			x1, y1, x2, y2 := from.x+boxW/2, from.y+boxH, to.x+boxW/2, to.y
			d = fmt.Sprintf("M%d %dL%d %d", x1, y1, x2, y2)
			lx, ly = x1+(x2-x1)/3, y1+(y2-y1)/3
		default:
			x1, y1, x2, y2 := from.x+boxW*3/4, from.y, to.x+boxW*3/4, to.y+boxH
			if to.y == from.y {
				y2 = to.y
			}
			cx, cy := (x1+x2)/2+30, (y1+y2)/2-30
			d = fmt.Sprintf("M%d %dQ%d %d %d %d", x1, y1, cx, cy, x2, y2)
			lx, ly = (x1+2*cx+x2)/4, (y1+2*cy+y2)/4
		}
		fmt.Fprintf(b, "<path d=\"%s\" marker-end=\"url(#tip-%s)\"/><text x=\"%d\" y=\"%d\">%s</text>\n", d, e(a.Area), lx, ly, strings.Join(numbers[k], ","))
	}
	for _, id := range sorted(ids) {
		p, s := at[id], a.screen(id)
		fmt.Fprintf(b, "<g><title>%s: %s</title><rect x=\"%d\" y=\"%d\" width=\"%d\" height=\"%d\" rx=\"8\"/><text x=\"%d\" y=\"%d\">%s</text></g>\n",
			e(s.Name), e(strings.Join(s.Shows, "; ")), p.x, p.y, boxW, boxH, p.x+boxW/2, p.y+boxH/2+4, e(short(s.Name, 26)))
	}
	b.WriteString("</svg></div>\n<details><summary>Actions on the map</summary><ol>\n")
	for _, x := range actions {
		fmt.Fprintf(b, "<li>%s <span class=\"soft\">%s → %s</span></li>\n", e(x.Says), e(a.screen(x.From).Name), e(a.screen(x.To).Name))
	}
	b.WriteString("</ol></details>\n")
}

func card(b *strings.Builder, a *Area, j Journey) {
	e := html.EscapeString
	fmt.Fprintf(b, "<article id=\"%s\"><h3>%s</h3>\n<p class=\"soft\">%s · %s · %s · %s</p>\n", e(j.ID), e(j.Title), e(j.ID), e(j.State), e(j.Kind), e(strings.Join(sorted(j.Platforms), ", ")))
	fmt.Fprintf(b, "<p><b>Who:</b> %s<br><b>Goal:</b> %s<br><b>Starts at:</b> %s", e(j.Actor), e(j.Goal), e(a.screen(j.Start.Screen).Name))
	for _, f := range j.Start.Files {
		fmt.Fprintf(b, "<br><b>File:</b> %s", e(f.Name))
		if f.Sample != "" {
			fmt.Fprintf(b, " (%s)", e(f.Sample))
		}
	}
	if len(j.Start.Open) > 0 {
		fmt.Fprintf(b, "<br><b>Already open:</b> %s", e(strings.Join(j.Start.Open, ", ")))
	}
	var facts []string
	for k := range j.Start.Facts {
		facts = append(facts, k)
	}
	for _, k := range sorted(facts) {
		fmt.Fprintf(b, "<br><b>Given:</b> %s = %s", e(k), e(fmt.Sprint(j.Start.Facts[k])))
	}
	b.WriteString("</p>\n<ol>\n")
	for _, s := range j.Path {
		x := a.action(s.Action)
		fmt.Fprintf(b, "<li>%s", e(x.Says))
		if v := effective(x, s); v.kind != "" {
			fmt.Fprintf(b, " <code>%s</code>", e(v.String()))
		}
		if s.File != "" {
			fmt.Fprintf(b, " <code>%s</code>", e(s.File))
		}
		b.WriteString("<ul>")
		for _, o := range outcomes(x, s) {
			fmt.Fprintf(b, "<li>%s</li>", e(sentence(o)))
		}
		if s.Picture != "" {
			fmt.Fprintf(b, "<li>Judge on a picture: %s</li>", e(s.Picture))
		}
		b.WriteString("</ul></li>\n")
	}
	b.WriteString("</ol>\n")
	if j.Question != "" {
		fmt.Fprintf(b, "<p><b>Open question:</b> %s</p>\n", e(j.Question))
	}
	b.WriteString("<p class=\"soft\">Sources</p><ul class=\"soft\">\n")
	for _, s := range j.Sources {
		fmt.Fprintf(b, "<li>%s:%d (%s %s) “%s”</li>\n", e(s.Path), s.Line, e(s.Kind), e(s.Dated), e(s.Quote))
	}
	b.WriteString("</ul></article>\n")
}

func renderHTML(areas []*Area) []byte {
	e := html.EscapeString
	var b strings.Builder
	b.WriteString(page + "<h1>User flows</h1>\n<p>")
	for _, a := range areas {
		fmt.Fprintf(&b, "<a href=\"#area-%s\">%s</a> ", e(a.Area), e(a.Title))
	}
	b.WriteString("</p>\n")
	for _, a := range areas {
		fmt.Fprintf(&b, "<h2 id=\"area-%s\">%s</h2>\n", e(a.Area), e(a.Title))
		graph(&b, a)
		journeys := slices.Clone(a.Journeys)
		slices.SortFunc(journeys, func(x, y Journey) int { return strings.Compare(x.ID, y.ID) })
		for _, j := range journeys {
			card(&b, a, j)
		}
	}
	b.WriteString("</body></html>\n")
	return []byte(strings.ReplaceAll(b.String(), "\r", ""))
}

func htmlFile(flows, out string) error {
	areas, err := loadAreas(flows)
	if err != nil {
		return err
	}
	return writeFile(out, renderHTML(areas))
}
