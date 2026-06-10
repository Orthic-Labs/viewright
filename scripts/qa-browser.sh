#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE="$ROOT/.cache/qa-browser"
LOG="$CACHE/server.log"
PID_FILE="$CACHE/pid.txt"
PORT_FILE="$CACHE/port.txt"
URL_FILE="$CACHE/url.txt"

mkdir -p "$CACHE"

if [[ -f "$PID_FILE" ]]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [[ -n "$OLD_PID" ]] && kill -0 "$OLD_PID" 2>/dev/null; then
    if [[ -f "$URL_FILE" ]]; then
      echo "ViewRight QA already running: $(cat "$URL_FILE")"
    else
      echo "ViewRight QA already running with PID $OLD_PID"
    fi
    exit 0
  fi
fi

PORT="${VIEWRIGHT_QA_PORT:-}"
if [[ -z "$PORT" ]]; then
  for candidate in $(seq 1422 1621); do
    if ! nc -z 127.0.0.1 "$candidate" >/dev/null 2>&1; then
      PORT="$candidate"
      break
    fi
  done
  if [[ -z "$PORT" ]]; then
    echo "No free loopback port found from 1422 to 1621." >&2
    exit 1
  fi
fi

URL="http://127.0.0.1:${PORT}/?qa=1"
rm -f "$LOG" "$PID_FILE" "$PORT_FILE" "$URL_FILE"

(
  cd "$ROOT"
  VITE_VIEWRIGHT_BROWSER_QA=1 VITE_PORT="$PORT" node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$PORT" --strictPort
) >"$LOG" 2>&1 &
PID="$!"

echo "$PID" > "$PID_FILE"
echo "$PORT" > "$PORT_FILE"
echo "$URL" > "$URL_FILE"

cleanup_failed_start() {
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID" 2>/dev/null || true
  fi
}
trap cleanup_failed_start ERR

node - "$URL" <<'NODE'
const url = process.argv[2];
const deadline = Date.now() + 30000;
let last = "";
(async () => {
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      last = `${res.status} ${res.statusText}`;
    } catch (error) {
      last = error && error.message ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  console.error(`Timed out waiting for ${url}: ${last}`);
  process.exit(1);
})();
NODE

trap - ERR
echo "ViewRight QA URL: $URL"
echo "ViewRight QA PID: $PID"
echo "ViewRight QA log: $LOG"
