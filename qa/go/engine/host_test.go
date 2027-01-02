package engine

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestLinksFromAPageLeaveForTheSystemOrAreBlocked(t *testing.T) {
	a := start(t)
	const broker = "https://open.viewright.invalid/"
	for url, want := range map[string]string{
		broker + "?target=https%3A%2F%2Fexample.com%2Fa": `{"external":"https://example.com/a"}`,
		broker + "?target=mailto%3Aa%40example.com":      `{"external":"mailto:a@example.com"}`,
		broker + "?target=javascript%3Aalert(1)":         `"block"`,
		broker + "?target=file%3A%2F%2F%2Fc%3A%2Fx":      `"block"`,
		broker: `"block"`,
		"http://viewright-preview.localhost/token": `"allow"`,
		"http://tauri.localhost/index.html":        `"allow"`,
		"tauri://localhost/index.html":             `"allow"`,
		"https://example.com/page":                 `{"external":"https://example.com/page"}`,
		"file:///c:/secret.txt":                    `"block"`,
		"javascript:alert(1)":                      `"block"`,
	} {
		equal(t, url, string(answer[json.RawMessage](a, "link.decide", args{"url": url})), want)
	}
}

// The main window ships no inline script, and every preview is served under its own policy, so the app's
// own policy never needs 'unsafe-inline' for scripts.
func TestMainWindowRunsOnlyItsOwnScriptsAndCanFramePreviews(t *testing.T) {
	var conf struct {
		App struct {
			Security struct {
				CSP  string
				Kept []string `json:"dangerousDisableAssetCspModification"`
			}
		}
	}
	if err := json.Unmarshal([]byte(source(t, "src-tauri/tauri.conf.json")), &conf); err != nil {
		t.Fatal(err)
	}
	security := conf.App.Security
	directive := func(name string) []string {
		for _, part := range strings.Split(security.CSP, ";") {
			if words := strings.Fields(part); len(words) > 0 && words[0] == name {
				return words[1:]
			}
		}
		return nil
	}
	list(t, "script-src", directive("script-src"), "'self'", "'wasm-unsafe-eval'")
	for name, word := range map[string]string{"style-src": "'unsafe-inline'", "frame-src": "viewright-preview:"} {
		if !slices.Contains(directive(name), word) {
			t.Errorf("%s lacks %s: %q", name, word, directive(name))
		}
	}
	if !slices.Contains(directive("frame-src"), "http://viewright-preview.localhost") {
		t.Errorf("frame-src: %q", directive("frame-src"))
	}
	// Tauri must not rewrite these two: a nonce would switch 'unsafe-inline' off for styles.
	for _, name := range []string{"script-src", "style-src"} {
		if !slices.Contains(security.Kept, name) {
			t.Errorf("Tauri may rewrite %s", name)
		}
	}
}

func TestPreviewsAreServedUnderTheSharedPolicies(t *testing.T) {
	got := answer[struct {
		Kinds                                                                    []string
		InteractiveKind, MdxKind, Interactive, InteractivePreset, Mdx, MdxPreset string
	}](start(t), "preview.store", nil)
	list(t, "kinds", got.Kinds, got.InteractiveKind, got.MdxKind)
	equal(t, "MDX policy", got.Mdx, got.MdxPreset)
	equal(t, "web page policy", got.Interactive, got.InteractivePreset)
	if got.Mdx == "" || got.Interactive == "" {
		t.Error("a preview has no policy")
	}
}

func TestOnlyTheMainWindowMayRegisterAPreview(t *testing.T) {
	a := start(t)
	type trust struct {
		Trusted, Register, Revoke bool
		PageToolsWindow           string
	}
	trusts := func(window string) trust { return answer[trust](a, "preview.trust", args{"window": window}) }
	main := trusts("main")
	equal(t, "main", main.Trusted && main.Register && main.Revoke, true)
	for _, other := range []string{"print-preview", main.PageToolsWindow} {
		equal(t, other, trusts(other).Trusted, false)
	}
}

func TestSavedScriptTabsAreForgotten(t *testing.T) {
	a := open(t)
	type tabs = [][2]any
	for name, c := range map[string]struct{ saved, want tabs }{
		"a script tab goes and the last document left opens": {
			tabs{{"a.md", false}, {"b.html", false}, {"run.cmd", true}}, tabs{{"a.md", false}, {"b.html", true}}},
		"the open document stays open and the order is kept": {
			tabs{{"a.md", true}, {"run.cmd", false}, {"b.pdf", false}}, tabs{{"a.md", true}, {"b.pdf", false}}},
		"script tabs alone leave nothing": {tabs{{"run.cmd", true}}, tabs{}},
	} {
		got := answer[tabs](a, "tabs.forget_unopenable", args{"tabs": c.saved})
		if !slices.Equal(got, c.want) {
			t.Errorf("%s: %v", name, got)
		}
	}
}

// What the app reads for a user who comes from an older ViewRight, which kept the terms in its settings.
func TestTermsAcceptedInAnOlderVersionAreKeptOnlyForTheShippedOnes(t *testing.T) {
	a := start(t)
	shipped := answer[struct{ Version, Hash string }](a, "terms.shipped", nil)
	const at = "2026-07-20T10:11:12.345Z"
	older := func(version, hash string, at, basis any) args {
		return args{"legalAcceptanceVersion": version, "legalMaterialSha256": hash,
			"legalAcceptedAt": at, "legalEligibilityBasis": basis}
	}
	type record struct{ Version, DocumentsHash, AcceptedAt, EligibilityBasis string }
	readBack := func(name string, settings args) *record {
		receipt := filepath.Join(folder(t), "legal-receipt.json")
		with := args{"receipt": receipt, "older": settings}
		type reads struct{ First, Again *record }
		now, later := answer[reads](a, "terms.read", with), answer[reads](a, "terms.read", with)
		first := now.First
		for _, again := range []*record{now.Again, later.First} {
			if (first == nil) != (again == nil) || first != nil && *first != *again {
				t.Errorf("%s: read as %v, then as %v", name, first, again)
			}
		}
		if _, err := os.Stat(receipt); (err == nil) != (first != nil) {
			t.Errorf("%s: a receipt is written only for an acceptance that counts (%v)", name, err)
		}
		return first
	}
	kept := readBack("current", older(shipped.Version, shipped.Hash, at, "individual"))
	if kept == nil || *kept != (record{shipped.Version, shipped.Hash, at, "individual"}) {
		t.Errorf("the user is asked again: %v", kept)
	}
	for name, settings := range map[string]args{
		"another version": older("viewright-2026-01-01-v1", shipped.Hash, at, "individual"),
		"other documents": older(shipped.Version, "0000", at, "individual"),
		"no basis":        older(shipped.Version, shipped.Hash, at, nil),
		"a date alone":    older(shipped.Version, shipped.Hash, "2026-07-20", "individual"),
	} {
		if got := readBack(name, settings); got != nil {
			t.Errorf("%s: counted as %v", name, *got)
		}
	}
}

func TestEveryFormatHasAFileType(t *testing.T) {
	type group struct {
		ID               string
		Extensions, Utis []string
		Windows          *string
	}
	groups := map[string]group{}
	var ids []string
	for _, g := range answer[[]group](start(t), "types.spec", nil) {
		groups[g.ID], ids = g, append(ids, g.ID)
		if g.Windows == nil || len(g.Extensions) == 0 {
			t.Errorf("%s: no Windows type or no extension", g.ID)
		}
	}
	slices.Sort(ids)
	list(t, "formats", ids, "docx", "html", "image", "md", "mdx", "pdf", "txt")
	list(t, "Markdown types", groups["md"].Utis, "net.daringfireball.markdown", "io.typora.markdown")
	list(t, "MDX types", groups["mdx"].Utis, "app.viewright.mdx")
	if !slices.Contains(groups["md"].Extensions, "md") {
		t.Errorf("Markdown extensions: %q", groups["md"].Extensions)
	}
}

func TestMenuShowsTheKeysThePageHandles(t *testing.T) {
	got := answer[struct{ Reopen, Sidebar, Replace *string }](start(t), "menu.keys", nil)
	if got.Reopen == nil || *got.Reopen != "CmdOrCtrl+Shift+T" {
		t.Errorf("reopen: %v", got.Reopen)
	}
	if got.Sidebar == nil || *got.Sidebar != `CmdOrCtrl+\` {
		t.Errorf("sidebar: %v", got.Sidebar)
	}
	if got.Replace != nil {
		t.Errorf("replace has no key of its own, got %s", *got.Replace)
	}
}

func TestDocumentThatOpensAlsoStreams(t *testing.T) {
	a := start(t)
	for file, want := range map[string]int64{"scan.png": 200 << 20, "book.pdf": 8 << 30, "letter.docx": 150 << 20} {
		equal(t, file, answer[int64](a, "stream.limit", args{"path": file}), want)
	}
}

func TestPdfThatIsNotOpenIsNamedAsNotReadable(t *testing.T) {
	start(t).refuses("pdf.readable", args{"path": "/nonexistent/ungranted.pdf"}, "file_not_readable")
}

func TestMarkerFileDecidesTheSiteFolder(t *testing.T) {
	a, root := start(t), folder(t)
	document := write(t, "x", root, "pages", "a.html")
	pages := filepath.Dir(document)
	infer := func(want string, marked bool) {
		t.Helper()
		got := answer[struct {
			Root   string
			Marker bool
		}](a, "site.infer", args{"document": document})
		equal(t, "site", strings.TrimPrefix(got.Root, `\\?\`), want)
		equal(t, "marker found", got.Marker, marked)
	}
	infer(pages, false)
	write(t, "", root, ".viewright-site-root")
	infer(root, true)
	// The nearest marker wins, also in the document's own folder.
	write(t, "", pages, ".viewright-site-root")
	infer(pages, true)
}

func TestChosenSiteFolderMustHoldTheOpenDocument(t *testing.T) {
	a, root := start(t), folder(t)
	document := write(t, "x", root, "site", "a.html")
	site := filepath.Dir(document)
	if err := os.Mkdir(filepath.Join(root, "other"), 0o755); err != nil {
		t.Fatal(err)
	}
	choose := func(folder string) args { return args{"document": document, "folder": folder} }
	a.refuses("site.choose", choose(site)) // a document that is not open grants nothing
	a.ask("path.grant", args{"path": document})
	for _, chosen := range []string{site, root} {
		equal(t, "site", answer[struct{ Root string }](a, "site.choose", choose(chosen)).Root, chosen)
	}
	for _, refused := range []string{filepath.Join(root, "other"), document, filepath.Join(site, "missing"), "/"} {
		a.refuses("site.choose", choose(refused))
	}
}

func TestNetworkPathsThePageNamesAreRefusedBeforeTheDisk(t *testing.T) {
	a := start(t)
	for _, path := range []string{`\\server\share\a.html`, "//server/share/a.html"} {
		a.refuses("site.document", args{"path": path}, denied)
		a.refuses("path.regrant_saved", args{"path": path}, denied)
	}
}

// The native side refuses a key it does not list, so a setting missing from the list is never saved.
func TestSettingsKeysMatchThePage(t *testing.T) {
	_, block, ok := strings.Cut(source(t, "node_modules/@rightkit/document-core/dist/settings/settings.js"), "const DEFAULTS = {")
	block, _, closed := strings.Cut(block, "\n};")
	if !ok || !closed {
		t.Fatal("no DEFAULTS block in settings.js")
	}
	key := regexp.MustCompile(`^([A-Za-z0-9]+):`)
	var declared []string
	for line := range strings.Lines(block) {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "//") {
			continue
		}
		name := key.FindStringSubmatch(line)
		if name == nil {
			t.Fatalf("a line of DEFAULTS this test cannot read: %s", line)
		}
		declared = append(declared, name[1])
	}
	listed := answer[[]string](start(t), "settings.keys", nil)
	slices.Sort(declared)
	slices.Sort(listed)
	list(t, "keys", listed, declared...)
}

func TestPublishedCommandListNamesEveryCommand(t *testing.T) {
	commands := regexp.MustCompile(`#\[tauri::command[^\]]*\](?:\s*#\[[^\]]*\])*\s*pub(?:\([a-z]+\))? (?:async )?fn (\w+)`)
	files, err := filepath.Glob(filepath.Join("..", "..", "..", "src-tauri", "document-workspace", "src", "tauri_host", "*.rs"))
	if err != nil || len(files) == 0 {
		t.Fatalf("no command sources: %v", err)
	}
	var found, listed []string
	marks := 0
	for _, file := range files {
		text := read(t, file)
		marks += strings.Count(text, "#[tauri::command")
		for _, m := range commands.FindAllStringSubmatch(text, -1) {
			found = append(found, m[1])
		}
	}
	equal(t, "commands this test can read", len(found), marks)
	for _, m := range regexp.MustCompile(`"(\w+)"`).FindAllStringSubmatch(source(t, "src-tauri/document-workspace/src/command_list.rs"), -1) {
		listed = append(listed, m[1])
	}
	slices.Sort(found)
	slices.Sort(listed)
	list(t, "commands", listed, found...)
}

// right-ctl refuses a command with one of these words in its name.
func TestTestEntryRegistersEachCommandOnceUnderAnAllowedName(t *testing.T) {
	text := source(t, "src-tauri/viewright-dev/src/main.rs")
	names := map[string]string{}
	for _, m := range regexp.MustCompile(`const (CMD_\w+): &str = "([^"]+)";`).FindAllStringSubmatch(text, -1) {
		names[m[1]] = m[2]
	}
	seen := map[string]bool{}
	registered := regexp.MustCompile(`\.product_command\((\w+),`).FindAllStringSubmatch(text, -1)
	for _, m := range registered {
		name := names[m[1]]
		if name == "" || seen[name] {
			t.Errorf("%s: no name, or named twice", m[1])
		}
		seen[name] = true
		for _, word := range []string{"paste", "clipboard", "eval", "exec", "shell", "script"} {
			if strings.Contains(strings.ToLower(name), word) {
				t.Errorf("right-ctl refuses %s: it holds %q", name, word)
			}
		}
	}
	equal(t, "commands registered", len(registered), len(names))
	equal(t, "open is registered", seen["open"], true)
}

func cli(t *testing.T, with ...string) (int, string) {
	t.Helper()
	cmd := exec.Command(program(t, cliEnv), with...)
	out, err := cmd.Output()
	if exit := new(exec.ExitError); err != nil && !asExit(err, &exit) {
		t.Fatal(err)
	}
	return cmd.ProcessState.ExitCode(), string(out)
}

func asExit(err error, exit **exec.ExitError) bool {
	found, ok := err.(*exec.ExitError)
	*exit = found
	return ok
}

// Other programs read this output, so it is pinned to the byte.
func TestCommandLineToolPrintsThePublishedContract(t *testing.T) {
	var pkg struct{ Version string }
	if err := json.Unmarshal([]byte(source(t, "package.json")), &pkg); err != nil {
		t.Fatal(err)
	}
	golden := strings.TrimSpace(source(t, "src-tauri/cli/src/contract.golden.txt"))
	code, out := cli(t, "contract", "--json")
	equal(t, "exit", code, 0)
	equal(t, "contract", out, strings.ReplaceAll(golden, "{version}", pkg.Version))
}

func TestCommandLineToolDescribesAFileAndRefusesWhatIsNotOne(t *testing.T) {
	root := folder(t)
	file := write(t, "text", root, "a.md")
	code, out := cli(t, "info", file)
	var info struct {
		Size  int
		Error struct{ Code string }
	}
	if err := json.Unmarshal([]byte(out), &info); err != nil {
		t.Fatalf("%v in %s", err, out)
	}
	equal(t, "exit", code, 0)
	equal(t, "size", info.Size, 4)
	for _, with := range [][]string{{"info", root}, {"info"}, {"erase", file}} {
		code, out := cli(t, with...)
		var refused struct{ Error struct{ Code string } }
		if err := json.Unmarshal([]byte(out), &refused); err != nil || code != 2 || refused.Error.Code == "" {
			t.Errorf("%q: exit %d and %q (%v), want 2 and a code", with, code, out, err)
		}
	}
	code, out = cli(t, "info", "/no/such/file.md")
	if err := json.Unmarshal([]byte(out), &info); err != nil {
		t.Fatalf("%v in %s", err, out)
	}
	equal(t, "exit for a missing file", code, 2)
	equal(t, "code for a missing file", info.Error.Code, "not_found")
}

// exif is a JPEG that holds only camera details: exposure as a fraction, and the date as cameras write it.
func exif(numerator, denominator uint32, date string) string {
	var tiff bytes.Buffer
	put := func(values ...any) {
		for _, v := range values {
			binary.Write(&tiff, binary.LittleEndian, v)
		}
	}
	const sub = 8 + 2 + 12 + 4
	const data = sub + 2 + 2*12 + 4
	put([]byte("II"), uint16(42), uint32(8))
	put(uint16(1), uint16(0x8769), uint16(4), uint32(1), uint32(sub), uint32(0))
	put(uint16(2))
	put(uint16(0x829A), uint16(5), uint32(1), uint32(data))
	put(uint16(0x9003), uint16(2), uint32(len(date)+1), uint32(data+8))
	put(uint32(0), numerator, denominator, []byte(date), byte(0))
	var jpeg bytes.Buffer
	body := append([]byte("Exif\x00\x00"), tiff.Bytes()...)
	jpeg.Write([]byte{0xFF, 0xD8, 0xFF, 0xE1})
	binary.Write(&jpeg, binary.BigEndian, uint16(len(body)+2))
	jpeg.Write(body)
	jpeg.Write([]byte{0xFF, 0xD9})
	return jpeg.String()
}

type camera struct {
	Camera struct {
		Exposure   *string
		CapturedAt *string `json:"captured_at"`
	}
}

func TestCameraDetailsShowExposureAndDate(t *testing.T) {
	a := start(t)
	for want, fraction := range map[string][2]uint32{"1/125 s": {1, 125}, "2.0 s": {2, 1}} {
		file := write(t, exif(fraction[0], fraction[1], "2024:05:06 07:08:09"), folder(t), "a.jpg")
		got := answer[camera](a, "image.camera", args{"path": file}).Camera
		if got.Exposure == nil || *got.Exposure != want {
			t.Errorf("exposure: %v, want %s", got.Exposure, want)
		}
		if got.CapturedAt == nil || *got.CapturedAt != "2024-05-06 07:08:09" {
			t.Errorf("date: %v", got.CapturedAt)
		}
	}
}

func TestBrokenCameraDetailsReadAsNothing(t *testing.T) {
	a := start(t)
	for _, bytes := range []string{"\xFF\xD8\xFF\xE1\xFF\xFF\x00", ""} {
		got := answer[struct {
			Camera map[string]any
			Place  any
		}](a, "image.camera", args{"path": write(t, bytes, folder(t), "a.jpg")})
		equal(t, "details the app reads", len(got.Camera), 8)
		for name, value := range got.Camera {
			equal(t, name, value, nil)
		}
		equal(t, "place", got.Place, nil)
	}
}

func TestPictureFitKeepsItsShapeAndNeverGrows(t *testing.T) {
	a := start(t)
	type size struct{ Width, Height int }
	for _, c := range []struct {
		from size
		edge int
		want size
	}{{size{4000, 2000}, 1000, size{1000, 500}}, {size{300, 200}, 1000, size{300, 200}}, {size{1, 4000}, 100, size{1, 100}}} {
		got := answer[size](a, "image.fit", args{"width": c.from.Width, "height": c.from.Height, "edge": c.edge})
		equal(t, fmt.Sprint(c.from, " in ", c.edge), got, c.want)
	}
}

// A one-pixel grey TIFF: header, nine directory entries, then the pixel.
func TestTiffDecodesToPngThroughTheSystem(t *testing.T) {
	var tiff bytes.Buffer
	tiff.Write([]byte{'I', 'I', 42, 0, 8, 0, 0, 0, 9, 0})
	for _, field := range [][2]uint32{{256, 1}, {257, 1}, {258, 8}, {259, 1}, {262, 1}, {273, 122}, {277, 1}, {278, 1}, {279, 1}} {
		binary.Write(&tiff, binary.LittleEndian, uint16(field[0]))
		binary.Write(&tiff, binary.LittleEndian, uint16(4))
		binary.Write(&tiff, binary.LittleEndian, [2]uint32{1, field[1]})
	}
	tiff.Write([]byte{0, 0, 0, 0, 128})
	type size struct{ Width, Height int }
	got := answer[struct {
		Probed, Size size
		PNG          []int
	}](start(t), "image.decode", args{"path": write(t, tiff.String(), folder(t), "a.tiff"), "edge": 64})
	equal(t, "size read", got.Probed, size{1, 1})
	equal(t, "size decoded", got.Size, size{1, 1})
	picture := make([]byte, len(got.PNG))
	for i, b := range got.PNG {
		picture[i] = byte(b)
	}
	if _, err := png.Decode(bytes.NewReader(picture)); err != nil {
		t.Errorf("not a PNG: %v", err)
	}
}

func TestOnlyPicturesLeaveForAnotherProgram(t *testing.T) {
	a := start(t)
	for _, path := range []string{"/tmp/run.command", "/tmp/App.app", "/tmp/link.lnk", "/tmp/png"} {
		a.refuses("image.edit", args{"path": path})
	}
}

const notLoaded = "Couldn't load remote image"

func TestRemotePictureIsNeverFetchedFromAPrivateAddress(t *testing.T) {
	a := start(t)
	document := opened(a, "# note", folder(t), "note.md")
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	port := listener.Addr().(*net.TCPAddr).Port
	for _, origin := range []string{
		fmt.Sprintf("http://127.0.0.1:%d", port), fmt.Sprintf("http://localhost:%d", port),
		"http://10.0.0.1", "http://169.254.169.254",
	} {
		why := a.refuses("remote.fetch", args{"path": document, "origin": origin, "source": origin + "/a.png"})
		equal(t, origin, why.Message, notLoaded)
	}
	listener.(*net.TCPListener).SetDeadline(time.Now().Add(200 * time.Millisecond))
	if conn, err := listener.Accept(); err == nil {
		conn.Close()
		t.Error("the app connected to this computer")
	}
}

func TestRemotePictureDoesNotFollowARedirectToAnotherServer(t *testing.T) {
	a := start(t)
	a.ask("remote.allow_this_computer", nil)
	document := opened(a, "# note", folder(t), "note.md")
	var picture bytes.Buffer
	if err := png.Encode(&picture, image.NewGray(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	var asked atomic.Int32
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		asked.Add(1)
		w.Header().Set("Content-Type", "image/png")
		w.Write(picture.Bytes())
	}))
	defer other.Close()
	moved := func(to string) string {
		server := httptest.NewServer(http.RedirectHandler(to, http.StatusFound))
		t.Cleanup(server.Close)
		return server.URL
	}
	fetch := func(origin string) args {
		return args{"path": document, "origin": origin, "source": origin + "/a.png#part"}
	}
	// The same picture from its own server loads, so a refusal below is about the redirect.
	a.ask("remote.fetch", fetch(other.URL))
	before := asked.Load()
	equal(t, "to another server", a.refuses("remote.fetch", fetch(moved(other.URL+"/a.png"))).Message, notLoaded)
	equal(t, "round in a circle", a.refuses("remote.fetch", fetch(moved("/again"))).Message, notLoaded)
	equal(t, "requests the other server got", asked.Load(), before)
}
