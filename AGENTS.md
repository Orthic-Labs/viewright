# ViewRight Project Memory

ViewRight lives at `D:\Claude\viewright`.

Current checkpoint: latest `main`. **Verify the working tip with `git log -1 --oneline`** (doc-sync commits land after code, so a hash here is a milestone, not the tip). Latest verified audit/remediation checkpoints on 2026-06-12 include native macOS build fixes, loopback Browser dogfood, Windows installer smoke evidence, and the full audit-remediation pass recorded in `state.md`. Re-run tests before release claims; counts move with audit regressions.

> **Working tree note (2026-06-04):** source/workflow changes are committed and pushed. Run `git status --short` before editing; local build outputs and user files may still appear as untracked.

## Ground Truth

- Check `state.md` first for current app state and pending work.
- Check `docs/FIND_REPLACE_PLAN.md` for the current find/replace implementation status.
- Check `docs/HANDOVER.md` for a cold-start brief.
- Check `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md` for the next planned audit prompt.

## Current Status

- The Antigravity find/replace task takeover is complete and committed; later work added CodeMirror 6 source editing, cross-platform installer workflows, theme/default-brand cleanup, icon refresh, and an AA contrast guard for all local themes.
- Find is unified on the shared `FindBar` (md/html source, markdown preview, interactive HTML, PDF read-only provider, DOCX ProseMirror bridge); match-case + whole-word supported, cross-document search works across mounted open tabs; regex and filesystem-wide search are not yet built.
- PDF scanned/image pages (JBIG2/JPEG2000/color-managed) render natively — decoder WASM served at a stable `/pdfjs/` path (Vite `pdfjsWasmAssets` plugin). The old `pdfImageFallback.ts` workaround is gone.
- Direction is **view-first**: the rich-text WYSIWYG `.txt` experiment was removed 2026-06-02; txt edits as plain CodeMirror source.
- Vendor DOCX editor files are intentionally tracked for reproducibility.
- `vendor/docx-editor/` should not contain nested `.git`, `.github`, or `node_modules`.
- Site files live under `site/`.

## Verification From Last Checkpoint

- `pnpm exec vitest run`, `cargo test`, `cargo clippy -- -D warnings`, TypeScript, and Vite build were clean in the latest audit pass; re-run before making release claims.
- `pnpm exec tsc --noEmit` clean · `pnpm exec vite build` clean · `cargo check` clean
- Windows installer build succeeds with `pnpm build:exe`; latest local output: `ViewRight_0.1.0_x64-setup.exe`. Dev via `pnpm dev:tauri` (hot-reload, no installer)
- GitHub Actions desktop installer workflow is configured for Windows, Linux, Apple Silicon macOS, and Intel macOS. The 2026-06-03 Apple Silicon and Windows jobs completed successfully; macOS notarization requires Apple Developer credentials.

## Important Cautions

- Do not assume ViewRight is release-ready because the repo is committed. Installed/native desktop dogfood is still needed for broad PDF/DOCX fidelity, image external-edit/save-as, Explorer/Finder default-app behavior after user opt-in, and signed/notarized macOS runtime behavior.
- Browser QA is the default for ViewRight and sibling Tauri apps. Use a free loopback port, explicit `?qa=1` mocks at the Tauri IPC boundary, and hidden Codex Browser interaction/screenshot flows. Real foreground Tauri windows or native capture are opt-in only when Adrian asks or when the issue genuinely depends on native-window behavior.
- Do not delete or rewrite vendored DOCX packages without checking package path dependencies in `package.json` and `pnpm-lock.yaml`.
- Preserve user and other-agent changes.
- Thread context may be stale. Verify against code before making claims.

## GitHub And Cloudflare Automation

- GitHub API access is available through the Windows User environment variable `GH_TOKEN`.
- In PowerShell, load it into the current process with:

```powershell
$env:GH_TOKEN = [Environment]::GetEnvironmentVariable("GH_TOKEN", "User")
$env:GITHUB_TOKEN = $env:GH_TOKEN
```

- Do not print, log, commit, or paste token values. It is fine to print boolean presence checks and API status codes.
- The token is intended for `adrdsouza/viewright` automation: repository metadata, Actions workflow dispatch/status, and Actions secret rotation.
- Cloudflare Pages deploy details live in `docs/CLOUDFLARE_PAGES_DEPLOY.md`.
- The `Deploy Site to Cloudflare Pages` workflow publishes only `site/` to the existing Cloudflare Pages project `viewright`.
