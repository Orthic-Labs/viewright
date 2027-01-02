"""Token use per transcript.  usage: tokens.py SINCE_UTC FILE..."""
import collections
import json
import sys

KEYS = ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens")
for file in sys.argv[2:]:
    seen = {}
    for line in open(file, encoding="utf8", errors="replace"):
        try:
            row = json.loads(line)
        except ValueError:
            continue
        m = row.get("message")
        if isinstance(m, dict) and m.get("usage") and row.get("timestamp", "") >= sys.argv[1]:
            seen[m.get("id")] = (m["usage"], m.get("model"))
    total = collections.defaultdict(collections.Counter)
    for usage, model in seen.values():
        for k in KEYS:
            total[model][k] += usage.get(k) or 0
    print(file[-28:], {k: dict(v) for k, v in total.items()})
