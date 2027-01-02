"""Stage 1 of the QA half. Makes the UX authority input: design documents only, no source, no tests, no QA.

usage: freeze_ux.py REPO PRODUCT_COMMIT TEST_BRANCH_COMMIT OUT
PRODUCT_COMMIT gives the dated design documents, cleaned by the Test half's own freeze.py.
TEST_BRANCH_COMMIT gives the structured requirements (qa/blind/product), which blind agents wrote.
"""
import hashlib
import io
import json
import pathlib
import re
import subprocess
import sys
import tarfile

repo, product, test, out = sys.argv[1:]
out = pathlib.Path(out)
DOCS = re.compile(r"^(PRODUCT\.md|README\.md|CHANGELOG\.md|legal/PRIVACY_NOTICE\.md|docs/[A-Z0-9-]+\.md|docs/contracts/[\w-]+\.md"
                  r"|docs/pending/[\w-]+\.md|docs/plans/2026-10-17-block-html-editor\.md)$")
# Release, signing and market papers say nothing about what a person does in the app.
NOT_UX = re.compile(r"^docs/(SIGNING|COMPETITORS|GO-TO-MARKET|MARKET-PLACEMENT|MOAT-AND-DISRUPTION|PITCH|EIGENPAL_UPGRADE"
                    r"|UPDATE-TIER-ROUTING|contracts/(build-release-update|toolchain))\.md$")
LEAK = re.compile(r"Test[A-Z][a-z]+[A-Z]\w+|_test\.go|qa/go|docs/qa|journeys\.toml|right-ctl qa|viewright-dev --", re.I)


def archive(commit, *paths):
    raw = subprocess.run(["git", "-C", repo, "archive", "--format=tar", commit, *paths], check=True, capture_output=True).stdout
    tar = tarfile.open(fileobj=io.BytesIO(raw))
    return {m.name: tar.extractfile(m).read() for m in tar if m.isfile()}


# The Test half's cleaned copy of the documents is the base: same commit, sentences that name a test already cut.
blind = pathlib.Path("D:/scratch/vr-blind/input")
sums = dict(reversed(line.split("  ", 1)) for line in archive(test, "qa/blind/evidence/input.sha256")
            ["qa/blind/evidence/input.sha256"].decode().splitlines())
kept, dropped, cut = {}, [], []
for name in sorted(sums):
    data = (blind / name).read_bytes()
    if hashlib.sha256(data).hexdigest() != sums[name]:
        sys.exit("the blind copy changed: " + name)
    if not DOCS.match(name) or NOT_UX.match(name):
        dropped.append(name)
        continue
    lines = data.decode("utf8").split("\n")
    for n, line in enumerate(lines):
        if LEAK.search(line):
            parts = re.split(r"(?<=[.;!?])\s+|(?= \| )", line)
            lines[n] = " ".join(p for p in parts if not LEAK.search(p))
            cut.append({"path": name, "line": n + 1})
    kept[name] = "\n".join(lines).encode("utf8")
for name, data in archive(test, "qa/blind/product", "qa/blind/PRODUCT.md").items():
    kept["structured/" + name.removeprefix("qa/blind/")] = data
listing = ""
for name in sorted(kept):
    if LEAK.search(kept[name].decode("utf8")):
        sys.exit("still names a test: " + name)
    p = out / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(kept[name])
    listing += f"{hashlib.sha256(kept[name]).hexdigest()}  {name}\n"
(out.parent / "ux-input.sha256").write_text(listing, encoding="utf8", newline="\n")
(out.parent / "ux-input.json").write_text(json.dumps({
    "product_commit": product, "test_branch_commit": test, "files": len(kept),
    "sha256": hashlib.sha256(listing.encode()).hexdigest(), "left_out": dropped, "lines_cut": cut}, indent=1) + "\n",
    encoding="utf8", newline="\n")
print(len(kept), "files", hashlib.sha256(listing.encode()).hexdigest(), len(cut), "lines cut")
