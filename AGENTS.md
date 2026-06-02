# ViewRight Project Memory

ViewRight lives at `D:\Claude\viewright`.

Current checkpoint: latest `main`. Verify with `git log -1 --oneline`; as of 2026-06-02 the last committed checkpoint is `d4134f0 fix: repaint blank scanned pdf pages` (after a run of PDF rendering + brand file-association fixes, themselves after `dec3e11 fix: enforce accessible local themes`).

> **Pending uncommitted work (2026-06-02):** a PDF scanned-page rendering fix + audit-driven cleanup are in the working tree. Run `git status --short` before editing. Details in `CLAUDE.md` → "2026-06-02 session".

## Ground Truth

- Check `state.md` first for current app state and pending work.
- Check `docs/FIND_REPLACE_PLAN.md` for the current find/replace implementation status.
- Check `docs/HANDOVER.md` for a cold-start brief.
- Check `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md` for the next planned audit prompt.

## Current Status

- The Antigravity find/replace task takeover is complete and committed; later work added CodeMirror 6 source editing, cross-platform installer workflows, theme/default-brand cleanup, icon refresh, and an AA contrast guard for all local themes.
- Find is unified on the shared `FindBar` (md/html source, markdown preview, interactive HTML, PDF read-only provider, DOCX ProseMirror bridge); match-case + whole-word supported, regex/cross-doc not yet.
- PDF scanned/image pages (JBIG2/JPEG2000/color-managed) render natively — decoder WASM served at a stable `/pdfjs/` path (Vite `pdfjsWasmAssets` plugin). The old `pdfImageFallback.ts` workaround is gone.
- Direction is **view-first**: the rich-text WYSIWYG `.txt` experiment was removed 2026-06-02; txt edits as plain CodeMirror source.
- Vendor DOCX editor files are intentionally tracked for reproducibility.
- Vendor DOCX editor files are intentionally tracked for reproducibility.
- `vendor/docx-editor/` should not contain nested `.git`, `.github`, or `node_modules`.
- Site files live under `site/`.

## Verification From Last Checkpoint

- `pnpm test` clean: 171/171 across 42 files (2026-06-02 working tree, after dead WYSIWYG tests removed; was 149/149 at `dec3e11`)
- `tsc --noEmit` clean · `pnpm build` clean · `cargo check` 0 warnings
- Windows installer build succeeds with `pnpm build:exe`; dev via `pnpm dev:tauri` (hot-reload, no installer)
- GitHub Actions desktop installer workflow is configured for Windows, Linux, Apple Silicon macOS, and Intel macOS; macOS notarization requires Apple Developer credentials.

## Important Cautions

- Do not assume ViewRight is release-ready because the repo is committed. It needs a deep-dive audit and real runtime dogfooding.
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
