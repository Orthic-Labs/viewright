#!/usr/bin/env bash
# Real-app functional QA (src-tauri/qa-e2e/tests) against the debug `qa-native` build.
# Not the installed package. Run from the user's login session: macOS `open` needs a GUI session,
# so the tests are compiled through the broker and the test binaries are executed outside it by
# `rightkit-qa run-tests` (the broker compiles, it does not run end-to-end tests; rule G22) instead
# of `rustright cargo test`.
#
#   scripts/qa-native.sh                 all functional scenarios: pdf_edit, shell, formats, upgrade
#   scripts/qa-native.sh <scenario>      one scenario: pdf_edit | shell | formats | upgrade
#   VIEWRIGHT_QA_VISUAL=1 scripts/qa-native.sh ...   also capture screenshots (audit evidence)
#   VIEWRIGHT_QA_BIN=<path> scripts/qa-native.sh ...  run the scenarios against that viewright binary instead of
#                                         staging the fresh build (a relative path is read from the directory the
#                                         script is run in; the script stops if no such file exists)
#
# Needs rightkit-qa 0.9.1 or later on PATH (`rustright cargo install rightkit-qa --version 0.9.1 --locked`).
#
# Steps: 1. rustright cargo build --manifest-path src-tauri/Cargo.toml --features qa-native
#           (the built viewright is staged at a fixed path unless VIEWRIGHT_QA_BIN is set)
#        2. rightkit-qa run-tests --app viewright --parallel 1 --manifest-path src-tauri/qa-e2e/Cargo.toml
#           --test <scenario>... --env VIEWRIGHT_QA_BIN=<staged viewright> -- --nocapture
#           One compile through the broker, then each scenario binary runs outside it, one at a
#           time (they share one desktop session), in package and target order. The run leaves a
#           receipt (path on its last line). Exit 0 all passed, 1 a scenario failed, 2 setup error,
#           3 compile failed.
#
# Windows: run the same steps from Git Bash (or by hand), with viewright.exe.
set -euo pipefail
# The test binaries run from src-tauri/qa-e2e, so a caller-supplied relative VIEWRIGHT_QA_BIN is made absolute
# against the directory the script was started in, before the cd below.
invocation_dir="$PWD"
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

command -v rightkit-qa >/dev/null 2>&1 \
  || { echo "qa-native: rightkit-qa 0.9.1 or later is not on PATH (rustright cargo install rightkit-qa --version 0.9.1 --locked)" >&2; exit 2; }

# A caller-supplied app binary is checked here, before the build, as an absolute path (see invocation_dir).
if [ -n "${VIEWRIGHT_QA_BIN:-}" ]; then
  case "$VIEWRIGHT_QA_BIN" in
    /*|[A-Za-z]:[\\/]*) ;;
    *) VIEWRIGHT_QA_BIN="$invocation_dir/$VIEWRIGHT_QA_BIN" ;;
  esac
  [ -f "$VIEWRIGHT_QA_BIN" ] \
    || { echo "qa-native: VIEWRIGHT_QA_BIN is not a file: $VIEWRIGHT_QA_BIN" >&2; exit 2; }
fi

# custom-protocol embeds ../dist at compile time.
pnpm build

build_out="$(rustright cargo build --manifest-path src-tauri/Cargo.toml --features qa-native --message-format=json 2>&1)" \
  || { printf '%s\n' "$build_out" >&2; exit 1; }
app_bin="$(printf '%s\n' "$build_out" | sed -n 's/.*"executable":"\([^"]*viewright\(\.exe\)\{0,1\}\)".*/\1/p' | tail -n 1)"
[ -n "$app_bin" ] || { printf '%s\n' "$build_out" >&2; echo "qa-native: could not find the built viewright binary; set VIEWRIGHT_QA_BIN" >&2; exit 1; }
# Stage the binary at a fixed path (macOS keys privacy grants to path + identity), replaced in place with no backup copy.
case "$(uname -s)" in
  Darwin) qa_dir="/Volumes/D/.viewright-dev/qa"; qa_name="viewright" ;;
  MINGW*|MSYS*|CYGWIN*) qa_dir="/d/.viewright-dev/qa"; qa_name="viewright.exe" ;;
  *) qa_dir="${XDG_CACHE_HOME:-$HOME/.cache}/ViewRightDev/qa"; qa_name="viewright" ;;
esac
if [ -z "${VIEWRIGHT_QA_BIN:-}" ]; then
  mkdir -p "$qa_dir"
  staged="$qa_dir/$qa_name"
  cp -f "$app_bin" "$staged.next"
  chmod 755 "$staged.next"
  mv -f "$staged.next" "$staged"
  VIEWRIGHT_QA_BIN="$staged"
fi
export VIEWRIGHT_QA_BIN
echo "qa-native: app $VIEWRIGHT_QA_BIN"

run_tests_args=()
for qa_test in "${scenarios[@]}"; do
  run_tests_args+=(--test "$qa_test")
done
exec rightkit-qa run-tests --app viewright --parallel 1 \
  --manifest-path src-tauri/qa-e2e/Cargo.toml "${run_tests_args[@]}" \
  --env VIEWRIGHT_QA_BIN="$VIEWRIGHT_QA_BIN" -- --nocapture
