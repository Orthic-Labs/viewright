package journeys

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	soakDefaultCycles    = 3
	soakMaxPDFPeakMiB    = 1024.0
	soakMaxHostGrowthMiB = 96.0
	soakMaxTreeGrowthMiB = 160.0
	soakMarkdownBody     = "# Memory Soak Document\n\n| Col A | Col B |\n|---|---|\n| alpha | beta |\n\n```ts\nexport const soak = 1;\n```\n"
)

type soakProcessSample struct {
	HostBytes uint64 `json:"hostBytes"`
	TreeBytes uint64 `json:"treeBytes"`
	ProcCount int    `json:"procCount"`
}

type soakCycleRecord struct {
	Cycle        int     `json:"cycle"`
	Phase        string  `json:"phase"`
	PDFHostMiB   float64 `json:"pdfHostMiB"`
	PDFTreeMiB   float64 `json:"pdfTreeMiB"`
	PDFProcs     int     `json:"pdfProcs"`
	AfterHostMiB float64 `json:"afterHostMiB"`
	AfterTreeMiB float64 `json:"afterTreeMiB"`
	AfterProcs   int     `json:"afterProcs"`
}

type soakReport struct {
	GOOS             string            `json:"goos"`
	GOARCH           string            `json:"goarch"`
	MeasuredCycles   int               `json:"measuredCycles"`
	Cycles           []soakCycleRecord `json:"cycles"`
	PeakPDFHostMiB   float64           `json:"peakPdfHostMiB"`
	PeakPDFTreeMiB   float64           `json:"peakPdfTreeMiB"`
	HostGrowthMiB    float64           `json:"hostGrowthMiB"`
	TreeGrowthMiB    float64           `json:"treeGrowthMiB"`
	HostSlopeMiB     float64           `json:"hostSlopeMiBPerCycle"`
	TreeSlopeMiB     float64           `json:"treeSlopeMiBPerCycle"`
	MaxPDFPeakMiB    float64           `json:"maxPdfPeakMiB"`
	MaxHostGrowthMiB float64           `json:"maxHostGrowthMiB"`
	MaxTreeGrowthMiB float64           `json:"maxTreeGrowthMiB"`
}

func soakBytesToMiB(b uint64) float64 {
	return float64(b) / (1024.0 * 1024.0)
}

func soakEnvFloat(name string, fallback float64) float64 {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return fallback
	}
	v, err := strconv.ParseFloat(raw, 64)
	if err != nil || v <= 0 {
		return fallback
	}
	return v
}

func soakEnvCycles() int {
	raw := strings.TrimSpace(os.Getenv("VIEWRIGHT_QA_SOAK_CYCLES"))
	if raw == "" {
		return soakDefaultCycles
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < 2 {
		return soakDefaultCycles
	}
	if v > 20 {
		return 20
	}
	return v
}

// sampleViewRightRSS measures live OS resident memory of viewright-dev and its child processes
// (WebView2 renderer/GPU/network helpers on Windows; child processes on macOS).
func sampleViewRightRSS() (soakProcessSample, error) {
	switch runtime.GOOS {
	case "darwin":
		return sampleMacRSS()
	case "windows":
		return sampleWindowsRSS()
	default:
		return soakProcessSample{}, fmt.Errorf("memory soak RSS sampling unsupported on %s", runtime.GOOS)
	}
}

func sampleMacRSS() (soakProcessSample, error) {
	out, err := exec.Command("ps", "-axo", "pid=,ppid=,rss=,comm=").Output()
	if err != nil {
		return soakProcessSample{}, fmt.Errorf("ps: %w", err)
	}
	type procRow struct {
		pid, ppid int
		rssBytes  uint64
		base      string
	}
	var rows []procRow
	children := map[int][]int{}
	byPID := map[int]procRow{}
	for _, line := range strings.Split(string(out), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 4 {
			continue
		}
		pid, err1 := strconv.Atoi(fields[0])
		ppid, err2 := strconv.Atoi(fields[1])
		rssKiB, err3 := strconv.ParseUint(fields[2], 10, 64)
		if err1 != nil || err2 != nil || err3 != nil {
			continue
		}
		comm := strings.Join(fields[3:], " ")
		row := procRow{
			pid:      pid,
			ppid:     ppid,
			rssBytes: rssKiB * 1024,
			base:     filepath.Base(comm),
		}
		rows = append(rows, row)
		byPID[pid] = row
		children[ppid] = append(children[ppid], pid)
	}
	var roots []int
	for _, r := range rows {
		if r.base == "viewright-dev" {
			roots = append(roots, r.pid)
		}
	}
	if len(roots) == 0 {
		return soakProcessSample{}, fmt.Errorf("viewright-dev process not found in ps output")
	}
	var sample soakProcessSample
	seen := map[int]bool{}
	queue := append([]int(nil), roots...)
	for _, pid := range roots {
		sample.HostBytes += byPID[pid].rssBytes
	}
	for len(queue) > 0 {
		pid := queue[0]
		queue = queue[1:]
		if seen[pid] {
			continue
		}
		seen[pid] = true
		sample.TreeBytes += byPID[pid].rssBytes
		sample.ProcCount++
		queue = append(queue, children[pid]...)
	}
	return sample, nil
}

func sampleWindowsRSS() (soakProcessSample, error) {
	// Private memory: the working set also holds the browser's own code, which every one of its processes
	// maps, so a sum of working sets counted it seven times (485 MiB at start for 240 MiB in use).
	psScript := `$own = @{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $own[[int]$_.IDProcess] = $_.WorkingSetPrivate }; ` +
		`Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,@{n='PrivateBytes';e={[uint64]$own[[int]$_.ProcessId]}} | ConvertTo-Json -Compress`
	out, err := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-Command", psScript).Output()
	if err != nil {
		return soakProcessSample{}, fmt.Errorf("powershell Get-CimInstance: %w", err)
	}
	type winProc struct {
		PID  int    `json:"ProcessId"`
		PPID int    `json:"ParentProcessId"`
		Name string `json:"Name"`
		WS   uint64 `json:"PrivateBytes"`
	}
	var procs []winProc
	trimmed := strings.TrimSpace(string(out))
	if strings.HasPrefix(trimmed, "{") {
		var single winProc
		if err := json.Unmarshal([]byte(trimmed), &single); err != nil {
			return soakProcessSample{}, fmt.Errorf("parse single process json: %w", err)
		}
		procs = []winProc{single}
	} else if err := json.Unmarshal([]byte(trimmed), &procs); err != nil {
		return soakProcessSample{}, fmt.Errorf("parse process json: %w", err)
	}
	byPID := map[int]winProc{}
	children := map[int][]int{}
	var roots []int
	for _, p := range procs {
		byPID[p.PID] = p
		children[p.PPID] = append(children[p.PPID], p.PID)
		if strings.EqualFold(p.Name, "viewright-dev.exe") {
			roots = append(roots, p.PID)
		}
	}
	if len(roots) == 0 {
		return soakProcessSample{}, fmt.Errorf("viewright-dev.exe process not found")
	}
	var sample soakProcessSample
	seen := map[int]bool{}
	queue := append([]int(nil), roots...)
	for _, pid := range roots {
		sample.HostBytes += byPID[pid].WS
	}
	for len(queue) > 0 {
		pid := queue[0]
		queue = queue[1:]
		if seen[pid] {
			continue
		}
		seen[pid] = true
		sample.TreeBytes += byPID[pid].WS
		sample.ProcCount++
		queue = append(queue, children[pid]...)
	}
	return sample, nil
}

func formatSoakMarkdown(r soakReport) string {
	var b strings.Builder
	fmt.Fprintf(&b, "# ViewRight Memory Soak (%s/%s)\n\n", r.GOOS, r.GOARCH)
	b.WriteString("| Cycle | Phase | PDF Host (MiB) | PDF Tree (MiB) | PDF Procs | Settled Host (MiB) | Settled Tree (MiB) | Settled Procs |\n")
	b.WriteString("|---:|---|---:|---:|---:|---:|---:|---:|\n")
	for _, c := range r.Cycles {
		fmt.Fprintf(&b, "| %d | %s | %.1f | %.1f | %d | %.1f | %.1f | %d |\n",
			c.Cycle, c.Phase, c.PDFHostMiB, c.PDFTreeMiB, c.PDFProcs, c.AfterHostMiB, c.AfterTreeMiB, c.AfterProcs)
	}
	fmt.Fprintf(&b, "\n- **Peak PDF RSS (tree):** `%.1f MiB` (limit `%.1f MiB`)\n", r.PeakPDFTreeMiB, r.MaxPDFPeakMiB)
	fmt.Fprintf(&b, "- **Post-warmup host RSS growth:** `%.1f MiB` (`%.2f MiB/cycle`, limit `%.1f MiB`)\n", r.HostGrowthMiB, r.HostSlopeMiB, r.MaxHostGrowthMiB)
	fmt.Fprintf(&b, "- **Post-warmup tree RSS growth:** `%.1f MiB` (`%.2f MiB/cycle`, limit `%.1f MiB`)\n", r.TreeGrowthMiB, r.TreeSlopeMiB, r.MaxTreeGrowthMiB)
	return b.String()
}

func soakAnyPDFCanvasPainted(s *vr.Session) bool {
	for _, m := range s.All(`[data-vr-pane-state="active"] [data-page] canvas`) {
		if n, err := strconv.Atoi(m.Attrs["width"]); err == nil && n > 0 {
			return true
		}
	}
	return false
}

// TestMemorySoakDoesNotLeakAcrossDocumentCycles repeatedly opens Markdown, HTML, DOCX, PNG, and a
// 50-page PDF in the real viewright-dev app, closes all tabs between cycles without restarting the
// process, records live OS RSS per cycle, and asserts bounded memory growth plus the 1 GiB PDF ceiling.
func TestMemorySoakDoesNotLeakAcrossDocumentCycles(t *testing.T) {
	measuredCycles := soakEnvCycles()
	maxPDFPeak := soakEnvFloat("VIEWRIGHT_QA_MAX_PDF_RSS_MIB", soakMaxPDFPeakMiB)
	maxHostGrowth := soakEnvFloat("VIEWRIGHT_QA_MAX_HOST_GROWTH_MIB", soakMaxHostGrowthMiB)
	maxTreeGrowth := soakEnvFloat("VIEWRIGHT_QA_MAX_TREE_GROWTH_MIB", soakMaxTreeGrowthMiB)

	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		mdPath := s.Write("docs/soak.md", []byte(soakMarkdownBody))
		htmlPath := s.Copy("docs/qa/fixtures/formats/page.html", "docs/page.html")
		docxPath := s.Copy("docs/qa/fixtures/formats/doc.docx", "docs/doc.docx")
		pngPath := s.Copy("docs/qa/fixtures/formats/pic.png", "docs/pic.png")
		pdfPath := s.Copy(pdfReadingFixture, "docs/"+pdfReadingDoc)

		baselineTabs := len(s.All(formatsTabs))
		soakSuffixes := []string{
			"/docs/soak.md",
			"/docs/page.html",
			"/docs/doc.docx",
			"/docs/pic.png",
			"/docs/" + pdfReadingDoc,
		}

		var records []soakCycleRecord
		var peakPDFHost, peakPDFTree float64

		totalCycles := measuredCycles + 1 // cycle 0 = warmup, cycles 1..N = measured
		for cycle := 0; cycle < totalCycles; cycle++ {
			phase := "measured"
			if cycle == 0 {
				phase = "warmup"
			}

			// 1. Markdown (view-first Page mode)
			s.OpenFile(mdPath)
			s.Eventually("soak markdown active", 30*time.Second, func() bool {
				return strings.HasSuffix(formatsNormal(s.Attr(vr.ActiveTab, "data-vr-tab-path")), "/docs/soak.md") &&
					s.Exists(markdownReadingDoc)
			})

			// 2. HTML
			s.OpenFile(htmlPath)
			s.Eventually("soak html preview active", 30*time.Second, func() bool {
				return strings.HasSuffix(formatsNormal(s.Attr(vr.ActiveTab, "data-vr-tab-path")), "/docs/page.html") &&
					formatsPreviewServed(s, formatsHTMLFrame)
			})

			// 3. DOCX
			s.OpenFile(docxPath)
			s.Eventually("soak docx active", 30*time.Second, func() bool {
				return strings.HasSuffix(formatsNormal(s.Attr(vr.ActiveTab, "data-vr-tab-path")), "/docs/doc.docx") &&
					s.Exists(formatsDocxPages)
			})

			// 4. Image
			s.OpenFile(pngPath)
			s.Eventually("soak png active", 30*time.Second, func() bool {
				return strings.HasSuffix(formatsNormal(s.Attr(vr.ActiveTab, "data-vr-tab-path")), "/docs/pic.png") &&
					s.Exists(formatsImage)
			})

			// 5. 50-page PDF + jump across pages 1, 10, and 25 to exercise page rendering & caches.
			// Reopening restores the last viewed page (25), so wait for any painted page first.
			s.OpenFile(pdfPath)
			s.Eventually("soak pdf painted", 90*time.Second, func() bool {
				return strings.HasSuffix(formatsNormal(s.Attr(vr.ActiveTab, "data-vr-tab-path")), "/docs/"+pdfReadingDoc) &&
					soakAnyPDFCanvasPainted(s) && pdfReadingPage(s) != ""
			})
			for _, page := range []string{"1", "10", "25"} {
				if pdfReadingPage(s) == page {
					continue
				}
				s.ClickTimes(pdfReadingPageField, 3)
				s.Type(page)
				s.Key("enter")
				s.Eventually("soak pdf page "+page, 30*time.Second, func() bool {
					return pdfReadingPage(s) == page
				})
			}

			pdfSample, err := sampleViewRightRSS()
			if err != nil {
				t.Fatalf("cycle %d PDF RSS sample: %v", cycle, err)
			}
			pdfHostMiB := soakBytesToMiB(pdfSample.HostBytes)
			pdfTreeMiB := soakBytesToMiB(pdfSample.TreeBytes)
			if pdfHostMiB > peakPDFHost {
				peakPDFHost = pdfHostMiB
			}
			if pdfTreeMiB > peakPDFTree {
				peakPDFTree = pdfTreeMiB
			}

			// Close all opened soak tabs in-process (no page reload) to exercise tab/renderer teardown.
			for range len(soakSuffixes) + 2 {
				stillOpen := false
				for _, suffix := range soakSuffixes {
					if formatsHasTab(s, suffix) {
						stillOpen = true
						break
					}
				}
				if !stillOpen {
					break
				}
				before := len(s.All(formatsTabs))
				s.ClickUntil("close active soak tab", vr.ActiveTab+` [data-vr-tab-action]`, 15*time.Second, func() bool {
					return len(s.All(formatsTabs)) < before
				})
			}
			s.Eventually("all soak tabs closed back to baseline", 20*time.Second, func() bool {
				if len(s.All(formatsTabs)) > baselineTabs {
					return false
				}
				for _, suffix := range soakSuffixes {
					if formatsHasTab(s, suffix) {
						return false
					}
				}
				return true
			})

			afterSample, err := sampleViewRightRSS()
			if err != nil {
				t.Fatalf("cycle %d settled RSS sample: %v", cycle, err)
			}
			records = append(records, soakCycleRecord{
				Cycle:        cycle,
				Phase:        phase,
				PDFHostMiB:   pdfHostMiB,
				PDFTreeMiB:   pdfTreeMiB,
				PDFProcs:     pdfSample.ProcCount,
				AfterHostMiB: soakBytesToMiB(afterSample.HostBytes),
				AfterTreeMiB: soakBytesToMiB(afterSample.TreeBytes),
				AfterProcs:   afterSample.ProcCount,
			})
		}

		firstMeasured := records[1]
		lastMeasured := records[len(records)-1]
		hostGrowth := lastMeasured.AfterHostMiB - firstMeasured.AfterHostMiB
		treeGrowth := lastMeasured.AfterTreeMiB - firstMeasured.AfterTreeMiB
		intervals := float64(measuredCycles - 1)

		report := soakReport{
			GOOS:             runtime.GOOS,
			GOARCH:           runtime.GOARCH,
			MeasuredCycles:   measuredCycles,
			Cycles:           records,
			PeakPDFHostMiB:   peakPDFHost,
			PeakPDFTreeMiB:   peakPDFTree,
			HostGrowthMiB:    hostGrowth,
			TreeGrowthMiB:    treeGrowth,
			HostSlopeMiB:     hostGrowth / intervals,
			TreeSlopeMiB:     treeGrowth / intervals,
			MaxPDFPeakMiB:    maxPDFPeak,
			MaxHostGrowthMiB: maxHostGrowth,
			MaxTreeGrowthMiB: maxTreeGrowth,
		}

		if err := os.MkdirAll(s.Evidence, 0o755); err != nil {
			t.Fatalf("create memory soak evidence dir: %v", err)
		}
		jsonBytes, err := json.MarshalIndent(report, "", "  ")
		if err != nil {
			t.Fatalf("marshal memory soak report: %v", err)
		}
		if err := os.WriteFile(filepath.Join(s.Evidence, "memory-soak.json"), jsonBytes, 0o644); err != nil {
			t.Fatalf("write memory-soak.json: %v", err)
		}
		md := formatSoakMarkdown(report)
		if err := os.WriteFile(filepath.Join(s.Evidence, "memory-soak.md"), []byte(md), 0o644); err != nil {
			t.Fatalf("write memory-soak.md: %v", err)
		}
		t.Logf("\n%s", md)

		if errs := s.PageErrors(); len(errs) > 0 {
			t.Fatalf("uncaught page errors during memory soak: %+v", errs)
		}
		if report.PeakPDFTreeMiB > maxPDFPeak {
			t.Fatalf("50-page PDF peak tree RSS %.1f MiB exceeded ceiling %.1f MiB (#62)", report.PeakPDFTreeMiB, maxPDFPeak)
		}
		if report.HostGrowthMiB > maxHostGrowth {
			t.Fatalf("host RSS grew %.1f MiB (%.2f MiB/cycle) over %d post-warmup cycles, exceeding %.1f MiB",
				report.HostGrowthMiB, report.HostSlopeMiB, measuredCycles, maxHostGrowth)
		}
		if report.TreeGrowthMiB > maxTreeGrowth {
			t.Fatalf("process-tree RSS grew %.1f MiB (%.2f MiB/cycle) over %d post-warmup cycles, exceeding %.1f MiB",
				report.TreeGrowthMiB, report.TreeSlopeMiB, measuredCycles, maxTreeGrowth)
		}
	})
}
