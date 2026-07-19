#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Failsafe: reap orphaned builds, yield to a live foreign build, prune build cache.
node "$(dirname "${BASH_SOURCE[0]}")/build-guard.mjs"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "macOS DMG builds must run on macOS." >&2
  exit 1
fi

echo "Building unsigned/unnotarized macOS DMG for local smoke/CI only."
echo "Do not distribute this artifact or call it a release."

pnpm exec tauri build --bundles app,dmg
