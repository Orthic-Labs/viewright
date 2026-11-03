# Approval request: one compile of ViewRight (for the Orchestrator under Adrian's delegation)

Prepared 2026-11-03 by the ViewRight owner chat. Supersedes the earlier version of this file. Nothing here has been run beyond Class A.

## What
One `rightkit-host-gate --to compile` (PowerShell, in `D:\Claude\viewright`) of local commit `15892589` (on top of `e17782ea`; both local, unpushed). Release profile only (`panic = "unwind"`, no dev or debug build, no test-mode features).

## Why this commit needs a compile
- origin/main carries four port commits from another session that were never compiled (`25574e39` rewrote about 25 Rust files and says "not compiled on this host (disk)").
- On top of that, local `e17782ea` removes three advisory ignores (lock-only zip fix) and `15892589` is the dependency refresh (react 19.3.1, vite 8.3.5, vitest 5.0.5, tauri 2.12.5, @tauri-apps 2.12.4, mermaid 12.2, radix-select 2.4, plus a lock-wide `cargo update`).

## Class A (gate 0.6.31 installed on the Dell, worktree run 2026-11-03 ~02:15Z, HEAD e17782ea plus the changes now committed in 15892589)
- 164 scans. 162 pass, 2 fail. Both failures are host steps, not repo defects:
  - `build-helpers:src-tauri`: `RK_BUILD_HELPER_UNTRACED` for tauri-runtime-wry 2.12.3 and wry 0.57.1 (updated by the refresh; "has never been traced on this host").
  - `build-helpers:src-tauri/qa-e2e`: `RK_BUILD_HELPER_UNTRACED` for encoding_rs 0.8.44, multiversion_no_op 1.0.0.
- Fixed in this commit, repo-side: `ci/gate.config.json` (`RK_CARGO_WORKSPACE_LIST_MISSING`: lists `src-tauri` and `src-tauri/qa-e2e`); rustfmt import order in five files; pnpm audit's 21 findings (undici, zod, happy-dom: overrides undici 7.30.1, zod 4.6.7, happy-dom 21.0.4, now "No known vulnerabilities found"); glib exception `dependents` for wdio-webdriver 1.5.1.
- Gate's own words: the commit-lookup fix works (`-c safe.directory`).

## Needed before the compile
The post-refresh Dell trace of the build helpers listed above (`rightkit-gate trace-build-helpers`); the Orchestrator sequences it. Until then Class A stays red on those two scans and nothing compiles.

## What I traced by reading, instead of compiling
- Every npm and crate bump is a patch or minor. Direct crate changes: tauri 2.12.4 to 2.12.5, tauri-build 2.7.4, plugin-dialog 2.8.4, wdio-webdriver 1.5.1, updater 2.14.1, libc 0.2.191. `src-tauri/src` has no call into `rfd`, `ico` or other transitive minors.
- The only source edits since origin/main are rustfmt import reorders (5 files, 6 lines).
- Not traced: whether the uncompiled port commit `25574e39` compiles (that is the point of this compile), and the minor-bump changelogs (GitHub rate limit; inferred from version numbers).

## Read-trace of the four uncompiled port commits (Oracle review, read-only, 2026-11-03; I re-checked the one defect myself)
**Verdict: will NOT compile as it stands.** One proven error, none other found in the default-feature code `cargo check --release` builds:
- `src-tauri/src/commands/markdown.rs:6` imports `rightkit_document_workspace::markdown_index::{self, IndexedMarkdownFolderResult}` (call at `:49`). The published `rightkit-document-workspace` 0.1.1 (the only published version, 2026-11-01) ships `src/markdown_index.rs` but its `src/lib.rs` has no `pub mod markdown_index` (modules declared: document_io, documents, error, explorer, grants, library, markdown_resources, settings, store, watch). E0432/E0433.
- Fix owner: RightKit. Ask: publish `rightkit-document-workspace` 0.1.2 with `pub mod markdown_index;` (the crate already declares `walkdir` for it); ViewRight then pins `=0.1.2`, no app code change. A local copy of the module in the app is the alternative (copy the file, `use rightkit_document_workspace::WorkspaceError`, add `walkdir = "2.5.0"`, `mod markdown_index;`), but that re-creates app code the commission says to delete, so I have not done it.

Verified OK by reading (evidence for the compile verdict once the defect is fixed):
1. All `mod` declarations resolve (22 in `lib.rs`, 17 in `commands.rs`); 0 references remain to deleted `crate::documents`, `crate::error`, `crate::persistence`, `commands::markdown_index`, `commands::markdown_resources`, removed features or crates.
2. `workspace_host.rs`: `PathGrants` (10 methods), `DocumentBackend` (7), `WorkspaceWatcher` (4) match the published trait signatures exactly; the `rightkit_docs::files` functions they call exist in 0.1.3 with the same signatures; all struct fields used are `pub`.
3. 14 `document_io` and `library` call sites, the `explorer`, `SettingsStore` and `markdown_resources` calls, and the `Db`/`Degraded`/`PinEntry`/`WorkspaceError` re-exports match the 0.1.1 API; `WorkspaceError` has the same 12 variants and `From` impls as the deleted error type (28 uses).
4. `app_handler!` lists 56 commands plus two others, unchanged from be38b24b; names and parameter lists are identical; 58 distinct front-end `invoke` names are covered or are shell commands.
5. `Cargo.toml` against `Cargo.lock`: all 37 direct dependencies satisfy their requirements; every `cfg(feature)` in `src` is declared; no `-D warnings`, no `deny(...)` attributes.
6. cfg gates for Windows and macOS code reference only functions that still exist; `build.rs` and `qa-e2e` changes are consistent (`qa-e2e/Cargo.lock` has rightkit-qa 0.10.0, rightkit-pdf 0.3.4, rightkit-db 0.5.3).
7. tauri shell 0.7.0 breaking changes (`LogsRuntime::clear`, window-error command move) and daemon 0.5.x (`ServiceEvent` variant): 0 uses in the app.
Not verified: `SettingsStore: Sync` (needed by `static STORE: OnceLock<SettingsStore>` at `settings.rs:13`); full bodies of the two RightKit crates; API drift of logs 0.3.7, license 0.2.6, credentials 0.4.3, file-watch 0.4.2, pdf 0.3.4 beyond unchanged call sites; the `qa-native` paths (not compiled by a default `cargo check --release`).
Behaviour notes: `qa-native` no longer enables rightkit-fs/daemon `test-mode` (QA now uses the real `ViewRightDev` folder); the `compile_error!` guards against qa/dev/bench features in release are gone; `qa-native` builds need the dev profile (the shell's `qa-probes` needs debug assertions), which conflicts with the "release only" gate rule, so qa-native cannot be compiled under the gate as written.

## Will-pass verdict
Class A: will pass once the trace runs (only the two host scans remain). Compile: **will fail** until `rightkit-document-workspace` ships `markdown_index` (0.1.2) or the module is copied into the app. origin/main (`ac4b690e`) has the same error, so main is already broken. I am not asking for the compile.

## If it fails
Stop, write the 8-section Build Failure Report (build-release-update C25), and ask again; no retry loop.
