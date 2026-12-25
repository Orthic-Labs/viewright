# Contributing to ViewRight

ViewRight is a local-first Tauri 2 desktop app: React, TypeScript, Vite, and Rust. It is open source under the [Apache License 2.0](LICENSE); unless you state otherwise, a contribution you submit is licensed under the same terms (section 5).

## Prerequisites

- Node.js. This repository pins no Node version (no `.nvmrc`, no `engines.node` in `package.json`).
- pnpm 12.29.0 (`packageManager` in `package.json`; `engines` requires pnpm 12.29.0 or newer).
- Rust stable with `rustfmt` and `clippy`
- Platform dependencies required by Tauri for your operating system
- The `gate` command (`gate doctor` checks machine health).

Install dependencies with:

```powershell
pnpm install --frozen-lockfile
```

## Where the code lives

Most of the app's logic is in [RightKit](https://github.com/bogusyogi/rightkit), the shared packages this repository pins. A change to how a document is read, edited, saved or searched usually belongs there; this repository holds screens, styles, wording and configuration.

## Scripts

The scripts in `package.json`:

- `pnpm run build` runs `gate build . --workspace src-tauri`.
- `pnpm run typecheck` runs `tsc --noEmit`.
- `pnpm run release:truth` runs `scripts/check-release-truth.mjs`.
- `pnpm run package` runs `right-release package --platform win`; `pnpm run package:mac` runs `right-release package --platform mac`. Use these only for release work.

For a change, run the checks in [README.md](README.md#checks): `pnpm exec tsc --noEmit`, `pnpm exec biome lint <changed files>`, `gate preflight .`, then `gate build . --workspace src-tauri`.

Do not build an installer for ordinary fixes. Build installers only for release or distribution work, or when installed-app behaviour is the issue.

## Security invariants

- Files must be opened or saved through the Rust PathBroker. Never add a renderer path read/write bypass.
- Interactive HTML and MDX run in opaque-origin sandboxes. Do not add `allow-same-origin` or route user HTML through the main app WebView.
- Binary document viewers receive revocable stream tokens, not filesystem paths.
- Keep user-driven network behavior explicit. Do not add telemetry or background file/network access.
- Preserve the typed Tauri bridge and its command-level authorization checks.

## Tests and changes

Behaviour is tested by journeys on the real app: Go tests in `qa/go/journeys` against `viewright-dev`; see [docs/TESTING.md](docs/TESTING.md) ("Journeys") for how to run them. QA code is written in Go only. Run the journey for the area you changed, then the gate.
