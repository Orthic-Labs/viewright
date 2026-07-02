#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE="$ROOT/.cache/qa-browser"
LOG="$CACHE/server.log"
PID_FILE="$CACHE/pid.txt"
PID_KIND_FILE="$CACHE/pid-kind.txt"
PORT_FILE="$CACHE/port.txt"
URL_FILE="$CACHE/url.txt"

windows_path_to_wsl() {
  local path="${1//$'\r'/}"
  path="${path//\\//}"
  if [[ "$path" =~ ^([A-Za-z]):/(.*)$ ]]; then
    local drive
    drive="$(printf '%s' "${BASH_REMATCH[1]}" | tr '[:upper:]' '[:lower:]')"
    printf '/mnt/%s/%s\n' "$drive" "${BASH_REMATCH[2]}"
  else
    printf '%s\n' "$path"
  fi
}

to_windows_path() {
  if command -v wslpath >/dev/null 2>&1; then
    wslpath -w "$1"
    return 0
  fi
  local path="$1"
  if [[ "$path" =~ ^/mnt/([A-Za-z])/(.*)$ ]]; then
    local drive
    drive="$(printf '%s' "${BASH_REMATCH[1]}" | tr '[:lower:]' '[:upper:]')"
    local rest="${BASH_REMATCH[2]//\//\\}"
    printf '%s:\\%s\n' "$drive" "$rest"
    return 0
  fi
  printf '%s\n' "$path"
}

resolve_node() {
  if [[ -n "${NODE:-}" && -x "${NODE:-}" ]]; then
    printf '%s\n' "$NODE"
    return 0
  fi
  if [[ -n "${npm_node_execpath:-}" ]]; then
    local npm_node
    npm_node="$(windows_path_to_wsl "$npm_node_execpath")"
    if [[ -x "$npm_node" ]]; then
      printf '%s\n' "$npm_node"
      return 0
    fi
  fi
  local path_entry
  IFS=':' read -ra PATH_ENTRIES <<<"${PATH:-}"
  for path_entry in "${PATH_ENTRIES[@]}"; do
    if [[ "$path_entry" == *codex-primary-runtime* && "$path_entry" == */dependencies/bin* ]]; then
      local path_node="${path_entry%/bin}/node/bin/node.exe"
      if [[ -x "$path_node" ]]; then
        printf '%s\n' "$path_node"
        return 0
      fi
    fi
  done
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi
  if command -v node.exe >/dev/null 2>&1; then
    command -v node.exe
    return 0
  fi
  if command -v powershell.exe >/dev/null 2>&1; then
    local bundled_node
    bundled_node="$(powershell.exe -NoProfile -Command "\$env:Path -split ';' | Where-Object { \$_ -like '*codex-primary-runtime*\\dependencies\\bin' } | Select-Object -First 1 | ForEach-Object { \$deps = Split-Path \$_ -Parent; \$candidate = Join-Path \$deps 'node\bin\node.exe'; if (Test-Path \$candidate) { \$candidate } }" 2>/dev/null | tr -d '\r' | tail -n 1)"
    if [[ -n "$bundled_node" ]]; then
      local bundled_wsl_node
      bundled_wsl_node="$(windows_path_to_wsl "$bundled_node")"
      if [[ -x "$bundled_wsl_node" ]]; then
        printf '%s\n' "$bundled_wsl_node"
        return 0
      fi
    fi

    local win_node
    win_node="$(powershell.exe -NoProfile -Command "(Get-Command node.exe -ErrorAction SilentlyContinue).Source" 2>/dev/null | tr -d '\r' | tail -n 1)"
    if [[ -n "$win_node" ]]; then
      local wsl_node
      wsl_node="$(windows_path_to_wsl "$win_node")"
      if [[ -x "$wsl_node" ]]; then
        printf '%s\n' "$wsl_node"
        return 0
      fi
    fi
  fi
  for candidate in /mnt/c/nvm4w/nodejs/node.exe /c/nvm4w/nodejs/node.exe; do
    if [[ -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

start_server() {
  if [[ "$NODE_BIN" == *.exe && -x "$NODE_BIN" ]] && command -v powershell.exe >/dev/null 2>&1; then
    local win_node win_root win_log win_err cmd_line ps_script
    win_node="$(to_windows_path "$NODE_BIN")"
    win_root="$(to_windows_path "$ROOT")"
    win_log="$(to_windows_path "$LOG")"
    win_err="$(to_windows_path "$CACHE/server.err.log")"
    cmd_line="cd /d \"$win_root\" && set \"VITE_VIEWRIGHT_BROWSER_QA=1\" && set \"VITE_PORT=$PORT\" && \"$win_node\" ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port $PORT --strictPort > \"$win_log\" 2> \"$win_err\""
    ps_script="\$p = Start-Process -FilePath \$env:ComSpec -ArgumentList @('/d','/s','/c','$cmd_line') -WindowStyle Hidden -PassThru; Write-Output \$p.Id"
    powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ps_script" | tr -d '\r' | tail -n 1
    return 0
  fi

  (
    cd "$ROOT"
    VITE_VIEWRIGHT_BROWSER_QA=1 VITE_PORT="$PORT" "$NODE_BIN" ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$PORT" --strictPort
  ) >"$LOG" 2>&1 &
  printf '%s\n' "$!"
}

stop_started_server() {
  if [[ "${PID_KIND:-}" == "windows" ]] && command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "taskkill /PID $PID /T /F | Out-Null; Get-NetTCPConnection -LocalPort $PORT -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id \$_ -Force -ErrorAction SilentlyContinue }" >/dev/null 2>&1 || true
    return
  fi
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID" 2>/dev/null || true
  fi
}

wait_for_port() {
  if command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "\$deadline = (Get-Date).AddSeconds(30); while ((Get-Date) -lt \$deadline) { \$client = [Net.Sockets.TcpClient]::new(); try { \$async = \$client.BeginConnect('127.0.0.1', $PORT, \$null, \$null); if (\$async.AsyncWaitHandle.WaitOne(250)) { \$client.EndConnect(\$async); \$client.Close(); exit 0 } } catch { } finally { \$client.Close() }; Start-Sleep -Milliseconds 250 }; exit 1" >/dev/null 2>&1 && return 0
    echo "Timed out waiting for 127.0.0.1:$PORT to listen." >&2
    return 1
  fi

  local deadline=$((SECONDS + 30))
  while ((SECONDS < deadline)); do
    if (: >"/dev/tcp/127.0.0.1/$PORT") >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
  done
  echo "Timed out waiting for 127.0.0.1:$PORT to listen." >&2
  return 1
}

mkdir -p "$CACHE"
NODE_BIN="$(resolve_node)" || {
  echo "Node.js was not found from bash. Install Node or set NODE=/path/to/node." >&2
  exit 1
}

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
rm -f "$LOG" "$CACHE/server.err.log" "$PID_FILE" "$PID_KIND_FILE" "$PORT_FILE" "$URL_FILE"

PID_KIND="bash"
if [[ "$NODE_BIN" == *.exe && -x "$NODE_BIN" ]] && command -v powershell.exe >/dev/null 2>&1; then
  PID_KIND="windows"
fi
PID="$(start_server)"

echo "$PID" >"$PID_FILE"
echo "$PID_KIND" >"$PID_KIND_FILE"
echo "$PORT" >"$PORT_FILE"
echo "$URL" >"$URL_FILE"

cleanup_failed_start() {
  stop_started_server
}
trap cleanup_failed_start ERR

wait_for_port

trap - ERR
echo "ViewRight QA URL: $URL"
echo "ViewRight QA PID: $PID"
echo "ViewRight QA log: $LOG"
