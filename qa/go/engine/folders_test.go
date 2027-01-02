package engine

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"
)

const grantedOnShare = `\\server\share\docs\a.md`

type entry struct {
	Name, Path, Kind string
	Size             *int64
}

type listing struct {
	Entries   []entry
	Truncated bool
}

func (l listing) names() (names []string) {
	for _, e := range l.Entries {
		names = append(names, e.Name)
	}
	return names
}

// open starts an engine with a new workspace store.
func open(t *testing.T) *app {
	t.Helper()
	a := start(t)
	a.ask("store.open", args{"path": filepath.Join(folder(t), "w.db")})
	return a
}

// linkFolder links a folder without needing a special right.
func linkFolder(t *testing.T, target, link string) {
	t.Helper()
	if runtime.GOOS != "windows" {
		if err := os.Symlink(target, link); err != nil {
			t.Fatal(err)
		}
		return
	}
	if out, err := exec.Command("cmd", "/C", "mklink", "/J", link, target).CombinedOutput(); err != nil {
		t.Fatalf("mklink /J: %v: %s", err, out)
	}
}

func TestPinnedNetworkFolderOpensWhatIsBelowItAndUnpinsByText(t *testing.T) {
	a := open(t)
	a.refuses("library.pin_folder", args{"path": `\\gone\share\docs`}, denied)
	a.ask("store.pin_folder", args{"path": `\\gone\share\docs`})
	a.ask("explorer.folder_is_open", args{"path": `\\gone\share\docs\sub`})
	a.refuses("explorer.folder_is_open", args{"path": `\\gone\share\docs2`}, denied)
	equal(t, "still pinned", answer[bool](a, "library.pin_folder", args{"path": "//gone/share/docs/"}), false)
	a.refuses("explorer.folder_is_open", args{"path": `\\gone\share\docs\sub`}, denied)
}

type found struct {
	Hits []struct {
		Path    string
		Matches []struct {
			Line, Start, End int
			Text             string
		}
	}
	End string
}

func query(root, text string) args {
	return args{"request": args{"root": root, "query": text}}
}

func TestSearchOfAnUnopenedNetworkFolderIsRefusedBeforeTheDisk(t *testing.T) {
	open(t).refuses("search.run", query(`\\evil\share`, "x"), denied)
}

func TestLocalFolderIsSearched(t *testing.T) {
	a, root := open(t), folder(t)
	write(t, "one needle", root, "a.md")
	write(t, "nothing", root, "b.md")
	got := answer[found](a, "search.run", query(root, "needle"))
	if len(got.Hits) != 1 || filepath.Base(got.Hits[0].Path) != "a.md" {
		t.Errorf("hits: %+v", got.Hits)
	}
	equal(t, "end", got.End, "complete")
}

func TestUnopenedNetworkFileIsNotReadableAndNotAskedFor(t *testing.T) {
	a := start(t)
	a.ask("path.grant_by_text", args{"path": grantedOnShare})
	why := a.refuses("path.readable", args{"path": `\\evil\share\a.md`}, denied)
	if !strings.Contains(why.Message, "not authorized") {
		t.Errorf("message: %s", why.Message)
	}
}

func TestFolderSwappedForALinkOpensAsTheFileItLeadsTo(t *testing.T) {
	a, root := open(t), folder(t)
	listed := write(t, "text", root, "listed", "sub", "a.md")
	outside := write(t, "text", root, "outside", "a.md")
	equal(t, "before", answer[string](a, "explorer.open", args{"path": listed}), listed)
	if err := os.RemoveAll(filepath.Dir(listed)); err != nil {
		t.Fatal(err)
	}
	linkFolder(t, filepath.Dir(outside), filepath.Dir(listed))
	// The grant names the file really opened, never the listed path that now leads elsewhere.
	equal(t, "after", answer[string](a, "explorer.open", args{"path": listed}), outside)
}

func TestUnopenedNetworkPathsAreRefusedBeforeTheDisk(t *testing.T) {
	a := open(t)
	a.ask("path.grant_by_text", args{"path": grantedOnShare})
	for _, dir := range []string{
		`\\evil\share`,
		"//evil/share",
		`\/evil/share`,
		`/\evil\share`,
		`\\?\UNC\evil\share`,
		"//?/UNC/evil/share",
		"//?/C:/../UNC/evil/share",
		`\\?\::{208D2C60-3AEA-1069-A2D7-08002B30309D}\\\evil\share`,
		`\??\UNC\evil\share`,
		`\\.\pipe\x`,
		`\\server\share\docs2`,
		`\\server\share\docs\sub`,
		`\\server\share\docs\..`,
		`\\server\share\docs\.. \docs`,
		`\\`,
	} {
		file := dir + `\b.md`
		a.refuses("explorer.list", args{"path": dir}, denied)
		a.refuses("explorer.watch", args{"path": dir}, denied)
		a.refuses("explorer.open", args{"path": file}, denied)
		a.refuses("explorer.reveal", args{"path": file}, denied)
		// A folder that is not open is stopped by its text alone: no real path was looked up.
		list(t, "stopped", answer[[]string](a, "explorer.unwatch", args{"path": dir}), dir)
	}
	list(t, "watches started", answer[[]string](a, "explorer.watched", nil))
}

func TestFoldersOfAGrantedNetworkFileAreOpen(t *testing.T) {
	a := open(t)
	a.ask("path.grant_by_text", args{"path": grantedOnShare})
	for _, dir := range []string{
		`\\server\share\docs`, "//server/share/docs/", `\\?\UNC\server\share\docs`, `\\server\share`,
	} {
		a.ask("explorer.folder_is_open", args{"path": dir})
	}
	for _, item := range []string{grantedOnShare, `\\server\share\docs\b.md`, `\\server\share\other.md`} {
		a.ask("explorer.item_is_open", args{"path": item})
	}
}

func TestUsersOwnFoldersOnAShareAreOpenWithWhatTheyHold(t *testing.T) {
	a := start(t)
	for path, want := range map[string]bool{
		"//files/home/ann/Documents":         true,
		`\\files\home\ann\Documents\2026\q3`: true,
		`\\files\home\ann`:                   false,
		`\\files\home\ann\Documents2`:        false,
	} {
		got := answer[bool](a, "explorer.within", args{"folders": []string{`\\files\home\ann\Documents`}, "path": path})
		equal(t, path, got, want)
	}
}

func TestMappedDriveKeepsItsLetter(t *testing.T) {
	a := start(t)
	spelled := func(dir, name, real string) string {
		return answer[string](a, "explorer.entry_path", args{"dir": dir, "name": name, "real": real})
	}
	hit := func(asked, real string) string {
		return answer[string](a, "search.hit_path",
			args{"asked": asked, "root": "/share", "hit": "/share/sub/a.md", "real": real})
	}
	share, file := `\\server\share\sub`, `\\server\share\sub\a.md`
	if got := spelled("Z:", "sub", share); !strings.HasPrefix(got, "Z:") || !strings.HasSuffix(got, "sub") {
		t.Errorf("a listed entry: %s", got)
	}
	equal(t, "on the share itself", spelled(`\\server\share`, "sub", share), share)
	equal(t, "on this computer", spelled("/tmp", "sub", "/tmp/sub"), "/tmp/sub")
	if got := hit("Z:", file); !strings.HasPrefix(got, "Z:") || !strings.HasSuffix(got, "a.md") {
		t.Errorf("a search hit: %s", got)
	}
	equal(t, "a hit on the share itself", hit(`\\server\share`, file), file)
	equal(t, "a hit on this computer", hit("/share", "/share/sub/a.md"), "/share/sub/a.md")
}

func TestLocalFolderListsFoldersThenFilesWithTheirKind(t *testing.T) {
	a, root := open(t), folder(t)
	write(t, "x", root, "a.md")
	write(t, "x", root, "b.bin")
	if err := os.Mkdir(filepath.Join(root, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	var rows []string
	for _, e := range answer[listing](a, "explorer.list", args{"path": root}).Entries {
		rows = append(rows, e.Name+" "+e.Kind)
	}
	list(t, "listing", rows, "sub dir", "a.md md", "b.bin other")
}

func TestLinksThatLeaveTheFolderAreNotListed(t *testing.T) {
	a, root := open(t), folder(t)
	listed, outside := filepath.Join(root, "listed"), filepath.Join(root, "outside")
	write(t, "ok", listed, "legit.md")
	secret := write(t, "secret", outside, "secret.md")
	if err := os.Mkdir(filepath.Join(listed, "real"), 0o755); err != nil {
		t.Fatal(err)
	}
	linkFolder(t, outside, filepath.Join(listed, "escape"))
	linkFolder(t, root, filepath.Join(listed, "above"))
	linkFolder(t, listed, filepath.Join(listed, "itself"))
	linkFolder(t, filepath.Join(listed, "real"), filepath.Join(listed, "inside"))
	if runtime.GOOS != "windows" { // a link to a file needs a special right on Windows
		if err := os.Symlink(secret, filepath.Join(listed, "alias.md")); err != nil {
			t.Fatal(err)
		}
	}
	got := answer[listing](a, "explorer.list", args{"path": listed})
	list(t, "listing", got.names(), "inside", "real", "legit.md")
}

func TestListedEntryCarriesItsRealPathAndSize(t *testing.T) {
	a, root := open(t), folder(t)
	write(t, "four", root, "Mixed Case.md")
	if err := os.Mkdir(filepath.Join(root, "Sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	// Asked for in another case where the disk ignores case: the entries keep the disk's own.
	asked := root
	if runtime.GOOS == "windows" {
		asked = strings.ToUpper(root)
	}
	got := answer[listing](a, "explorer.list", args{"path": asked}).Entries
	if len(got) != 2 {
		t.Fatalf("entries: %+v", got)
	}
	equal(t, "folder", got[0].Path, filepath.Join(root, "Sub"))
	equal(t, "kinds", got[0].Kind+" "+got[1].Kind, "dir md")
	equal(t, "folder has no size", got[0].Size == nil, true)
	equal(t, "file", got[1].Path, filepath.Join(root, "Mixed Case.md"))
	if got[1].Size == nil || *got[1].Size != 4 {
		t.Errorf("size of the file: %v", got[1].Size)
	}
}

// The two names are two files where the disk tells case apart, and one where it does not.
func TestNamesThatDifferOnlyByCaseAreListedAsTheDiskHoldsThem(t *testing.T) {
	a, root := open(t), folder(t)
	write(t, "a", root, "note.md")
	write(t, "b", root, "NOTE.md")
	held, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}
	names := answer[listing](a, "explorer.list", args{"path": root}).names()
	equal(t, "different names", len(slices.Compact(names)), len(held))
}

func TestFolderWatchReportsAChangeAndStopsByTheShownPath(t *testing.T) {
	a, root := open(t), folder(t)
	changes := func(wait time.Duration) []string {
		for end := time.Now().Add(wait); ; time.Sleep(50 * time.Millisecond) {
			if got := answer[[]string](a, "explorer.changes", nil); len(got) > 0 || time.Now().After(end) {
				return got
			}
		}
	}
	a.ask("explorer.watch", args{"path": root})
	write(t, "x", root, "first.md")
	if got := changes(15 * time.Second); len(got) == 0 || got[0] != root {
		t.Fatalf("a watched folder reported %q, want %q", got, root)
	}
	changes(2 * time.Second) // what is still on its way
	a.ask("explorer.unwatch_shown", args{"path": root})
	write(t, "x", root, "second.md")
	if got := changes(3 * time.Second); len(got) != 0 {
		t.Errorf("a stopped watch reported %q", got)
	}
}

func TestTextContainmentAcceptsBelowAndRefusesClimbing(t *testing.T) {
	a := start(t)
	below := func(path string) *string {
		return answer[*string](a, "text.below", args{"root": `\\server\share\docs`, "path": path})
	}
	for _, path := range []string{
		`\\server\share\docs\sub\x.md`, "//server/share/docs/sub/x.md", `\\?\UNC\server\share\docs\sub\x.md`,
	} {
		if got := below(path); got == nil || *got != "sub/x.md" {
			t.Errorf("%s: %v", path, got)
		}
	}
	for _, path := range []string{`\\server\share\docs\..\x.md`, `\\server\share\docs2\x.md`, `\\server\share\docs`} {
		if got := below(path); got != nil {
			t.Errorf("%s: %s", path, *got)
		}
	}
}

func TestNaturalOrderComparesNumbersByValue(t *testing.T) {
	a := start(t)
	for _, c := range []struct {
		a, b string
		want int
	}{{"img2", "img10", -1}, {"IMG2", "img2", 0}, {"a", "a1", -1}} {
		equal(t, c.a+" and "+c.b, answer[int](a, "text.order", args{"a": c.a, "b": c.b}), c.want)
	}
}

func TestDenseLineIsSearchedWithBoundedWorkAndStops(t *testing.T) {
	a := start(t)
	file := write(t, strings.Repeat("a", 8<<20), folder(t), "dense.txt")
	type scan struct {
		End, BrokenOff string
		Visited, Taken int
	}
	for _, kind := range []args{
		{"root": "", "query": "a", "matchCase": true},
		{"root": "", "query": "a"},
		{"root": "", "query": "a", "pattern": true},
	} {
		got := answer[scan](a, "search.scan_file", args{"path": file, "request": kind, "budget": 5})
		equal(t, "a budget of five", got, scan{"limit", "limit", 6, 5})
	}
	stopped := answer[scan](a, "search.scan_file",
		args{"path": file, "request": args{"root": "", "query": "a"}, "stop_after": 2})
	equal(t, "end", stopped.End, "cancelled")
	// Of 8,388,608 matches. The app looks at the stop sign at least every 4,096.
	if stopped.Visited > 4098 {
		t.Errorf("%d matches visited after the stop", stopped.Visited)
	}
}

func TestShownLineIsCutAt240CharactersAroundTheMatch(t *testing.T) {
	a := open(t)
	for _, c := range []struct {
		name, line, query string
		pattern           bool
		start, end        int
		text              string
	}{
		{"a 256 letter text", strings.Repeat("α", 80) + strings.Repeat("é", 256) + strings.Repeat("β", 80),
			strings.Repeat("é", 256), false, 0, 240, strings.Repeat("é", 240)},
		{"a 1000 letter pattern", strings.Repeat("中", 80) + strings.Repeat("🎉", 1000) + strings.Repeat("文", 80),
			"🎉+", true, 0, 240, strings.Repeat("🎉", 240)},
		// 200 letters leave room for 40 of the 60 that lead in.
		{"a 200 letter text", strings.Repeat("α", 80) + strings.Repeat("é", 200) + strings.Repeat("β", 80),
			strings.Repeat("é", 200), false, 40, 240, strings.Repeat("α", 40) + strings.Repeat("é", 200)},
	} {
		root := folder(t)
		write(t, c.line, root, "a.txt")
		got := answer[found](a, "search.run", args{"request": args{
			"root": root, "query": c.query, "matchCase": true, "pattern": c.pattern}})
		if len(got.Hits) != 1 || len(got.Hits[0].Matches) != 1 {
			t.Fatalf("%s: %+v", c.name, got)
		}
		equal(t, c.name+", end of the search", got.End, "complete")
		m := got.Hits[0].Matches[0]
		equal(t, c.name+", start", m.Start, c.start)
		equal(t, c.name+", end", m.End, c.end)
		equal(t, c.name+", text", m.Text, c.text)
	}
}

func TestRecentLimitStaysBetweenOneAndFifty(t *testing.T) {
	a := start(t)
	for _, c := range []struct {
		asked any
		want  int
	}{{nil, 20}, {0, 1}, {500, 50}} {
		equal(t, "limit", answer[int](a, "library.recent_limit", args{"limit": c.asked}), c.want)
	}
}

func TestRecentListKeepsAtMost200(t *testing.T) {
	a := open(t)
	var paths []string
	for n := range 201 {
		paths = append(paths, filepath.Join("/docs", string(rune('a'+n%26))+strings.Repeat("x", n)+".md"))
	}
	a.ask("store.save_views", args{"paths": paths})
	if got := len(answer[[]any](a, "store.list_recent", args{"limit": 1000})); got == 0 || got > 200 {
		t.Errorf("%d recent files", got)
	}
}

func TestUnreadableStoreIsMovedAsideWholeAndReplacedOnDisk(t *testing.T) {
	a, file := start(t), filepath.Join(folder(t), "workspace.db")
	garbage, log := strings.Repeat("Z", 4096), "stale wal bytes that must be kept"
	write(t, garbage, file)
	write(t, log, file+"-wal")
	got := answer[*struct {
		InMemory bool
		MovedTo  string
	}](a, "store.open", args{"path": file})
	if got == nil || got.InMemory || !strings.HasPrefix(filepath.Base(got.MovedTo), "workspace.db.corrupt-") {
		t.Fatalf("the report: %+v", got)
	}
	equal(t, "the store kept aside", read(t, got.MovedTo) == garbage, true)
	equal(t, "its log kept aside", read(t, got.MovedTo+"-wal"), log)
	a.ask("store.record_recent", args{"path": "/doc.txt"})
	equal(t, "recent files", len(answer[[]any](a, "store.list_recent", args{"limit": 10})), 1)
	if info, err := os.Stat(file); err != nil || info.IsDir() {
		t.Errorf("the new store is not a file: %v", err)
	}
}

func TestStoreThatCannotBeOpenedIsAnErrorAndStaysUntouched(t *testing.T) {
	blocking := filepath.Join(folder(t), "workspace.db")
	if err := os.Mkdir(blocking, 0o755); err != nil {
		t.Fatal(err)
	}
	start(t).refuses("store.open", args{"path": blocking}, "store")
	if info, err := os.Stat(blocking); err != nil || !info.IsDir() {
		t.Errorf("the blocking folder was touched: %v", err)
	}
}

// A reader that holds the log keeps the purge from emptying it, and the purge says so. It waits 5 s.
func TestPurgeSaysWhenPathsMayRemain(t *testing.T) {
	a, file := start(t), filepath.Join(folder(t), "workspace.db")
	if got := answer[any](a, "store.open", args{"path": file}); got != nil {
		t.Fatalf("a new store was reported as damaged: %v", got)
	}
	a.ask("store.record_recent", args{"path": "/secret/doc.txt"})
	a.ask("store.hold_reader", args{"path": file})
	if why := a.refuses("store.purge", nil, "store"); !strings.Contains(why.Message, "purge incomplete") {
		t.Errorf("message: %s", why.Message)
	}
	a.ask("store.release_reader", nil)
	a.ask("store.purge", nil)
}
