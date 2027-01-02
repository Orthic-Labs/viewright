"""Writes the journeys.toml groups for the generated tests that have at least one case an interface can run.

usage: declare.py GO_DIR JOURNEYS_TOML   (replaces the part between the two marker lines)
"""
import json
import pathlib
import re
import sys

go, toml = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
held = {(x["contract"], x["case"]) for x in json.loads((go / "unbound.json").read_text("utf8"))}
contracts = json.loads((go.parent / "contracts/current.json").read_text("utf8"))["requirements"]
live = {r["id"] for r in contracts for c in r["cases"] if (r["id"], c["id"]) not in held}
plain = {re.sub(r"\W", "", i).lower() for i in live}
groups, found = {}, 0
for file in sorted(go.glob("*_contracts_test.go")):
    names = re.findall(r"(?m)^func (Test\w+)\(", file.read_text("utf8"))
    names = [n for n in names if any(p in n.replace("_", "").lower() for p in plain)]
    if names:
        groups[file.name.split("_")[0]] = names
        found += len(names)
if found != len(live):
    sys.exit(f"{len(live)} contracts but {found} tests")
START = "# blind benchmark: start (qa/blind/scripts/declare.py writes this part)\n"
END = "# blind benchmark: end\n"
text = START
for area, names in groups.items():
    text += (f'[[journey]]\nid = "blind-{area}"\ntitle = "Blind contracts: {area}"\nplatforms = ["macos", "windows"]\n'
             'surface = "engine"\ntier = "fast"\nclass = "core"\nbatch = "blind"\nreset = "read-only"\n'
             'go = { output = "qa-blind/viewright-blind", dir = "qa/blind/go", test = [\n'
             + "".join(f'  "{n}",\n' for n in names) + "] }\n\n")
text += END
old = toml.read_text("utf8")
if START in old:
    old = old[:old.index(START)] + old[old.index(END) + len(END):]
toml.write_text(old.rstrip("\n") + "\n\n" + text, encoding="utf8", newline="\n")
print(len(live), "contracts with a runnable case in", len(groups), "groups")
