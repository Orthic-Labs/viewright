#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE="$ROOT/.cache/qa-browser"
PID_FILE="$CACHE/pid.txt"

if [[ ! -f "$PID_FILE" ]]; then
  echo "ViewRight QA is not running."
  exit 0
fi

PID="$(cat "$PID_FILE" 2>/dev/null || true)"
if [[ -z "$PID" ]]; then
  rm -f "$PID_FILE" "$CACHE/port.txt" "$CACHE/url.txt"
  echo "ViewRight QA metadata was empty; cleaned."
  exit 0
fi

kill_tree() {
  local parent="$1"
  local child
  while IFS= read -r child; do
    [[ -n "$child" ]] || continue
    kill_tree "$child"
  done < <(pgrep -P "$parent" 2>/dev/null || true)
  kill "$parent" 2>/dev/null || true
}

if kill -0 "$PID" 2>/dev/null; then
  kill_tree "$PID"
  sleep 0.5
  if kill -0 "$PID" 2>/dev/null; then
    kill -9 "$PID" 2>/dev/null || true
  fi
  echo "Stopped ViewRight QA PID $PID."
else
  echo "ViewRight QA PID $PID was not running."
fi

rm -f "$PID_FILE" "$CACHE/port.txt" "$CACHE/url.txt"
