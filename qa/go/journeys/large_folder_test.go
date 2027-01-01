package journeys

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/viewright/qa/go/vr"
)

const (
	largeFolderFiles = 5000
	// The sidebar keeps rows near its visible part only; 6,828 were in the page before that.
	largeFolderMaxRows = 500
	// 2,600 ms before. A ceiling for a busy machine, not a target.
	largeFolderMaxFrameMs = 1500.0
	largeFolderRowPx      = 33
)

type largeFolderReport struct {
	Files        int     `json:"files"`
	OpenMs       int64   `json:"openMs"`
	RowsMounted  int     `json:"rowsMounted"`
	TabClickMs   []int64 `json:"tabClickMs"`
	Freezes      []int64 `json:"freezesMs"`
	TreeMiB      float64 `json:"treeMiB"`
	LongestFrame float64 `json:"longestFrameMs"`
}

// slowFrame is one frame the page took over 50 ms to draw, with the scripts that ran in it.
type slowFrame struct {
	StartTime           float64           `json:"startTime"`
	Duration            float64           `json:"duration"`
	BlockingDuration    float64           `json:"blockingDuration"` // the page was busy; the rest is waiting to be drawn
	RenderStart         float64           `json:"renderStart"`
	StyleAndLayoutStart float64           `json:"styleAndLayoutStart"`
	Scripts             []slowFrameScript `json:"scripts"`
}

type slowFrameScript struct {
	Duration     float64 `json:"duration"`
	ForcedLayout float64 `json:"forcedLayout"`
	Invoker      string  `json:"invoker"`
	Fn           string  `json:"fn"`
	File         string  `json:"file"`
	At           int     `json:"at"`
}

func readSlowFrames(s *vr.Session) []slowFrame {
	s.T.Helper()
	var reply struct {
		LongFrames []slowFrame `json:"longFrames"`
	}
	if err := json.Unmarshal(s.Do("timing", nil), &reply); err != nil {
		s.T.Fatalf("timing reply: %v", err)
	}
	return reply.LongFrames
}

// slowFrames writes the page's slow frames to a file beside the report, so a slow run says which code
// was slow, and gives the longest.
func slowFrames(s *vr.Session, file string) (longest float64) {
	s.T.Helper()
	frames := readSlowFrames(s)
	for _, f := range frames {
		longest = max(longest, f.Duration)
	}
	body, err := json.MarshalIndent(frames, "", " ")
	if err != nil {
		s.T.Fatal(err)
	}
	if err := os.MkdirAll(s.Evidence, 0o755); err != nil {
		s.T.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(s.Evidence, file), body, 0o644); err != nil {
		s.T.Fatal(err)
	}
	return longest
}

// TestBenchmarkLargeFolder opens the last file of a folder of 5,000 with the sidebar showing, then
// clicks between tabs beside that sidebar: the case a Downloads folder makes every day.
func TestBenchmarkLargeFolder(t *testing.T) {
	vr.Run(t, vr.Options{}, func(s *vr.Session) {
		slowFrames(s, "frames-start.json")
		for i := range largeFolderFiles {
			s.Write(fmt.Sprintf("big/file-%04d.md", i), []byte(fmt.Sprintf("# File %d\n", i)))
		}
		last := s.Write("big/zz-last.md", []byte("# The last file\n"))
		other := s.Write("other/beside.md", []byte("# Beside\n"))
		shellExpandSidebar(s)

		report := largeFolderReport{Files: largeFolderFiles + 1}
		from := time.Now()
		s.OpenFile(last)
		s.Eventually("the last file is shown", 60*time.Second, func() bool {
			return strings.Contains(s.TextOf(vr.Workspace), "The last file")
		})
		report.OpenMs = time.Since(from).Milliseconds()
		if _, ok := shellLocate(s, 60*time.Second, shellTreeScope, "data-vr-tree-path", "/big/zz-last.md"); !ok {
			t.Fatal("the sidebar does not list the last file")
		}
		s.OpenFile(other)
		clicks := time.Now().UnixMilli()
		for i := range 6 {
			suffix := []string{"/big/zz-last.md", "/other/beside.md"}[i%2]
			shellSelect(s, "tab "+suffix, shellTabScope, "data-vr-tab-path", suffix)
		}
		report.RowsMounted = s.Count(shellTreeScope)
		report.LongestFrame = slowFrames(s, "frames.json")
		rss, err := sampleViewRightRSS()
		if err != nil {
			t.Fatal(err)
		}
		report.TreeMiB = soakBytesToMiB(rss.TreeBytes)
		for _, e := range s.AppEvents() {
			switch {
			case e.Name == "ui:blocked":
				report.Freezes = append(report.Freezes, e.DurationMs)
			case e.Name == "pane:active:paint" && e.At >= clicks && e.DurationMs > 0:
				report.TabClickMs = append(report.TabClickMs, e.DurationMs)
			}
		}
		raw, err := json.MarshalIndent(report, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(s.Evidence, "large-folder.json"), raw, 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("\n%s", raw)

		// Rows left out must come back where the sidebar is scrolled to, at the right height.
		row, ok := shellLocate(s, 10*time.Second, shellTreeScope, "data-vr-tree-path", "/big/zz-last.md")
		s.Require(ok, "the open file's row stays in the page")
		x, y := s.Point(row)
		s.Wheel(x, y, 0, -largeFolderRowPx*largeFolderFiles/2)
		if _, ok := shellLocate(s, 10*time.Second, shellTreeScope, "data-vr-tree-path", "/big/file-2500.md"); !ok {
			t.Fatal("scrolled half-way up the folder, the sidebar does not show the middle file")
		}
		s.Require(report.RowsMounted <= largeFolderMaxRows, "%d sidebar rows in the page, ceiling %d", report.RowsMounted, largeFolderMaxRows)
		s.Require(report.LongestFrame <= largeFolderMaxFrameMs, "longest freeze %.0f ms, ceiling %.0f ms", report.LongestFrame, largeFolderMaxFrameMs)
	})
}
