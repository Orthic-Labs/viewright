"""Lists every path a blind agent's tool calls named outside the folders it may read, and its token use.

usage: audit.py OUT.json NAME=TRANSCRIPT...
"""
import json, re, sys
OK = re.compile(r"^(d:/|/d/)scratch/vr-blind2(/|$)", re.I)
LATE = re.compile(r"scratch/vr-blind2/interface", re.I)
PATH = re.compile(r"(?:[A-Za-z]:[\\/]+|/[a-z]/)[\w .@+\\/~-]+")
out = {}
for arg in sys.argv[2:]:
    name, file = arg.split("=", 1)
    rows = [json.loads(l) for l in open(file, encoding="utf8", errors="replace") if l.strip()]
    outside, late_at, freeze_at, calls, seen = {}, None, None, set(), {}
    unplaced = []
    for n, row in enumerate(rows):
        m = row.get("message") or {}
        if m.get("usage") and m.get("id"): seen[m["id"]] = (m["usage"], m.get("model"))
        content = m.get("content")
        if row.get("type") == "user" and "BINDER.md" in json.dumps(content) and freeze_at is None: freeze_at = n
        for part in content if isinstance(content, list) else []:
            if part.get("type") != "tool_use": continue
            if part["id"] in calls: continue
            calls.add(part["id"])
            if "scratch/vr-blind2" not in json.dumps(part["input"]).replace("\\\\", "/"):
                unplaced.append({"tool": part["name"], "input": json.dumps(part["input"])[:300]})
            text = json.dumps(part["input"]).replace("\\\\", "/")
            keys = {k: v for k, v in part["input"].items() if k not in ("content", "new_string", "old_string")}
            for p in PATH.findall(json.dumps(keys).replace("\\\\", "/")):
                p = p.strip().rstrip(".")
                if not OK.match(p): outside[p[:160]] = outside.get(p[:160], 0) + 1
            if LATE.search(text) and late_at is None: late_at = n
    use = {}
    for u, model in seen.values():
        t = use.setdefault(model, {"input": 0, "cache_write": 0, "cache_read": 0, "output": 0, "requests": 0})
        t["input"] += u.get("input_tokens", 0); t["cache_write"] += u.get("cache_creation_input_tokens", 0)
        t["cache_read"] += u.get("cache_read_input_tokens", 0); t["output"] += u.get("output_tokens", 0); t["requests"] += 1
    out[name] = {"tool_calls": len(calls), "calls_naming_no_allowed_folder": unplaced, "paths_outside": outside, "tokens": use,
                 "interface_named_before_binding_step": bool(late_at is not None and (freeze_at is None or late_at < freeze_at))}
json.dump(out, open(sys.argv[1], "w", encoding="utf8", newline="\n"), indent=1)
print(json.dumps(out, indent=1))
