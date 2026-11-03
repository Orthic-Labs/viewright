# Approval request: one compile of ViewRight (for the Orchestrator under Adrian's delegation)

Prepared 2026-11-03 by the ViewRight owner chat. Supersedes the earlier versions. Nothing here has been compiled; only Class A and read-only Oracle passes ran.

## What
One `rightkit-host-gate --to compile` (PowerShell, in `D:\Claude\viewright`) of local commit `a2f3d32c` (a local chain on top of origin/main `ac4b690e`; nothing pushed). Release profile only (`panic = "unwind"`, no dev or debug build, no test-mode features).

## Why it needs a compile
origin/main carries four port commits that were never compiled (`25574e39` rewrote about 25 Rust files). The local chain since then: advisory ledger fix, dependency refresh (react 19.3.1, vite 8.3.5, vitest 5.0.5, tauri 2.12.5, @tauri-apps 2.12.4, mermaid 12.2, plus a lock-wide `cargo update`), `ci/gate.config.json`, `rightkit-document-workspace =0.1.2` (declares `markdown_index`; this was the one proven compile error on main), the suite licence key from `rightkit_license::suite_api` (#392), the app-root folder resolver (#57), the native legal receipt (#388), parity table, QA probe, lint fixes.

## Class A (gate 0.6.31, worktree run 2026-11-03 ~02:15Z; rerun needed on `a2f3d32c` with gate 0.6.32)
164 scans: 162 pass, 2 fail, both host steps: `build-helpers:src-tauri` (tauri-runtime-wry 2.12.3, wry 0.57.1) and `build-helpers:src-tauri/qa-e2e` (encoding_rs 0.8.44, multiversion_no_op 1.0.0) are `RK_BUILD_HELPER_UNTRACED` ("has never been traced on this host"): needs the post-refresh Dell trace (`rightkit-gate trace-build-helpers`), sequenced by the Orchestrator. Repo-side fixes already made: `ci/gate.config.json`, rustfmt order, pnpm audit overrides (undici 7.30.1, zod 4.6.7, happy-dom 21.0.4; audit clean), glib exception dependents.

## Pre-compile bar (GenRight's finding): two read-only Oracle passes over every crate touched
Crates: `viewright` (src-tauri) and `viewright-qa` (src-tauri/qa-e2e). Both passes ran on 2026-11-03 against the tree before commit `a2f3d32c`.
1. **Compiler pass: `cargo check --release` and `cargo test --no-run --release` WILL COMPILE** with the 0.1.2 pin. Verified: `commands/markdown.rs` against 0.1.2's `markdown_index` (`index_markdown_folder(&Path, bool)`, `IndexedMarkdownFolderResult`; `walkdir 2.5.0` is in the lock); `Cargo.lock` `viewright` entry has exactly the 38 dependencies Cargo.toml declares and locked versions meet every pin; `PathGrants` (8 methods), `DocumentBackend` (6), `WorkspaceWatcher` (4) match the published traits and the `RawDocument` literal has all 10 fields; every `rightkit_docs::files` item used exists in 0.1.3; `legal_host.rs` matches shell 0.7.0 and app-settings 0.3.1 (manifest, store, service, trust, `?` conversions, `include_str!` targets); 58 commands in `app_handler!` each have a definition, `APP_COMMANDS` has 133 entries with a permissions toml each including the three `rightkit_legal_receipt_*`; tauri 2.12.5, tauri-build 2.7.4, plugin-dialog 2.8.4, updater 2.14.1, wdio 1.5.1 changed nothing the app calls.
2. **Warnings pass (gate Class B runs `cargo clippy --all-targets --locked -- -D warnings`): 7 confirmed findings, fixed in `a2f3d32c`:** deprecated `TauriUpdateConfig::right_suite` at `license_host.rs:219` and in its test (now `#[allow(deprecated)]` with the reason; the switch to the suite-contract updater key is the updater decision, `settings-licensing-update.md` G1); unused imports in `pdf_bench.rs` when `bench-native` is off (gated); four dropped `#[must_use]` `Outcome`s in qa-e2e (`.require_ran()`). Also rewrote two single-arm `match` as `if let` in `lib.rs` (LIKELY `clippy::single_match`).
   Still "could not decide" by reading: `html_assets.rs:347` and `:379` possible `needless_borrows_for_generic_args` (unchanged code), `lib.rs:338` possible `redundant_closure`; macOS/Linux and feature-gated (`qa-native`, `bench-native`, `dev-native`) builds not reviewed (gate lints the default set only).

## Not covered by reading
Whether Cargo's resolver and `--locked` accept the lock (checked entry by entry only); the behavioural notes below; any run of the installed app.

## Behaviour notes the compile does not test
- `qa-native` no longer enables `rightkit-fs/test-mode` or `rightkit-daemon/test-mode` and needs the dev profile (the shell's `qa-probes` needs debug assertions), which conflicts with the "release only" gate rule; QA-only builds cannot compile under the gate as written. Needs a RightKit decision (asked).
- The web side's QA oracle (`window.__viewrightQaMarkdown`, `projectionCounters`) is gated by the retired browser-QA flag, so it does not exist in an installed qa-native copy; RightKit is defining one standard switch.

## Will-pass verdict
Class A: will pass after the Dell trace of the four build helpers. Compile (`cargo check --release`): will pass by two independent read-only passes; clippy `-D warnings`: should pass for the default set after `a2f3d32c`, with the three undecided items above as the residual risk. Frontend (`tsc`, vite) is not covered by those passes; the TypeScript changes (#388 AppRoot, legal.ts, the dependency refresh) were reviewed by one Oracle pass only (#388) and are otherwise unchecked.

## If it fails
Stop, write the 8-section Build Failure Report (build-release-update C25), and ask again; no retry loop.
