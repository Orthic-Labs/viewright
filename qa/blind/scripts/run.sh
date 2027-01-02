# Stage 5. Runs the frozen tests on the programs Gate stored for the checked-out commit.
# usage: run.sh OUT_DIR   (from the ViewRight checkout; needs gate, node and the stored qa-journeys)
set -u
OUT=$1
mkdir -p "$OUT"
COMMIT=$(git rev-parse HEAD)
case "$(uname)" in
  Darwin) HOME_DIR=/Volumes/D/RustRight/home X= ;;
  *) HOME_DIR=D:/RustRightGate/home X=.exe ;;
esac
for w in qa-blind viewright-dev viewright-cli; do
  gate stored . --commit "$COMMIT" --to build --workspace $w > "$OUT/stored-$w.json" &
done
wait
stored() { # record, program name -> its path
  python -c "
import json, sys
for w in json.load(open(sys.argv[1]))['workspaces'].values():
  for s in w['stored']:
    for n in s['sha256']:
      if n.split('/')[-1].split('.')[0] == sys.argv[2]:
        print(s['folder'].replace(chr(92), '/') + '/' + n); sys.exit()" "$1" "$2" | tr -d '\r'
}
BLIND_ENGINE=$(stored "$OUT/stored-viewright-dev.json" viewright-dev)
BLIND_CLI=$(stored "$OUT/stored-viewright-cli.json" viewright-cli)
BLIND_NODE=$(command -v node)
case "$(uname)" in
  Darwin) BLIND_INPUT=$PWD ;;
  *) BLIND_INPUT=$(cygpath -m "$PWD") BLIND_NODE=$(cygpath -m "$BLIND_NODE") ;;
esac
[ -f "$BLIND_NODE$X" ] && BLIND_NODE=$BLIND_NODE$X
BLIND_EVIDENCE=$OUT/evidence.jsonl
export BLIND_ENGINE BLIND_CLI BLIND_NODE BLIND_INPUT BLIND_EVIDENCE
: > "$BLIND_EVIDENCE"
RUNNER=$(ls -t "$HOME_DIR"/artifacts/*/qa-journeys$X | head -1)
RECORDS="--stored $OUT/stored-qa-blind.json --stored $OUT/stored-viewright-dev.json --stored $OUT/stored-viewright-cli.json"
IDS=$(python -c "
import re
print(' '.join('--id ' + i for i in re.findall(r'(?m)^id = \"(blind-(?!hold)[a-z]+)\"', open('journeys.toml', encoding='utf8').read())))" | tr -d '\r')
START=$(date +%s)
"$RUNNER" run --root . --commit "$COMMIT" $RECORDS --out "$OUT/run" $IDS > "$OUT/run.txt" 2>&1
echo "run exit $?, $(($(date +%s) - START)) s"
"$RUNNER" verify "$OUT/run/result.json" --root . $RECORDS > "$OUT/verify.txt" 2>&1
echo "verify exit $?"
python - "$BLIND_EVIDENCE" <<'PY'
import collections, json, sys
rows = [json.loads(l) for l in open(sys.argv[1], encoding="utf8")]
print(len(rows), "cases:", dict(collections.Counter(r["result"] for r in rows)))
for r in rows:
    if r["result"] not in ("pass", "unbound"):
        print(json.dumps(r, ensure_ascii=False)[:600])
PY
