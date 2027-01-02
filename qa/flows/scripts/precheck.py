"""A second, independent check of the flow files, before they are frozen.  usage: precheck.py SCHEMA INPUT FLOWS"""
import collections
import json
import pathlib
import re
import sys

schema = json.load(open(sys.argv[1], encoding="utf8"))
source, flows = pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
try:
    import jsonschema
    validator = jsonschema.Draft202012Validator(schema)
except ImportError:
    validator = None
    print("jsonschema is not installed: format not checked")
known = {}
for p in (source / "structured/product").glob("*.md"):
    for block in re.findall(r"```json requirement\n(.*?)\n```", p.read_text("utf8"), re.S):
        r = json.loads(block)
        known[r["id"]] = r["state"]
errors, ids, count = [], collections.Counter(), collections.Counter()


def fold(s):
    return " ".join(s.split())


for file in sorted(flows.glob("*.json")):
    d = json.loads(file.read_text("utf8"))
    a = d["area"]
    if validator:
        for e in validator.iter_errors(d):
            errors.append(f"{a} /{'/'.join(map(str, e.absolute_path))}: {e.message[:140]}")
    screens = {s["id"] for s in d["screens"]}
    actions = {x["id"]: x for x in d["actions"]}
    for kind in ("screens", "actions"):
        ids.update((kind, x["id"]) for x in d[kind])
    used, seen = set(), set()
    for x in d["actions"]:
        if {x["from"], x["to"]} - screens:
            errors.append(f"{a} action {x['id']}: unknown screen")
    for j in d["journeys"]:
        count[a, j["state"]] += 1
        ids["journeys", j["id"]] += 1
        at = j["start"]["screen"]
        seen.add(at)
        for n, step in enumerate(j["path"], 1):
            x = actions.get(step["action"])
            if not x:
                errors.append(f"{j['id']} step {n}: no action {step['action']}")
                break
            if x["from"] != at:
                errors.append(f"{j['id']} step {n}: {x['id']} starts on {x['from']}, the journey is on {at}")
            at = x["to"]
            used.add(x["id"])
            seen |= {x["from"], at}
            if bool(x.get("takes_value")) != ("value" in step or "file" in step):
                errors.append(f"{j['id']} step {n}: {x['id']} takes_value={bool(x.get('takes_value'))}, value given: {'value' in step}")
        for s in j["sources"]:
            p = source / s["path"]
            lines = p.read_text("utf8").split("\n") if p.is_file() else []
            if s["line"] > len(lines) or fold(s["quote"]) not in fold(lines[s["line"] - 1]):
                errors.append(f"{j['id']}: quote not at {s['path']}:{s['line']}")
        for r in j["requirements"]:
            if r not in known:
                errors.append(f"{j['id']}: no requirement {r}")
        if j["state"] == "current" and not any(known.get(r) == "current" for r in j["requirements"]) \
                and not any(s["kind"] == "decision" for s in j["sources"]):
            errors.append(f"{j['id']}: current, but no current requirement and no decision")
    for what, have, want in (("action", used, set(actions)), ("screen", seen, screens)):
        for x in sorted(want - have):
            errors.append(f"{a}: unused {what} {x}")
for key, n in ids.items():
    if n > 1 and key[0] == "journeys":
        errors.append(f"{key} used {n} times")
print("ids shared by areas:", sum(n > 1 for k, n in ids.items() if k[0] != "journeys"))
print(dict(count))
print(len(errors), "errors")
print("\n".join(errors[:80]))
