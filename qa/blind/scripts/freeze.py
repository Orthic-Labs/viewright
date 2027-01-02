"""Stage 1. Makes the blind input: production source and product documents of one commit, without tests.

usage: freeze.py REPO COMMIT OUT INTERFACE
OUT gets the input the authors see. INTERFACE gets the app's windowless answering program, withheld until the
contracts are frozen, because its list of calls was chosen for the existing tests.
"""
import hashlib, io, json, pathlib, re, subprocess, sys, tarfile

repo, commit, out, iface = sys.argv[1:]
out, iface = pathlib.Path(out), pathlib.Path(iface)
DROP = re.compile(r"""^(\.gitattributes|qa/|docs/qa/|docs/TESTING\.md|docs/contracts/qa-and-test-surface\.md|docs/agent-rules|journeys\.toml
 |\.github/|\.claude/|\.rightkit|\.rightgit|\.gate\.toml|AGENTS\.md|CLAUDE\.md|state\.md|CONTRIBUTING\.md|scripts/|biome\.json|rightkit-lint\.json
 |switches\.json|docs/i18n/|docs/plans/.*status\.md|docs/audit/|docs/rightkit-source-import
 |src-tauri/cli/src/contract\.golden\.txt|src-tauri/icons/|src-tauri/dmg/|public/fonts/
 |legal/THIRD_PARTY_(NPM|RUST)|.*\.(png|tiff|ico|icns|woff2|pdf)$|(.*/)?[^/]*(\.test\.tsx?|_test\.go|_tests?\.rs)$|(.*/)?(tests|testdata|fixtures|__tests__)/)""", re.X)
LATE = re.compile(r"^src-tauri/viewright-dev/")
TEXT = re.compile(r"\.(md|rs|ts|tsx|json|toml)$")
# A sentence that names a test, a test file or a run is cut; the rest of the line stays.
NAMED = re.compile(r"Test[A-Z]\w+|_test\.go|_tests?\.rs|\.test\.tsx?|\bqa/|qa-go|\bTESTING\.md|ACCEPTANCE\.md|\bVitest|#\[test\]|\bqa-[\w*#-]+\.mjs|\bjourneys?\b|\bunit tests?\b|\bGo tests?\b|qa-e2e|docs/qa|`(run|open|the)\w*_\w+`|\b[Mm]icrotests?\b", re.I)
CLAUSE = re.compile(r"\s*\bTests?: .*?(?=\s(?:Source|Evidence|Resolved|Proposed|Reason)\b|\s\|\s|$)")
cut = []

def clean(path, text):
    if path.endswith(".md"):
        keep = []
        for n, line in enumerate(text.split("\n"), 1):
            new = CLAUSE.sub("", line)
            if "ACCEPTANCE-MATRIX" in path and new.startswith("| ") and new.count("|") == 5:
                cells = new.split("|"); new = "|".join(cells[:3] + [" (removed) "] + cells[4:])
            if NAMED.search(new):
                parts = re.split(r"(?<=[.;!?])\s+|(?= \| )", new)
                new = " ".join(p for p in parts if not NAMED.search(p)) if len(parts) > 1 else ""
            if new != line:
                cut.append({"path": path, "line": n})
            keep.append(new)
        return "\n".join(keep)
    if path.endswith(".rs"):
        new = re.sub(r"(?m)^\s*//[/!]?.*(`tests/|Go tests|QA journeys|unit test).*\n", "", text)
        if new != text: cut.append({"path": path, "line": 0})
        return new
    return text

tar = tarfile.open(fileobj=io.BytesIO(subprocess.run(["git", "-C", repo, "archive", "--format=tar", commit], check=True, capture_output=True).stdout))
kept, late, dropped = {}, {}, []
for m in sorted((m for m in tar if m.isfile()), key=lambda m: m.name):
    data = tar.extractfile(m).read()
    if LATE.match(m.name):
        late[m.name] = data; continue
    if DROP.match(m.name):
        dropped.append(m.name); continue
    if TEXT.search(m.name):
        data = clean(m.name, data.decode("utf8").replace("\r\n", "\n")).encode("utf8")
    kept[m.name] = data
for name, data in kept.items():
    if name.endswith(".rs") and re.search(rb"#\[cfg\(test\)\]|#\[test\]", data):
        sys.exit("inline test left in " + name)

def write(root, files):
    lines = []
    for name, data in files.items():
        p = root / name; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(data)
        lines.append(f"{hashlib.sha256(data).hexdigest()}  {name}\n")
    return "".join(lines)

sums = write(out, kept)
late_sums = write(iface, late)
here = out.parent
(here / "input.sha256").write_text(sums, encoding="utf8", newline="\n")
(here / "interface.sha256").write_text(late_sums, encoding="utf8", newline="\n")
(here / "input.json").write_text(json.dumps({
    "product": "ViewRight", "commit": subprocess.run(["git", "-C", repo, "rev-parse", commit], check=True, capture_output=True, text=True).stdout.strip(),
    "files": len(kept), "sha256": hashlib.sha256(sums.encode()).hexdigest(),
    "withheld_until_contracts_frozen": {"files": len(late), "sha256": hashlib.sha256(late_sums.encode()).hexdigest()},
    "excluded": dropped, "lines_with_test_mentions_cut": cut}, indent=1) + "\n", encoding="utf8", newline="\n")
print(len(kept), "kept", len(late), "late", len(dropped), "dropped", len(cut), "cut", hashlib.sha256(sums.encode()).hexdigest())
