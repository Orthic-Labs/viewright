# ViewRight Project Memory

ViewRight lives at `D:\Codex\viewright`.

Current checkpoint: `79a75ac Checkpoint ViewRight app, site, and DOCX vendor`.

## Ground Truth

- Check `state.md` first for current app state and pending work.
- Check `docs/FIND_REPLACE_PLAN.md` for the current find/replace implementation status.
- Check `docs/HANDOVER.md` for a cold-start brief.
- Check `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md` for the next planned audit prompt.

## Current Status

- The Antigravity find/replace task takeover is complete and committed.
- The repo was clean immediately after commit `79a75ac`.
- Vendor DOCX editor files are intentionally tracked for reproducibility.
- `vendor/docx-editor/` should not contain nested `.git`, `.github`, or `node_modules`.
- Site files live under `site/`.

## Verification From Last Checkpoint

- `tsc --noEmit` clean
- `vitest` clean: 13/13
- `vite build` clean, with chunk-size / browser-compat warnings only
- `cargo check` clean, with two existing dead-code warnings

## Important Cautions

- Do not assume ViewRight is release-ready because the repo is committed. It needs a deep-dive audit and real runtime dogfooding.
- Browser QA is the default for ViewRight and sibling Tauri apps. Use a free loopback port, explicit `?qa=1` mocks at the Tauri IPC boundary, and hidden Codex Browser interaction/screenshot flows. Real foreground Tauri windows or native capture are opt-in only when Adrian asks or when the issue genuinely depends on native-window behavior.
- Do not delete or rewrite vendored DOCX packages without checking package path dependencies in `package.json` and `pnpm-lock.yaml`.
- Preserve user and other-agent changes.
- Thread context may be stale. Verify against code before making claims.
