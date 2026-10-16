#!/usr/bin/env bash
# Real-app functional QA (src-tauri/qa-e2e/tests) against the debug `qa-native` build.
# Not the installed package. Run from the user's login session: macOS `open` needs a GUI session,
# so the tests are built through the broker and the binaries are executed here (as rightkit's
# scripts/run-ui-tests.sh does) instead of `rightkit cargo test`.
#
#   scripts/qa-native.sh                 all functional scenarios: pdf_edit, shell, formats, upgrade
#   scripts/qa-native.sh <scenario>      one scenario: pdf_edit | shell | formats | upgrade
#   VIEWRIGHT_QA_VISUAL=1 scripts/qa-native.sh ...   also capture screenshots (audit evidence)
#
# Steps: 1. rightkit cargo build --manifest-path src-tauri/Cargo.toml --features qa-native
#        2. VIEWRIGHT_QA_BIN=<built viewright> rightkit cargo test --manifest-path src-tauri/qa-e2e/Cargo.toml
#           --test <scenario> --no-run, then run each printed test executable directly.
#
# Windows: run the same steps from Git Bash (or by hand), with viewright.exe.
set -euo pipefail
cd "$(dirname "$0")/.."

all_scenarios=(pdf_edit shell formats upgrade)
if [ "$#" -gt 1 ]; then
  echo "usage: scripts/qa-native.sh [pdf_edit|shell|formats|upgrade]" >&2
  exit 2
fi
if [ "$#" -eq 1 ]; then
  case "$1" in
    pdf_edit|shell|formats|upgrade) scenarios=("$1") ;;
    *) echo "qa-native: unknown scenario '$1' (pdf_edit|shell|formats|upgrade)" >&2; exit 2 ;;
  esac
else
  scenarios=("${all_scenarios[@]}")
fi

# custom-protocol embeds ../dist at compile time.
pnpm build

build_out="$(rightkit cargo build --manifest-path src-tauri/Cargo.toml --features qa-native --message-format=json 2>&1)" \
  || { printf '%s\n' "$build_out" >&2; exit 1; }
app_bin="$(printf '%s\n' "$build_out" | sed -n 's/.*"executable":"\([^"]*viewright\(\.exe\)\{0,1\}\)".*/\1/p' | tail -n 1)"
[ -n "$app_bin" ] || { printf '%s\n' "$build_out" >&2; echo "qa-native: could not find the built viewright binary; set VIEWRIGHT_QA_BIN" >&2; exit 1; }
# Stage the binary at a fixed path (macOS keys privacy grants to path + identity); keep one .previous copy.
case "$(uname -s)" in
  Darwin) qa_dir="$HOME/Library/Caches/ViewRightDev/qa"; qa_name="viewright" ;;
  MINGW*|MSYS*|CYGWIN*) qa_dir="$(cygpath -u "${LOCALAPPDATA:-$USERPROFILE/AppData/Local}")/ViewRightDev/qa"; qa_name="viewright.exe" ;;
  *) qa_dir="${XDG_CACHE_HOME:-$HOME/.cache}/ViewRightDev/qa"; qa_name="viewright" ;;
esac
if [ -z "${VIEWRIGHT_QA_BIN:-}" ]; then
  mkdir -p "$qa_dir"
  staged="$qa_dir/$qa_name"
  if [ -f "$staged" ]; then cp -f "$staged" "$staged.previous"; fi
  cp -f "$app_bin" "$staged.next"
  chmod 755 "$staged.next"
  mv -f "$staged.next" "$staged"
  VIEWRIGHT_QA_BIN="$staged"
fi
export VIEWRIGHT_QA_BIN
echo "qa-native: app $VIEWRIGHT_QA_BIN"

status=0
for qa_test in "${scenarios[@]}"; do
  test_out="$(rightkit cargo test --manifest-path src-tauri/qa-e2e/Cargo.toml --test "$qa_test" --no-run 2>&1)" \
    || { printf '%s\n' "$test_out" >&2; exit 1; }
  bins="$(printf '%s\n' "$test_out" | sed -n 's/.*Executable [^(]*(\(.*\))$/\1/p')"
  [ -n "$bins" ] || { printf '%s\n' "$test_out" >&2; echo "qa-native: no test executable built for $qa_test" >&2; exit 1; }
  for b in $bins; do
    echo "qa-native: $qa_test $b"
    "$b" --nocapture || status=$?
  done
done
exit "$status"
