"""Writes the journeys.toml groups for the generated tests: `blind-<area>` holds the contracts with at least one case
an interface can run, `blind-hold-<area>` the rest, which Gate wants declared too. Those skip & never count as a pass.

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
    area = file.name.split("_")[0]
    runs = [n for n in names if any(p in n.replace("_", "").lower() for p in plain)]
    found += len(runs)
    for batch, chosen in (("blind", runs), ("blind-hold", [n for n in names if n not in runs])):
        if chosen:
            groups[batch, area] = chosen
if found != len(live):
    sys.exit(f"{len(live)} contracts but {found} tests")
START = "# blind benchmark: start (qa/blind/scripts/declare.py writes this part)\n"
END = "# blind benchmark: end\n"
text = START
for (batch, area), names in sorted(groups.items()):
    text += (f'[[journey]]\nid = "{batch}-{area}"\ntitle = "Blind contracts, {area}"\nplatforms = ["macos", "windows"]\n'
             f'surface = "engine"\ntier = "fast"\nclass = "core"\nbatch = "{batch}"\nreset = "read-only"\n'
             'go = { output = "qa-blind/viewright-blind", dir = "qa/blind/go", test = [\n'
             + "".join(f'  "{n}",\n' for n in names) + "] }\n\n")
text += END
old = toml.read_text("utf8")
if START in old:
    old = old[:old.index(START)] + old[old.index(END) + len(END):]
toml.write_text(old.rstrip("\n") + "\n\n" + text, encoding="utf8", newline="\n")
print(len(live), "contracts with a runnable case in", len(groups), "groups")
