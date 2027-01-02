package engine

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

func digest(content string) string {
	sum := sha256.Sum256([]byte(content))
	return hex.EncodeToString(sum[:])
}

func base(content string) string { return base64.StdEncoding.EncodeToString([]byte(content)) }

// opened makes a document the user has open.
func opened(a *app, content string, parts ...string) string {
	a.t.Helper()
	file := write(a.t, content, parts...)
	return answer[string](a, "path.grant", args{"path": file})
}

func TestNetworkLinksAreRefusedBeforeTheDiskAndLocalLinksOpen(t *testing.T) {
	a, root := start(t), folder(t)
	from, linked := opened(a, "x", root, "a.md"), write(t, "x", root, "b.md")
	for _, path := range []string{
		`\\server\share\x.md`, "//server/share/x.md", `\/server/share/x.md`, `/\server\share\x.md`,
		`\\?\UNC\server\share\x.md`, "//?/C:/../UNC/server/share/x.md",
	} {
		a.refuses("document.open_link", args{"from": from, "target": path}, denied)
		a.refuses("document.open_link", args{"from": path, "target": from}, denied)
	}
	a.ask("document.open_link", args{"from": from, "target": linked})
}

func TestTypedPathOpensOnlyALocalDocument(t *testing.T) {
	a, root := start(t), folder(t)
	typed := write(t, "x", root, "a.md")
	refused := []string{`\\server\share\x.md`, "//server/share/x.md"}
	if runtime.GOOS != "windows" {
		link := filepath.Join(root, "link.md")
		if err := os.Symlink("//server/share/x.md", link); err != nil {
			t.Fatal(err)
		}
		refused = append(refused, link)
	}
	for _, target := range refused {
		a.refuses("document.open_link", args{"target": target}, denied)
	}
	a.ask("document.open_link", args{"target": typed})
}

// website is a site with an open page, a page beside it, and a file outside the site.
type website struct {
	root, entry, sibling, outside, tool string
}

func newWebsite(a *app) website {
	root := folder(a.t)
	site := filepath.Join(root, "site")
	write(a.t, "", site, ".viewright-site-root")
	return website{
		root:    site,
		entry:   opened(a, "x", site, "index.html"),
		sibling: write(a.t, "x", site, "sub", "page.html"),
		outside: write(a.t, "x", root, "secret.html"),
		tool:    write(a.t, "x", site, "tool.exe"),
	}
}

func TestLinkOpensADocumentOfTheSameSiteAndNothingOutsideIt(t *testing.T) {
	a := start(t)
	site := newWebsite(a)
	link := func(target string) args { return args{"from": site.entry, "target": target} }
	a.ask("document.open_link", link(site.sibling))
	a.ask("path.readable", args{"path": site.sibling})

	a.refuses("document.open_link", link(site.outside), denied)
	a.refuses("document.open_link", link(site.root+"/../secret.html"), denied)
	if runtime.GOOS == "windows" { // this form takes `..` as a name, so it is only not found
		a.refuses("document.open_link", link(`\\?\`+site.root+"/../secret.html"))
	}
	a.refuses("path.readable", args{"path": site.outside}, denied)

	a.refuses("document.open_link", link(site.tool), "unsupported_format")
	a.refuses("path.readable", args{"path": site.tool}, denied)

	// A page in a folder of the site may link up to its start page.
	a.ask("document.open_link", args{"from": site.sibling, "target": site.entry})
}

func TestLinkFromADocumentThatIsNotOpenGrantsNothing(t *testing.T) {
	a := start(t)
	site := newWebsite(a)
	target := write(t, "x", site.root, "other.html")
	a.refuses("document.open_link", args{"from": site.sibling, "target": target})
	a.refuses("path.readable", args{"path": target}, denied)
	// The same link works from the page that is open.
	a.ask("document.open_link", args{"from": site.entry, "target": target})
}

func TestPageInTheSandboxedPreviewCanOpenNothing(t *testing.T) {
	a := start(t)
	site := newWebsite(a)
	for _, from := range []any{site.entry, nil} {
		for _, origin := range []string{"null", " NULL "} {
			a.refuses("document.open_link",
				args{"origin": origin, "from": from, "target": site.sibling}, denied)
		}
	}
	a.refuses("path.readable", args{"path": site.sibling}, denied)
	// The app's own window may open a path the user typed.
	a.ask("document.open_link", args{"origin": "tauri://localhost", "target": site.outside})
}

func TestPathInASaveHeaderIsHexText(t *testing.T) {
	a := start(t)
	equal(t, "612f62", answer[string](a, "document.hex_path", args{"hex": "612f62"}), "a/b")
	a.refuses("document.hex_path", args{"hex": ""})
	a.refuses("document.hex_path", args{"hex": "zz"})
}

func TestStaleBinarySaveIsAConflictAndKeepsTheNewerBytes(t *testing.T) {
	a := start(t)
	file := opened(a, "opened", folder(t), "report.docx")
	write(t, "changed outside", file)
	for _, body := range []args{{"raw": "mine"}, {"base64": base("mine")}} {
		body["path"], body["digest"] = file, digest("opened")
		a.refuses("document.write", body, "write_conflict")
		equal(t, "the file", read(t, file), "changed outside")
	}
	a.refuses("document.write", args{"path": file, "base64": "not base64"}, "io")
	a.ask("document.write", args{"path": file, "raw": "mine", "digest": digest("changed outside")})
	equal(t, "a save from the current bytes", read(t, file), "mine")
	a.ask("document.write", args{"path": file, "base64": base("last"), "digest": digest("mine")})
	equal(t, "the same as base64", read(t, file), "last")
}

// A save with no digest stays unconditional, as the callers of the unchecked save expect.
func TestSaveWithoutADigestOverwritesAFileChangedOutside(t *testing.T) {
	a := start(t)
	file := opened(a, "opened", folder(t), "report.docx")
	for _, body := range []args{{"raw": "mine"}, {"base64": base("mine")}} {
		write(t, "changed outside", file)
		body["path"] = file
		a.ask("document.write", body)
		equal(t, "the file", read(t, file), "mine")
	}
}

// Binary documents may be far larger than the text limit; the digest check must reach them.
func TestCheckedSaveOverALargeDocumentIsNotAFalseConflict(t *testing.T) {
	a, large := start(t), strings.Repeat("\x07", 21<<20)
	file := opened(a, large, folder(t), "large.docx")
	a.ask("document.write", args{"path": file, "raw": "mine", "digest": digest(large)})
	equal(t, "the file", read(t, file), "mine")
}

func TestSaveRequestCarriesTheDigestOfTheOpenedFile(t *testing.T) {
	a := open(t)
	for _, name := range []string{"report.docx", "photo.png"} {
		file := opened(a, "opened", folder(t), name)
		raw := func(digest string) (string, args) {
			return "document.save_raw",
				args{"path_hex": hex.EncodeToString([]byte(file)), "body": "mine", "digest": digest}
		}
		json := func(digest string) (string, args) {
			return "document.save_json",
				args{"body": args{"path": file, "contentBase64": base("mine"), "expectedSourceSha256": digest}}
		}
		readDigest := func() string { return answer[string](a, "document.read_digest", args{"path": file}) }

		start := readDigest()
		equal(t, name+", its digest", start, digest("opened"))
		write(t, "changed outside", file)
		for _, form := range []func(string) (string, args){raw, json} {
			call, with := form(start)
			a.refuses(call, with, "write_conflict")
			equal(t, name, read(t, file), "changed outside")
		}

		call, with := raw(readDigest())
		saved := answer[struct {
			Digest string `json:"source_sha256"`
		}](a, call, with)
		equal(t, name, read(t, file), "mine")
		// The answer is what the next save sends.
		a.ask(json(saved.Digest))
		// A malformed digest is refused as such, before the file is compared.
		call, with = raw("stale")
		equal(t, "a malformed digest", a.refuses(call, with, "text").Message, "invalid source digest")
		call, with = json("")
		equal(t, "an empty digest", a.refuses(call, with, "text").Message, "invalid source digest")
	}
}

type savedAsset struct{ AbsolutePath, RollbackToken string }

func asset(document, content string) args {
	return args{"request": args{"payloadBase64": base(content), "hintName": "diagram.png", "mimeKind": "png",
		"documentPath": document, "assetsFolder": "assets"}}
}

func TestUndoOfAPastedPictureRefusesAChangedFileAndWorksOnce(t *testing.T) {
	a := start(t)
	document := opened(a, "# doc", folder(t), "doc.md")
	saved := answer[savedAsset](a, "markdown.save_asset", asset(document, "original"))
	write(t, "modified", saved.AbsolutePath) // the same length
	a.refuses("markdown.undo_asset", args{"token": saved.RollbackToken})
	equal(t, "the picture", read(t, saved.AbsolutePath), "modified")
	equal(t, "a second undo", answer[bool](a, "markdown.undo_asset", args{"token": saved.RollbackToken}), false)
}

func TestPictureFolderThatIsALinkElsewhereIsRefused(t *testing.T) {
	a, root, outside := start(t), folder(t), folder(t)
	document := opened(a, "# doc", root, "doc.md")
	linkFolder(t, outside, filepath.Join(root, "assets"))
	a.refuses("markdown.save_asset", asset(document, "escape"))
	if left, err := os.ReadDir(outside); err != nil || len(left) != 0 {
		t.Errorf("the other folder holds %v (%v)", left, err)
	}
}

func TestOneInspectionReturnsNoMoreTextThanItsLimit(t *testing.T) {
	a, root := start(t), folder(t)
	document := opened(a, "# doc", root, "doc.md")
	limits := answer[struct{ Text, File int }](a, "markdown.limits", nil)
	var asked []args
	for n := range limits.Text/limits.File + 1 {
		name := "big-" + string(rune('a'+n)) + ".md"
		write(t, strings.Repeat("x", limits.File), root, name)
		asked = append(asked, args{"rawUrl": name, "needText": true})
	}
	returned := 0
	for _, r := range answer[[]struct{ Text string }](a, "markdown.inspect", args{"path": document, "requests": asked}) {
		returned += len(r.Text)
	}
	if returned == 0 || returned > limits.Text {
		t.Errorf("%d bytes of text, the limit is %d", returned, limits.Text)
	}
}

func TestSvgWithAScriptIsRefused(t *testing.T) {
	a := start(t)
	for svg, want := range map[string]bool{
		"<svg/onload=alert(1)>":                     false,
		`<svg><a href="&#106;avascript:x"/></svg>`:  false,
		`<svg><a href="javascript&colon;x"/></svg>`: false,
		"<svg><text>&#169; 2026</text></svg>":       true,
	} {
		equal(t, svg, answer[bool](a, "markdown.safe_svg", args{"svg": svg}), want)
	}
}

type indexed struct {
	Files []struct {
		RelativePath string
		Title        *string
	}
}

func (i indexed) paths() (paths []string) {
	for _, f := range i.Files {
		paths = append(paths, f.RelativePath)
	}
	slices.Sort(paths)
	return paths
}

func TestMarkdownIndexSkipsBuildFolders(t *testing.T) {
	a, root := start(t), folder(t)
	document := write(t, "# Alpha\nbody", root, "a.md")
	write(t, "text", root, "notes", "b.markdown")
	write(t, "# skip", root, "node_modules", "c.md")
	write(t, "not markdown", root, "d.txt")
	flat := answer[indexed](a, "markdown.index", args{"path": document, "recursive": false})
	list(t, "beside the document", flat.paths(), "a.md")
	if title := flat.Files[0].Title; title == nil || *title != "Alpha" {
		t.Errorf("title: %v", title)
	}
	deep := answer[indexed](a, "markdown.index", args{"path": document, "recursive": true})
	list(t, "with subfolders", deep.paths(), "a.md", "notes/b.markdown")
}

func TestFolderNamedLikeABuildFolderCanItselfBeOpened(t *testing.T) {
	document := write(t, "# Alpha", folder(t), "build", "a.md")
	got := answer[indexed](start(t), "markdown.index", args{"path": document, "recursive": false})
	list(t, "index", got.paths(), "a.md")
}

func TestBrokerMessagesBecomeTheirErrorCode(t *testing.T) {
	a := start(t)
	for message, code := range map[string]string{
		"path is not authorized": denied, "No such file or directory": "file_not_found", "boom": "other",
	} {
		got := a.refuses("error.from_broker", args{"message": message}, code)
		if !strings.Contains(got.Message, message) {
			t.Errorf("%s: the message became %q", message, got.Message)
		}
	}
}

func TestSettingsAreReadBackWithTheirRevision(t *testing.T) {
	a := start(t)
	a.ask("settings.open", args{"parent": folder(t), "name": "test-app"})
	equal(t, "before any save", answer[any](a, "settings.get", nil), nil)
	written := answer[struct {
		Diagnostics *bool
		Answer      struct{ Revision int }
	}](a, "settings.set", args{"value": `{"diagnostics":false}`})
	if written.Diagnostics == nil || *written.Diagnostics {
		t.Errorf("diagnostics in the answer: %v", written.Diagnostics)
	}
	got := answer[struct{ Revision int }](a, "settings.get", args{"with_revision": true})
	equal(t, "revision", got.Revision, written.Answer.Revision)
	equal(t, "diagnostics", answer[diagnostics](a, "settings.diagnostics", nil).Saved, false)
}

type diagnostics struct{ Saved, Startup bool }

func TestSettingsWithoutADataFolderAreAnError(t *testing.T) {
	a := start(t)
	a.ask("settings.open", args{"parent": nil, "name": "test-app"})
	a.refuses("settings.get", nil)
	equal(t, "diagnostics", answer[diagnostics](a, "settings.diagnostics", nil), diagnostics{Saved: true, Startup: false})
}

func TestExplorerRecordIsReadBack(t *testing.T) {
	a := start(t)
	a.ask("settings.open", args{"parent": folder(t), "name": "test-app"})
	got := answer[struct{ Committed any }](a, "settings.set", args{"key": "k", "value": "v"})
	equal(t, "settings written", got.Committed, nil)
	equal(t, "the record", answer[any](a, "settings.get", args{"key": "k"}), any("v"))
}

func TestSettingsLieDirectlyInTheAppFolder(t *testing.T) {
	a, parent := start(t), folder(t)
	app := filepath.Join(parent, "test-app")
	if err := os.Mkdir(app, 0o755); err != nil {
		t.Fatal(err)
	}
	a.ask("settings.open_in", args{"folder": app, "name": "test-app"})
	a.ask("settings.set", args{"value": `{"diagnostics":false}`})
	read(t, filepath.Join(app, "settings.json"))
	if _, err := os.Stat(filepath.Join(app, "test-app")); !os.IsNotExist(err) {
		t.Errorf("a second app folder was made: %v", err)
	}
	// The same document, named by its parent folder: one file, two ways to name it.
	a.ask("settings.open", args{"parent": parent, "name": "test-app"})
	equal(t, "diagnostics", answer[diagnostics](a, "settings.diagnostics", nil).Saved, false)
}
