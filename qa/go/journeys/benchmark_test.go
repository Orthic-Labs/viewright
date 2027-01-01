package journeys

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	benchFilesPerFormat = 5
	benchSwitches       = 16
	// Ceilings, not targets: they catch a collapse on a busy machine. Compare benchmark.md between
	// builds on one machine for smaller changes.
	benchMaxOpenP90Ms   = 3600
	benchMaxSwitchP90Ms = 2000
	benchMaxFreezeMs    = 2000 // a stylesheet rule once froze a long Markdown tab for 4 s
	benchMaxTreeMiB     = 3072.0
)

type benchFormat struct {
	Name  string
	Make  func(s *vr.Session, rel string) string
	Ready func(s *vr.Session) bool // nil: the tab being active is enough
}

type benchRow struct {
	Name     string `json:"name"`
	Samples  int    `json:"samples"`
	AppP50   int64  `json:"appP50Ms"` // the app's own clock: open asked to painted
	AppP90   int64  `json:"appP90Ms"`
	ShownP50 int64  `json:"shownP50Ms"` // the test's clock: order sent to content seen
	ShownP90 int64  `json:"shownP90Ms"`
}

type benchReport struct {
	GOOS          string     `json:"goos"`
	GOARCH        string     `json:"goarch"`
	CPUs          int        `json:"cpus"`
	LaunchMs      int64      `json:"launchMs"`
	OrderDelayMs  int64      `json:"orderDelayMs"` // the test's own cost of one order, included in shown
	Formats       []benchRow `json:"formats"`
	Tabs          int        `json:"tabs"`
	Switches      []benchRow `json:"switches"` // app: from the click by the app's clock
	Blocked       int        `json:"blocked"`  // page freezes of half a second or more
	BlockedMaxMs  int64      `json:"blockedMaxMs"`
	StartTreeMiB  float64    `json:"startTreeMiB"`
	LoadedTreeMiB float64    `json:"loadedTreeMiB"`
	LoadedHostMiB float64    `json:"loadedHostMiB"`
}

// benchPercentile is the nearest-rank percentile; -1 without samples.
func benchPercentile(values []int64, percent int) int64 {
	if len(values) == 0 {
		return -1
	}
	sorted := slices.Sorted(slices.Values(values))
	return sorted[(len(sorted)*percent+99)/100-1]
}

func benchFormats() []benchFormat {
	written := func(body string) func(*vr.Session, string) string {
		return func(s *vr.Session, rel string) string { return s.Write(rel, []byte(body)) }
	}
	copied := func(fixture string) func(*vr.Session, string) string {
		return func(s *vr.Session, rel string) string { return s.Copy(fixture, rel) }
	}
	present := func(selector string) func(*vr.Session) bool {
		return func(s *vr.Session) bool { return s.Exists(selector) }
	}
	return []benchFormat{
		{"md", written(markdownOpenTimeLargeSource()), present(markdownOpenTimeDoc)},
		{"mdx", written(formatsMDX), nil},
		{"txt", written(strings.Repeat("a plain line of text\n", 2000)), nil},
		{"json", written("[" + strings.Repeat(`{"name":"row","value":1},`, 500) + "{}]"), nil},
		{"html", copied("docs/qa/fixtures/formats/page.html"), func(s *vr.Session) bool { return formatsPreviewServed(s, formatsHTMLFrame) }},
		{"docx", copied("docs/qa/fixtures/formats/doc.docx"), present(formatsDocxPages)},
		{"png", copied("docs/qa/fixtures/formats/pic.png"), present(formatsImage)},
		{"pdf", copied(pdfReadingFixture), func(s *vr.Session) bool { return soakAnyPDFCanvasPainted(s) }},
	}
}

type benchOpen struct{ asked, painted int64 }

// benchOpens pairs each open the app logged in [from, until) with its last paint before the next open.
func benchOpens(events []vr.AppEvent, from, until int64) []benchOpen {
	var opens []benchOpen
	for _, e := range events {
		switch {
		case e.At < from || e.At >= until:
		case e.Name == "open:start":
			opens = append(opens, benchOpen{asked: e.At})
		case len(opens) > 0 && (e.Name == "pane:active:paint" || e.Name == "viewer:content:paint"):
			opens[len(opens)-1].painted = e.At
		}
	}
	return opens
}

// benchPressed is when the app says the click came that led to the first tab paint in [from, until),
// or from when it gives none.
func benchPressed(events []vr.AppEvent, from, until int64) int64 {
	for _, e := range events {
		if e.Name == "pane:active:paint" && e.At >= from && e.At < until {
			if e.DurationMs > 0 {
				return e.At - e.DurationMs
			}
			break
		}
	}
	return from
}

// benchPainted is the last paint the app logged in [from, until), or 0.
func benchPainted(events []vr.AppEvent, from, until int64) int64 {
	var painted int64
	for _, e := range events {
		if (e.Name == "pane:active:paint" || e.Name == "viewer:content:paint") && e.At >= from && e.At < until {
			painted = e.At
		}
	}
	return painted
}

func benchMarkdown(r benchReport) string {
	var b strings.Builder
	fmt.Fprintf(&b, "# ViewRight benchmark (%s/%s, %d CPUs)\n\n", r.GOOS, r.GOARCH, r.CPUs)
	b.WriteString("| Format | Opens | App p50 (ms) | App p90 (ms) | Shown p50 (ms) | Shown p90 (ms) |\n|---|---:|---:|---:|---:|---:|\n")
	for _, f := range r.Formats {
		fmt.Fprintf(&b, "| %s | %d | %d | %d | %d | %d |\n", f.Name, f.Samples, f.AppP50, f.AppP90, f.ShownP50, f.ShownP90)
	}
	fmt.Fprintf(&b, "\n- Launch to window ready: %d ms\n", r.LaunchMs)
	for _, w := range r.Switches {
		fmt.Fprintf(&b, "- Click on a tab, %s, %d tabs open: painted p50 %d ms, p90 %d ms\n", w.Name, r.Tabs, w.AppP50, w.AppP90)
	}
	fmt.Fprintf(&b, "- Page freezes of 0.5 s or more: %d, longest %d ms\n", r.Blocked, r.BlockedMaxMs)
	fmt.Fprintf(&b, "- Memory, app and its web processes (private on Windows, resident on macOS): %.0f MiB at start, %.0f MiB with %d tabs (host alone %.0f MiB)\n",
		r.StartTreeMiB, r.LoadedTreeMiB, r.Tabs, r.LoadedHostMiB)
	fmt.Fprintf(&b, "- The test's own cost per order, included in Shown: about %d ms\n", r.OrderDelayMs)
	return b.String()
}

// TestBenchmarkManyTabsAndFormats opens five files of each format and leaves every tab open, then
// switches between them. It records open time per format, switch time, launch time and memory in
// benchmark.json and benchmark.md, and fails past the ceilings above.
func TestBenchmarkManyTabsAndFormats(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		report := benchReport{GOOS: runtime.GOOS, GOARCH: runtime.GOARCH, CPUs: runtime.NumCPU()}
		start, err := sampleViewRightRSS()
		if err != nil {
			t.Fatalf("memory at start: %v", err)
		}
		report.StartTreeMiB = soakBytesToMiB(start.TreeBytes)

		var delays []int64
		for range 5 {
			from := time.Now()
			s.Command("viewright.process")
			delays = append(delays, time.Since(from).Milliseconds())
		}
		report.OrderDelayMs = benchPercentile(delays, 50)

		type step struct {
			format string // or the kind of tab switch
			at     int64
			shown  int64
		}
		formats := benchFormats()
		var steps []step
		var paths []string
		// Formats take turns, so a growing number of tabs weighs on each of them alike.
		for i := range benchFilesPerFormat {
			for _, f := range formats {
				path := f.Make(s, fmt.Sprintf("docs/bench-%d.%s", i, f.Name))
				paths = append(paths, path)
				// The app's log drops an event that repeats within a second.
				if len(steps) > 0 {
					before := time.UnixMilli(steps[len(steps)-1].at + steps[len(steps)-1].shown)
					s.Eventually("the last open is over a second old", 5*time.Second, func() bool {
						return time.Since(before) > 1200*time.Millisecond
					})
				}
				from := time.Now()
				s.OpenFile(path)
				if f.Ready != nil {
					s.Eventually(filepath.Base(path)+" is shown", 60*time.Second, func() bool { return f.Ready(s) })
				}
				steps = append(steps, step{f.Name, from.UnixMilli(), time.Since(from).Milliseconds()})
			}
		}
		slowFrames(s, "frames-open.json")
		report.Tabs = len(s.All(formatsTabs))
		s.Require(report.Tabs >= len(paths), "every file keeps its tab: want %d, got %d", len(paths), report.Tabs)
		loaded, err := sampleViewRightRSS()
		if err != nil {
			t.Fatalf("memory with every tab open: %v", err)
		}
		report.LoadedTreeMiB, report.LoadedHostMiB = soakBytesToMiB(loaded.TreeBytes), soakBytesToMiB(loaded.HostBytes)

		// Timed from the click. "older" picks a row in the list of all tabs, seven apart, so each
		// document was long unused and must be built again. "recent" clicks back and forth between
		// two tabs in the strip.
		painted := time.Now()
		click := func(kind, path string, target vr.Locator) {
			x, y := s.Point(target)
			// The app's log drops an event that repeats within a second.
			s.Eventually("the last paint is over a second old", 5*time.Second, func() bool {
				return time.Since(painted) > 1200*time.Millisecond
			})
			from := time.Now()
			s.ClickAt(x, y, 1)
			s.WaitActiveTab("/docs/"+filepath.Base(path), 60*time.Second)
			steps = append(steps, step{kind, from.UnixMilli(), time.Since(from).Milliseconds()})
			s.Eventually("the app logged the paint of "+filepath.Base(path), 20*time.Second, func() bool {
				return benchPainted(s.AppEvents(), from.UnixMilli(), time.Now().UnixMilli()+1) > 0
			})
			painted = time.Now()
		}
		named := func(selector, attr, path string) vr.Locator {
			for i, m := range s.All(selector) {
				if strings.HasSuffix(formatsNormal(m.Attrs[attr]), "/docs/"+filepath.Base(path)) {
					return vr.Locator{Selector: selector, Nth: i}
				}
			}
			t.Fatalf("no %s for %s", selector, filepath.Base(path))
			return vr.Locator{}
		}
		for i := range benchSwitches {
			path := paths[(i*7)%len(paths)]
			s.Click(`button[aria-label="Show all tabs"]`)
			s.WaitFor(`input[aria-label="Search open tabs"]`, "visible", 20*time.Second)
			s.Type(filepath.Base(path)) // leaves its row, and at most one more, in view
			s.Eventually("the list is narrowed to "+filepath.Base(path), 20*time.Second, func() bool {
				return s.Count(`[data-vr-ov-row]`) <= 2
			})
			click("older", path, named(`[data-vr-ov-row]`, "title", path))
		}
		// The two tabs before the last: with the last one opened, the strip shows both in full.
		reveal := time.Now().UnixMilli()
		s.OpenFile(paths[len(paths)-1])
		s.Eventually("the app logged the last tab's paint", 20*time.Second, func() bool {
			return benchPainted(s.AppEvents(), reveal, time.Now().UnixMilli()+1) > 0
		})
		pair := paths[len(paths)-3 : len(paths)-1]
		for i := range benchSwitches {
			click("recent", pair[i%2], named(formatsTabs, "data-vr-tab-path", pair[i%2]))
		}

		// The app writes its log a little later than it paints.
		var events []vr.AppEvent
		last := steps[len(steps)-1].at
		s.Eventually("the app logged the last paint", 20*time.Second, func() bool {
			events = s.AppEvents()
			return benchPainted(events, last, time.Now().UnixMilli()+1) > 0
		})
		opens := benchOpens(events, steps[0].at, steps[len(paths)].at)
		for _, e := range events {
			if e.Name == "ui:blocked" {
				report.Blocked++
				report.BlockedMaxMs = max(report.BlockedMaxMs, e.DurationMs)
			}
		}
		var launched int64
		for _, e := range events {
			if e.Event == "app_started" && launched == 0 {
				launched = e.At
			}
			if e.Name == "app:shown" && report.LaunchMs == 0 {
				report.LaunchMs = e.At - launched
			}
		}
		app, shown := map[string][]int64{}, map[string][]int64{}
		for i, st := range steps {
			shown[st.format] = append(shown[st.format], st.shown)
			if i < len(paths) {
				if i < len(opens) && opens[i].painted > 0 {
					app[st.format] = append(app[st.format], opens[i].painted-opens[i].asked)
				}
				continue
			}
			until := time.Now().UnixMilli() + 1
			if i+1 < len(steps) {
				until = steps[i+1].at
			}
			if painted := benchPainted(events, st.at, until); painted > 0 {
				app[st.format] = append(app[st.format], painted-benchPressed(events, st.at, until))
			}
		}
		row := func(name string) benchRow {
			return benchRow{
				Name: name, Samples: len(app[name]),
				AppP50: benchPercentile(app[name], 50), AppP90: benchPercentile(app[name], 90),
				ShownP50: benchPercentile(shown[name], 50), ShownP90: benchPercentile(shown[name], 90),
			}
		}
		for _, f := range formats {
			report.Formats = append(report.Formats, row(f.Name))
		}
		report.Switches = []benchRow{row("older"), row("recent")}

		slowFrames(s, "frames.json")
		raw, err := json.MarshalIndent(report, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(s.Evidence, 0o755); err != nil {
			t.Fatal(err)
		}
		md := benchMarkdown(report)
		for name, body := range map[string][]byte{"benchmark.json": raw, "benchmark.md": []byte(md)} {
			if err := os.WriteFile(filepath.Join(s.Evidence, name), body, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		t.Logf("\n%s", md)

		for _, f := range report.Formats {
			s.Require(f.Samples >= benchFilesPerFormat-1, "%s: the app logged %d of %d opens", f.Name, f.Samples, benchFilesPerFormat)
			s.Require(f.AppP90 <= benchMaxOpenP90Ms, "%s: open p90 %d ms, ceiling %d ms", f.Name, f.AppP90, benchMaxOpenP90Ms)
		}
		for _, w := range report.Switches {
			s.Require(w.Samples >= benchSwitches*3/4, "%s: the app logged %d of %d tab clicks", w.Name, w.Samples, benchSwitches)
			s.Require(w.AppP90 <= benchMaxSwitchP90Ms, "%s: tab click p90 %d ms, ceiling %d ms", w.Name, w.AppP90, benchMaxSwitchP90Ms)
		}
		s.Require(report.BlockedMaxMs <= benchMaxFreezeMs, "the page froze for %d ms, ceiling %d ms", report.BlockedMaxMs, benchMaxFreezeMs)
		s.Require(report.LoadedTreeMiB <= benchMaxTreeMiB, "%d tabs use %.0f MiB, ceiling %.0f MiB", report.Tabs, report.LoadedTreeMiB, benchMaxTreeMiB)
	})
}
