#!/usr/bin/env bash
# Real-app PDF edit QA (src-tauri/qa-e2e/tests/pdf_edit.rs) against the debug `qa-native` build.
# Not the installed package. Run from the user's login session: macOS `open` needs a GUI session,
# so the test is built through the broker and the binary is executed here (as rightkit's
# scripts/run-ui-tests.sh does) instead of `rightkit cargo test`.
#
#   1. rightkit cargo build --manifest-path src-tauri/Cargo.toml --features qa-native
#   2. VIEWRIGHT_QA_BIN=<built viewright> rightkit cargo test --manifest-path src-tauri/qa-e2e/Cargo.toml
#      --test pdf_edit --no-run, then run the printed test executable directly.
#
# Windows: run the same two steps from Git Bash (or by hand), with viewright.exe.
set -euo pipefail
cd "$(dirname "$0")/.."

# Which scenario under src-tauri/qa-e2e/tests to run: pdf_edit (default) or shell.
qa_test="${1:-pdf_edit}"

# custom-protocol embeds ../dist at compile time.
pnpm build

build_out="$(rightkit cargo build --manifest-path src-tauri/Cargo.toml --features qa-native --message-format=json 2>&1)" \
  || { printf '%s\n' "$build_out" >&2; exit 1; }
app_bin="$(printf '%s\n' "$build_out" | sed -n 's/.*"executable":"\([^"]*viewright\(\.exe\)\{0,1\}\)".*/\1/p' | tail -n 1)"
[ -n "$app_bin" ] || { printf '%s\n' "$build_out" >&2; echo "qa-native-pdf: could not find the built viewright binary; set VIEWRIGHT_QA_BIN" >&2; exit 1; }
export VIEWRIGHT_QA_BIN="${VIEWRIGHT_QA_BIN:-$app_bin}"
echo "qa-native-pdf: app $VIEWRIGHT_QA_BIN"

test_out="$(rightkit cargo test --manifest-path src-tauri/qa-e2e/Cargo.toml --test "$qa_test" --no-run 2>&1)" \
  || { printf '%s\n' "$test_out" >&2; exit 1; }
bins="$(printf '%s\n' "$test_out" | sed -n 's/.*Executable [^(]*(\(.*\))$/\1/p')"
[ -n "$bins" ] || { printf '%s\n' "$test_out" >&2; echo "qa-native-pdf: no test executable built" >&2; exit 1; }
# RIGHTKIT GAP (2026-10-11): rightkit-qa 0.2.16 refuses to start while the shared QA root
# (/private/tmp/rightkit-qa, all apps) holds more than 4 GB, so another app's old homes block
# ViewRight's scenarios. Raise the cap for this run unless the caller set one. Remove when
# rightkit-qa has its per-product cap.
export RIGHTKIT_QA_ROOT_CAP_BYTES="${RIGHTKIT_QA_ROOT_CAP_BYTES:-8000000000}"
status=0
for b in $bins; do
  echo "qa-native-pdf: $b"
  "$b" --nocapture || status=$?
done
exit "$status"
