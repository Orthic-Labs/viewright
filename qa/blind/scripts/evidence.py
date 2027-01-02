"""Copies a run's evidence for the repository: a text over 2,000 characters becomes its length & SHA-256.

usage: evidence.py RUN_DIR OUT_DIR
"""
import hashlib
import json
import pathlib
import sys

run, out = map(pathlib.Path, sys.argv[1:3])


def short(v):
    if isinstance(v, str) and len(v) > 2000:
        return {"length": len(v), "sha256": hashlib.sha256(v.encode("utf8", "surrogatepass")).hexdigest()}
    if isinstance(v, list):
        return [short(x) for x in v]
    if isinstance(v, dict):
        return {k: short(x) for k, x in v.items()}
    return v


out.mkdir(parents=True, exist_ok=True)
with open(out / "evidence.jsonl", "w", encoding="utf8", newline="\n") as f:
    for line in open(run / "evidence.jsonl", encoding="utf8"):
        f.write(json.dumps(short(json.loads(line)), ensure_ascii=False) + "\n")
for name in ("run.txt", "verify.txt", "run/result.json",
             "stored-qa-blind.json", "stored-viewright-dev.json", "stored-viewright-cli.json"):
    (out / pathlib.Path(name).name).write_bytes((run / name).read_bytes())
