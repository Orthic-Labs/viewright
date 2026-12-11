# Contributing to ViewRight

ViewRight is a local-first Tauri 2 desktop app: React, TypeScript, Vite, and Rust. It is proprietary; contributions or fixes should be discussed before public submission.

## Prerequisites

- Node.js 24 LTS. Node 24 is the verified runtime for `pnpm verify`.
- pnpm 12.29.0 (`packageManager` in `package.json`; `engines` requires pnpm 12.29.0 or newer). Run it under Node 26.15.0.
- Do not use the default `pnpm` shim on Node 26: it fails with `Cannot use 'in' operator ... integrity` (audit finding M-07). Switch to Node 24 before running any `pnpm` command.
- Rust stable with `rustfmt` and `clippy`
- Platform dependencies required by Tauri for your operating system

Install dependencies with:

```powershell
pnpm install --frozen-lockfile
```

## Run and verify

- `pnpm dev` starts the browser renderer.
- `pnpm dev:tauri` starts the desktop shell with hot reload.
- `pnpm qa:browser` starts the hidden browser-QA server. It enables `?qa=1` deterministic IPC mocks; stop it with `pnpm qa:browser:stop`.
- `pnpm verify` is the release/audit gate: TypeScript, Vitest, regression guards, Vite build, Rust fmt/check/test/clippy, and production dependency audit.

Do not build an installer for ordinary fixes. Use focused tests, browser QA, or `pnpm verify`; build installers only for release/distribution work or when installed-artifact behavior is the issue.

## Security invariants

- Files must be opened or saved through the Rust PathBroker. Never add a renderer path read/write bypass.
- Interactive HTML and MDX run in opaque-origin sandboxes. Do not add `allow-same-origin` or route user HTML through the main app WebView.
- Binary document viewers receive revocable stream tokens, not filesystem paths.
- Keep user-driven network behavior explicit. Do not add telemetry or background file/network access.
- Preserve the typed Tauri bridge and its command-level authorization checks.

## Tests and changes

Write a failing focused test before behavior changes. Preserve the existing dirty working tree: do not reset, revert, or overwrite unrelated changes. Run the narrow suite first, then the relevant verification gate.
