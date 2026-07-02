#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE="$ROOT/.cache/qa-browser"
PID_FILE="$CACHE/pid.txt"
PID_KIND_FILE="$CACHE/pid-kind.txt"

if [[ ! -f "$PID_FILE" ]]; then
  echo "ViewRight QA is not running."
  exit 0
fi

PID="$(cat "$PID_FILE" 2>/dev/null || true)"
PORT="$(cat "$CACHE/port.txt" 2>/dev/null || true)"
if [[ -z "$PID" ]]; then
  rm -f "$PID_FILE" "$PID_KIND_FILE" "$CACHE/port.txt" "$CACHE/url.txt"
  echo "ViewRight QA metadata was empty; cleaned."
  exit 0
fi

PID_KIND="$(cat "$PID_KIND_FILE" 2>/dev/null || true)"

kill_tree() {
  local parent="$1"
  local child
  while IFS= read -r child; do
    [[ -n "$child" ]] || continue
    kill_tree "$child"
  done < <(pgrep -P "$parent" 2>/dev/null || true)
  kill "$parent" 2>/dev/null || true
}

windows_process_exists() {
  local pid="$1"
  command -v powershell.exe >/dev/null 2>&1 || return 1
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "if (Get-Process -Id $pid -ErrorAction SilentlyContinue) { exit 0 } exit 1" >/dev/null 2>&1
}

stop_windows_process() {
  local pid="$1"
  if command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "taskkill /PID $pid /T /F | Out-Null; if ('$PORT') { Get-NetTCPConnection -LocalPort $PORT -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id \$_ -Force -ErrorAction SilentlyContinue } }" >/dev/null 2>&1 || true
    return
  fi
  if command -v taskkill.exe >/dev/null 2>&1; then
    taskkill.exe /PID "$pid" /T /F >/dev/null 2>&1 || true
  fi
}

if [[ "$PID_KIND" == "windows" ]] && windows_process_exists "$PID"; then
  stop_windows_process "$PID"
  echo "Stopped ViewRight QA Windows PID $PID."
elif kill -0 "$PID" 2>/dev/null; then
  kill_tree "$PID"
  sleep 0.5
  if kill -0 "$PID" 2>/dev/null; then
    kill -9 "$PID" 2>/dev/null || true
  fi
  echo "Stopped ViewRight QA PID $PID."
elif windows_process_exists "$PID"; then
  stop_windows_process "$PID"
  echo "Stopped ViewRight QA Windows PID $PID."
else
  echo "ViewRight QA PID $PID was not running."
fi

rm -f "$PID_FILE" "$PID_KIND_FILE" "$CACHE/port.txt" "$CACHE/url.txt"
