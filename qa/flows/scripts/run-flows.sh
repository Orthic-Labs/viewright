# Stage 5: runs the terminal journeys on the command-line program Gate stored, through RightKit's qa-journeys.
# Window journeys are not in it: they are on hold (rightkit#4058). usage: run-flows.sh OUT_DIR ATTEMPT [STANDIN refuse|accept]
set -u
OUT=$1 ATTEMPT=$2 MODE=${3:-}
mkdir -p "$OUT"
COMMIT=$(git rev-parse HEAD)
HOME_DIR=D:/RustRightGate/home
# The `open` command reaches the signed-in person's own ViewRight. Nothing may run it here.
python - <<'PY' || exit 3
import json, re, sys
text = "".join(open(f"qa/go/flows/terminal/cli_journeys{x}_test.go", encoding="utf8").read() for x in ("", "_windows"))
bad = [f.split("(")[0] for f in text.split("\nfunc ")[1:] if re.search(r'text: "(open|contract --open)"', f) and not re.search(r"\n\t\tholds:\s+\[\]string\{.", f)]
sys.exit(f"would run open: {bad}" if bad else 0)
PY
for w in qa-go viewright-cli qa-flowkit; do
  gate stored . --commit "$COMMIT" --to build --workspace $w > "$OUT/stored-$w.json" &
done
wait
stored() {
  python -c "
import json, sys
for w in json.load(open(sys.argv[1]))['workspaces'].values():
  for s in w['stored']:
    for n, h in s['sha256'].items():
      if n.split('/')[-1].split('.')[0] == sys.argv[2]:
        print(s['folder'].replace(chr(92), '/') + '/' + n, h); sys.exit()" "$1" "$2" | tr -d '\r'
}
if [ -n "$MODE" ]; then
  read -r UX_CLI UX_CLI_SHA256 <<< "$(stored "$OUT/stored-qa-flowkit.json" standin)"
  export STANDIN=$MODE
else
  read -r UX_CLI UX_CLI_SHA256 <<< "$(stored "$OUT/stored-viewright-cli.json" viewright-cli)"
fi
export UX_CLI UX_CLI_SHA256 UX_ATTEMPT=$ATTEMPT UX_EVIDENCE=$OUT/evidence.jsonl
RUNNER=$(ls -t "$HOME_DIR"/artifacts/*/qa-journeys.exe | head -1)
RECORDS="--stored $OUT/stored-qa-go.json --stored $OUT/stored-viewright-cli.json"
# The runnable journeys go first & alone: the runner gives no verified pass to a run in which anything skipped.
ids() {
  python -c "
import json, re, sys
held = {h['journey'].lower() for h in json.load(open('qa/go/flows/hold.json', encoding='utf8'))}
all = re.findall(r'id = \"flow-(uj-cli-[0-9]+)\"', open('journeys.toml', encoding='utf8').read())
print(' '.join('--id flow-' + i for i in all if (i in held) == (sys.argv[1] == 'held')))" "$1" | tr -d '\r'
}
for part in runnable held; do
  "$RUNNER" run --root . --commit "$COMMIT" $RECORDS --out "$OUT/$part" $(ids $part) > "$OUT/$part.txt" 2>&1
  echo "$part: run exit $?"
  "$RUNNER" verify "$OUT/$part/result.json" --root . $RECORDS > "$OUT/$part-verify.txt" 2>&1
  echo "$part: verify exit $?"
done
python -c "
import json, sys
for l in open(sys.argv[1], encoding='utf8'):
  r = json.loads(l); print(r['journey'], r['result'], 'step', r['step'], '|', r['expected'][:90], '|', r['observed'][:120], '|', (r['error'] or r['reason'])[:170])" "$UX_EVIDENCE"
