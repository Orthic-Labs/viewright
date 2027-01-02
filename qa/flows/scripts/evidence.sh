# Stage 6: copies the raw results, then derives controls, levels & the re-run example from them.
# usage: evidence.sh FLOWKIT RUNS_DIR QA_JOURNEYS_EXE   (from the ViewRight checkout)
set -eu
KIT=$1 RUNS=$2 RUNNER=$3 Q=qa/flows E=qa/flows/evidence
for run in real-1 real-2 refuse accept; do
  mkdir -p $E/runs/$run
  cp "$RUNS/run-$run"/evidence.jsonl "$RUNS/run-$run"/*.txt $E/runs/$run/
  for part in runnable held; do
    cp "$RUNS/run-$run/$part/result.json" $E/runs/$run/$part-result.json
  done
done
R=$E/runs
"$KIT" controls -real $R/real-1/evidence.jsonl -refuse $R/refuse/evidence.jsonl -accept $R/accept/evidence.jsonl -out $E/controls.json
"$KIT" levels -links $Q/links.json -hold qa/go/flows/hold.json -real $R/real-1/evidence.jsonl -repeat $R/real-2/evidence.jsonl -controls $E/controls.json -out $E/levels.json
X=$E/workorder-example
mkdir -p $X
python - "$RUNNER" $X <<'PY'
import hashlib, json, sys
runner, out = hashlib.sha256(open(sys.argv[1], "rb").read()).hexdigest(), sys.argv[2]
def put(name, v):
    with open(f"{out}/{name}", "w", encoding="utf8", newline="\n") as f: json.dump(v, f, indent=2); f.write("\n")
lines = [json.loads(l) for l in open("qa/flows/evidence/runs/real-1/evidence.jsonl", encoding="utf8")]
plan = json.load(open("qa/go/flows/plan.json", encoding="utf8"))["journeys"]
ran = next(l for l in lines if l["journey"] == "UJ-CLI-004")
runs = [{k: l[k] for k in ("journey", "definition", "binding", "artifact", "result")} | {"runner": runner} for l in lines if l["artifact"]]
pins = {"artifact": ran["artifact"], "runner": runner, "bindings": {k: v.get("binding", "") for k, v in plan.items() if v.get("binding")}}
put("runs.json", {"runs": runs})
put("pins-same.json", pins)
put("pins-new-build.json", pins | {"artifact": "0" * 64})
orders = [("WO-EXAMPLE-1", "VR-CLI-001"), ("WO-EXAMPLE-2", "VR-CLI-002")]
for name, landed in ("one-landed", 1), ("both-landed", 2):
    put(f"workorders-{name}.json", {"workorders": [{"id": i, "issues": ["example/repo#%d" % n], "requirements": [r], "landed": n <= landed} for n, (i, r) in enumerate(orders, 1)]})
PY
for s in one-landed both-landed; do "$KIT" link -links $Q/links.json -workorders $X/workorders-$s.json -out $X/links-$s.json; done
"$KIT" affected -links $X/links-one-landed.json -evidence $X/runs.json -pins $X/pins-same.json -out $X/plan-one-landed.json
"$KIT" affected -links $X/links-both-landed.json -evidence $X/runs.json -pins $X/pins-same.json -out $X/plan-both-landed.json
"$KIT" affected -links $X/links-both-landed.json -evidence $X/runs.json -pins $X/pins-new-build.json -out $X/plan-new-build.json
python - $X <<'PY'
import json, sys
for n in ("one-landed", "both-landed", "new-build"):
    p = json.load(open(f"{sys.argv[1]}/plan-{n}.json", encoding="utf8"))
    print(n, {k: len(v) for k, v in p.items()}, "waiting", p["waiting"][:6], "reuse", p["reuse"], [x for x in p["run"] if x["journey"] == "UJ-CLI-004"])
PY
cat $E/controls.json $E/levels.json | head -c 2500
