"""Prints the report's figures from the benchmark's own files.  usage: figures.py   (from the repository root)"""
import collections
import hashlib
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]


def load(path):
    return json.loads((ROOT / path).read_text("utf8"))


current = load("contracts/current.json")["requirements"]
pending = load("contracts/pending.json")["requirements"]
held = {(x["contract"], x["case"]): x["reasons"] for x in load("go/unbound.json")}
rows = [json.loads(x) for x in (ROOT / "evidence/run-windows/evidence.jsonl").read_text("utf8").splitlines()]


def kinds(contracts):
    return dict(collections.Counter({"P": "positive", "N": "negative", "B": "boundary"}[c["id"][0]] for r in contracts for c in r["cases"]))


print("cases, current:", kinds(current), "pending:", kinds(pending))
print("ran:", sorted((k, v) for k, v in collections.Counter((e["kind"], e["result"]) for e in rows).items()))
print("contracts with every case runnable:",
      sum(all((r["id"], c["id"]) not in held for c in r["cases"]) for r in current), "of", len(current))
print("held for the window:", sum(any("window:" in s for s in v) for v in held.values()), "of", len(held))
areas = collections.defaultdict(collections.Counter)
for r in current:
    for c in r["cases"]:
        areas[r["id"].split("-")[1]]["held" if (r["id"], c["id"]) in held else "run"] += 1
print("areas:", {k: dict(v) for k, v in sorted(areas.items())})
for part in ("part1", "part2"):
    review = load(f"review/{part}.json")
    print(part, dict(collections.Counter(r["covered"] for r in review["existing"])),
          {k: len(v) for k, v in review.items() if k != "existing"})
for path in ("evidence/input.sha256", "PRODUCT.md", "contracts/current.json", "contracts/pending.json",
             "contracts/unresolved.json", "contracts/actions.json", "evidence/tests-frozen.sha256",
             "evidence/tests-run.sha256", "evidence/run-windows/evidence.jsonl", "evidence/run-windows/result.json"):
    print(hashlib.sha256((ROOT / path).read_bytes()).hexdigest(), path)
