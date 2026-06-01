# ViewRight Project Memory

ViewRight lives at `D:\Claude\viewright`.

Current checkpoint: latest `main`. Verify with `git log -1 --oneline`; as of 2026-06-01 the latest app/theme checkpoint is `dec3e11 fix: enforce accessible local themes`, followed by this docs/installer handoff if present.

## Ground Truth

- Check `state.md` first for current app state and pending work.
- Check `docs/FIND_REPLACE_PLAN.md` for the current find/replace implementation status.
- Check `docs/HANDOVER.md` for a cold-start brief.
- Check `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md` for the next planned audit prompt.

## Current Status

- The Antigravity find/replace task takeover is complete and committed; later work added CodeMirror 6 source editing, cross-platform installer workflows, theme/default-brand cleanup, icon refresh, and an AA contrast guard for all local themes.
- The repo was clean immediately after commit `dec3e11`.
- Vendor DOCX editor files are intentionally tracked for reproducibility.
- `vendor/docx-editor/` should not contain nested `.git`, `.github`, or `node_modules`.
- Site files live under `site/`.

## Verification From Last Checkpoint

- `pnpm test` clean: 149/149
- `pnpm build` clean
- Windows installer build succeeds with `pnpm build:exe`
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
