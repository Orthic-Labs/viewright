package engine

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

// Links that name a share by their text, and folders that may not be read, exist only here.

func TestPinBehindANewLinkToAnotherComputerIsLeftOut(t *testing.T) {
	a, root := open(t), folder(t)
	kept, link := filepath.Join(root, "kept"), filepath.Join(root, "link")
	if err := os.Mkdir(kept, 0o755); err != nil {
		t.Fatal(err)
	}
	// By its text the link names a share; here it leads to the folder, so following it would work.
	if err := os.Symlink("/"+kept, link); err != nil {
		t.Fatal(err)
	}
	for _, dir := range []string{kept, link} {
		a.ask("store.pin_folder", args{"path": dir})
	}
	var paths []string
	for _, pin := range answer[[]entry](a, "library.pins", nil) {
		paths = append(paths, pin.Path)
	}
	list(t, "pins", paths, kept)
}

func TestLinkToAnUnopenedShareIsListedButLeadsNowhere(t *testing.T) {
	a, root := open(t), folder(t)
	a.ask("path.grant_by_text", args{"path": grantedOnShare})
	file, team := filepath.Join(root, "x.md"), filepath.Join(root, "team")
	for link, target := range map[string]string{file: "//evil/share/x.md", team: "//evil/share"} {
		if err := os.Symlink(target, link); err != nil {
			t.Fatal(err)
		}
	}
	var rows []string
	for _, e := range answer[listing](a, "explorer.list", args{"path": root}).Entries {
		rows = append(rows, e.Path+" "+e.Kind)
	}
	list(t, "listing", rows, team+" other", file+" other")
	a.refuses("explorer.open", args{"path": file}, denied)
	a.refuses("explorer.reveal", args{"path": team}, denied)
	a.refuses("explorer.list", args{"path": team}, denied)
	a.refuses("library.pin_folder", args{"path": team}, denied)
	a.refuses("path.readable", args{"path": file})
}

func TestUnreadableSubfolderDoesNotEmptyTheIndex(t *testing.T) {
	a, root := start(t), folder(t)
	document := write(t, "# Alpha", root, "a.md")
	locked := filepath.Dir(write(t, "# Beta", root, "locked", "b.md"))
	if err := os.Chmod(locked, 0); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Chmod(locked, 0o755) })
	got := answer[indexed](a, "markdown.index", args{"path": document, "recursive": true})
	if !slices.Contains(got.paths(), "a.md") {
		t.Errorf("index: %q", got.paths())
	}
}
