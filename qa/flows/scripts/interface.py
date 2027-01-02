"""The window's real interface, for the binding step only, after the flows are frozen. No journey, test or result in it.

usage: interface.py BLIND_INPUT VIEWRIGHT GOMODCACHE OUT
"""
import hashlib
import pathlib
import re
import shutil
import sys

blind, app, cache, out = map(pathlib.Path, sys.argv[1:])
TEST = re.compile(r"(\.test\.|\.spec\.|_test\.go$|__tests__|testdata|fixtures|\.map$)")
groups = {
    "app-ui": (blind, [p for p in (blind / "src").rglob("*") if p.suffix in (".ts", ".tsx")]),
    "app-cli": (blind, list((blind / "src-tauri/cli/src").rglob("*.rs"))),
    "rightctl": (cache, [p for p in (cache / "github.com/bogusyogi/rightkit/qa/go@v0.1.7/rightctl").glob("*.go")]),
    # How this app opens the QA session & talks to it. The journeys that use it are left out.
    "app-session": (app, [app / "qa/go/vr" / n for n in ("session.go", "page.go", "files.go")]),
}
for name in ("document-workspace", "document-core", "markdown-editor", "html-editor", "docx-editor", "settings-ui",
             "pdf-ui", "platform-ui", "react-shell", "legal"):
    root = (app / "node_modules/@rightkit" / name).resolve()
    files = [p for p in root.rglob("*") if p.suffix in (".js", ".ts", ".tsx", ".tsv")
             and "node_modules" not in p.relative_to(root).parts and not p.name.endswith(".d.ts")]
    groups["ui-packages/" + name] = (root, files)
lines = []
for group, (root, files) in groups.items():
    for p in sorted(files):
        rel = p.relative_to(root).as_posix()
        if TEST.search(rel):
            continue
        to = out / group / rel
        to.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, to)
        lines.append(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {group}/{rel}\n")
    print(group, sum(line.split("  ")[1].startswith(group + "/") for line in lines))
text = "".join(sorted(lines, key=lambda line: line[66:]))
(out.parent / "interface.sha256").write_text(text, encoding="utf8", newline="\n")
print(hashlib.sha256(text.encode()).hexdigest())
