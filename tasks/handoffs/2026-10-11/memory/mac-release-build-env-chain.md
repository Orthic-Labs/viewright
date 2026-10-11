---
name: mac-release-build-env-chain
description: How to build the signed/notarized viewright mac DMG from an agent shell without the env whack-a-mole
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 55002cee-ac05-4599-b31b-9858fc8fdc67
  modified: 2026-08-18T21:33:43.528Z
---

Building the viewright signed+notarized mac DMG is ONE documented command: `pnpm run build:mac`. The only reason it fails in an agent shell is a missing environment, and the fix is NEVER hand-set env vars or `.npmrc` hacks.

**Fix:** source the full login profile chain in this order, then run the plain command:
`source ~/.zshenv` (keychain secrets incl APPLE_API_KEY) → `source ~/.zprofile` (PNPM_HOME, RIGHT_RELEASE_CACHE_ROOT, RIGHTKIT_*) → `source ~/.zshrc` (APPLE_API_ISSUER, APPLE_API_KEY_PATH). Sourcing Adrian's real profile is bootstrapping; inventing values is forbidden (see docs/rules/rightkit.md).

**Each missing piece fails differently — all are unbootstrapped-shell symptoms, not tooling defects:**
- Missing PNPM_HOME → `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`. Root cause runs deeper: if you ever ran `pnpm install` from an UNBOOTSTRAPPED agent shell, node_modules got linked against the boot-volume store (`~/Library/pnpm/store/v11`) instead of the external one (`/Volumes/D/.build-home/adrdsouza/pnpm/store/v11`). right-release then runs pnpm against the external store, sees the mismatch (check `node_modules/.modules.yaml` storeDir), and wants to purge. FIX: with the full chain sourced, run `pnpm install --config.confirmModulesPurge=false` ONCE to relink against the correct store; then `build:mac`'s frozen install is a clean no-op. Never run a bare `pnpm install` from an unbootstrapped shell — it poisons node_modules.
- Missing RIGHT_RELEASE_CACHE_ROOT → `managed agent request has conflicting CARGO_HOME` (also needs rightkit >=0.2.65; 0.2.64 also had a target-bridge vs managed-broker conflict).
- Missing APPLE_API_* trio → notarization skipped / preflight abort.

Reference doc: `heardright/docs/RIGHT_RELEASE_BUILD_UPLOAD.md` (shared right-release procedure). viewright's own: `docs/MAC-RELEASE-HANDOFF.md`, `docs/SIGNING.md`. Doctor also fails on a dirty tree by design (commit/stash first). Related: [[verify-by-reading-not-grepping]].
