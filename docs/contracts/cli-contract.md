# Headless CLI contract (M22): ViewRight
> **Update 2026-11-03 (Adrian's ruling):** the only test surface is e2e journeys on the installed build, on real data with snapshot/restore. Removed 2026-11-03: all Vitest files, Rust `#[test]`s (unit tests), `scripts/qa-*.mjs` browser journeys and `qa:browser`, the PDF bench (`pdf_bench.rs`, `bench-native`), `qa-e2e/tests/upgrade.rs` and `fixtures/schema-v1.sql`, dev/debug builds, test-mode features and fixture databases. References below to those suites, files or builds describe the pre-2026-11-03 state, not current practice.

Status: draft for adversarial review, 2026-10-29.
Issue: none filed (docs only; the coordinator files the tracking issue).
Scope: the headless command-line contract ViewRight must expose under M22. ViewRight has no CLI today; this contract states the decision, what exists to build on, the proposed shape and tool list, the signing identity of the helper, and the proof. Every tool listed is **proposed**: `SHAPE.md` §12 says each owning lane drafts its own manifest, and ViewRight's tool list was never enumerated.
Source of each fact: `SHAPE.md` (`scratchpad\contracts\SHAPE.md`, Sage adjudication 2026-10-29; sections cited as `SHAPE §N`); `path:line` in the working tree at `D:\Claude\viewright`, read 2026-10-29; decisions at `D:\Claude\decisions.md:N` (Dell) and `mac-decisions.md:N` (Mac copy); `GATE-CONTRACT.md` = `rightkit` `origin/main:docs/GATE-CONTRACT.md`. Inferred items say so. No build, test, cargo, pnpm, gate or app command was run.
Working tree versus HEAD: HEAD is `4f087ad0`. The files cited here are the same in both; `package.json` (uncommitted scripts) and `.githooks/` do not bear on this contract.

## 1. Purpose and owner's decisions

Purpose: ViewRight is usable by CLI like every other Right app, without the app open for release builds (per the 2026-10-29 decision: "usable in release builds without the app open"), so that Pulse and other apps can call it through `right-ctl`.

- **R1 Every Right app is usable by CLI; M22 is mandatory with no not-applicable path.** Adrian, 2026-10-29 (`D:\Claude\decisions.md:2662-2664`, `mac-decisions.md:2338-2340`, "Every Right app is usable by CLI; Pulse operates every app (Adrian, re-affirmed)"): "Cli for every app, yes." The entry lists his earlier lines: 2026-10-05 "they should all be able to use each other by cli. That's the ecosystem"; 2026-10-12 "the apps … can be called by each other headlessly by CLI"; 2026-10-13 "each app exposes it's own CLI contracts, and can read and interact with other apps cli contracts, all exposed through pulse?"; 2026-10-15 "Didn't we decide we will use CLI for everything?" The decision text: M22 (`rightkit-agent-tools`) stays mandatory for every app; each app exposes its features as a headless CLI contract usable in release builds without the app open; right-ctl calls them; "No app declares M22 not applicable"; the proposal to demote M22 (item 0.6, `rightkit#994`) is rejected.
- **R2 The shape.** `SHAPE §0, §2, §4, §7`: each app's Tauri-free engine binary is its CLI, host-first, serving one versioned self-describing contract. The ViewRight row (`SHAPE §7`): "**new** small CLI; host route app (host); `open <file>`, `contract`. Lazy-loaded engine work can join later (engine-split ruling)." This is a Sage adjudication, not Adrian's own text; Adrian's decision it rests on is R1.
- **R3 Engine split is allowed for ViewRight, designed by RightKit.** Adrian, 2026-10-12, relayed by RightKit (`PENDING.md:85`): "ViewRight may use the engine split too, with everything lazy-loaded on the engine side." Issue #101 (open): the split design is RightKit's; nothing built. The engine rule (memory, Adrian 2026-10-12, via `SHAPE §1`): one RightKit engine kit; apps write no launch, transport or auth code; engines must not refuse other callers.
- **R4 No MCP.** "No mcp", attributed to Adrian, 2026-10-13, by `SHAPE.md:58` (`rightkit-mcp` row); source not located in either `decisions.md`. MCP never satisfies M22.
- **R5 One signing identity per product, every build (E19), helpers included.** Adrian, 2026-10-29 (`GATE-CONTRACT.md:34`): "every build has to have the same signing identity … else how will permissions granted stay the same". `SHAPE §5` applies it to every helper in a bundle.
- **R6 QA never ships.** `workspace.md:48` and Adrian's 2026-10-15 consolidation (`D:\Claude\decisions.md:156-157`): QA control belongs to the dev-only `rightkit-qa`; automation ships only in apps that control other apps, never in a target app. The CLI is not QA control.
- **R7 No clipboard, dictation or credential tools** through the CLI (`SHAPE §3`, agent-tools "Never" column).
- **R8 Workspace-wide:** separate products per OS (new rule 3): the CLI ships in each OS's product and versions with it. Publication through CI by default (new rule 4). See `build-release-update.md` R8, R9.

### 1.0 Entries folded in from the decisions register

- **M2.21 Ask-less operation** (lines 144-148; Adrian, 2026-10-15): "stop asking me questions a that can be solved either by you or by Astra on codex cli". The CLI approval classes (`yes`, `in_app`) are product rules for effects, not questions to Adrian.
- **M318 SellRight exempt** (`migration-workspace-rules.md:81-83`; not in either `decisions.md` copy at this date; Adrian, 2026-10-29): "Sellright is exempt from all work, it's not an app, doesn't apply to rk at all." ViewRight is an app, so M22 applies.
- No ViewRight migration entry (ids 42, 43, 44, 49, 64, 129, 130.0, 155) concerns the CLI.

### 1.1 Contradictions

- **CONTRADICTS R1.** `rightkit-mandatory.json:8` declares `notApplicable.M22`: "ViewRight has no agent surface: no MCP server, no agent control service and no daemon for rightkit-agent-tools to drive ... per-app ratification tracked in bogusyogi/rightkit#994." `rightkit-mandatory.json:10-13` sets `M22: {role: "absent", entrypoints: []}`. `docs/rightkit-exceptions/M22.md:5` repeats it ("Declared not applicable") and `:8` says "No ownership exception is needed." The decision says no app declares M22 not applicable and #994's demotion is rejected (`SHAPE §6, §8` delete "all `notApplicable.M22` declarations", including ViewRight's). The reasoning in the manifest (no MCP, no daemon) is also not the test: the test is a headless CLI contract.

## 2. Findings

| # | Defect | Evidence | Effect |
|---|---|---|---|
| D1a | CONTRADICTS R1: the first surface is host-only (`open`, `status`, `contract`), so only `contract` works with the app closed. | `SHAPE.md:161`; `decisions.md:2664` | See G9. |
| D1b | CONTRADICTS C3 and C6: ViewRight declares no local service. | `rightkit-mandatory.json:4-7` (M3, M4 N/A; M7 "hosts and consumes no local service") | See G8. |
| D1 | CONTRADICTS R1: the M22 not-applicable declaration. | `rightkit-mandatory.json:8,10-13`; `docs/rightkit-exceptions/M22.md:5,8`; `D:\Claude\decisions.md:2662-2664` | The manifest will be refused once the record is enforcing (`SHAPE §6`: role must be `host` or `both`; entrypoints `cli` and `contract`). |
| D2 | ViewRight has no CLI binary. | `src-tauri/Cargo.toml:14-16` (one `[[bin]]`, `viewright` from `src/main.rs`); `src-tauri/src/main.rs:4-9` (run OCR worker if requested, else `viewright_lib::run()`) | Nothing can answer `contract --json` or `--help`. |
| D3 | The main executable cannot be the CLI on Windows. | `src-tauri/src/main.rs:2` (`#![windows_subsystem = "windows"]`); `D:\Claude\decisions.md:260` (every app sets `windows_subsystem = "windows"` unconditionally) | stdout and stderr are detached on Windows, the reason `SHAPE §2` rejects option C. A separate console-subsystem binary is needed. |
| D4 | No installed-app registry entry or CLI path for ViewRight. | `SHAPE §4` (registry `<suite>/shared/apps/<app>.json` written by installer step); no writer in `src-tauri/src` (grep: no `shared/apps` registry write; `rightkit_daemon` is used for roots only, `rightkit-mandatory.json:6`) | `right-ctl --list` would not show ViewRight (inferred). |
| D5 | `open` today is the GUI exe with argv, and it has no machine-readable result. | `src-tauri/src/lib.rs:184-200` (`seeded_open_paths`: launch argv files); `lib.rs:353,372` (single-instance, `on_second_instance`); `src-tauri/src/app_lifecycle.rs:22` (second-launch argv routed by the shell's `open_paths::deliver_argv`, `:12-16`); macOS opens arrive as Apple events, not argv (`app_lifecycle.rs:35`) | A caller can start the app with a path, but gets no exit status, no tab id, no error. This is the `host` route `SHAPE §7` names. |
| D6 | Headless-capable Rust exists but is wired to Tauri commands and the path broker. | `src-tauri/build.rs:63-` `APP_COMMANDS` (`read_document` `:130`, `file_fingerprint`, `inspect_pdf_page`, `list_pdf_fonts`, `ocr_page`, `rightkit_pdf_*`, `index_markdown_folder`, `inspect_markdown_resources`, `explorer_list_dir`); `src-tauri/src/commands/document_io.rs:11` (`read_document`), `src-tauri/src/documents.rs:192` (`format_of`), limits `:10-12` (text 20 MB, binary 150 MB, image 50 MB) | Reading, format detection, fingerprints and PDF inspection could run in a small binary, but each now takes `State<PathBroker>` or an `AppHandle` (e.g. `src-tauri/src/commands/pdf_adapter.rs:106` `read_authorized_pdf_bytes(broker, ...)`). Extracting them is engine-split work (R3, #101). |
| D7 | Markdown-to-HTML, export and conversion run in the renderer, not Rust. | `src/documents/markdown/exportMarkdown.ts:1,29,48,53` (`markdownToHtml`, `markdownToHtmlFragment`, `markdownToPlainText` over `@rightkit/doc-render`); `docs/ARCHITECTURE.md` and `PENDING.md:85-97` list format viewers as renderer-side | A Tauri-free binary cannot render Markdown or convert DOCX today. Such tools need the live app (`availability: host`) or a RightKit-owned Rust renderer that does not exist (unverified: inventory proposes `rightkit-docs` for DOCX, `viewright-inventory.json` rows "docx", "document-io"). |
| D8 | OCR has a private helper mode in the main exe, not a contract. | `src-tauri/src/lib.rs:41-46` (`run_ocr_worker_if_requested`, `#[cfg(target_os = "macos")]`, macOS only; `main.rs:4-9` likewise); `src-tauri/src/ocr_worker.rs:12,19` (`WORKER_ARG` `--viewright-ocr-worker`, `rightkit_ocr::worker::run_if_requested`); the macOS worker is a child per request (`PENDING.md:97`); Windows OCR is in process (`src-tauri/src/commands/ocr.rs:187` per `PENDING.md:95`) | The worker switch is a precedent for headless mode, and it must not be mistaken for the CLI. It must not be reachable as a paid-feature bypass (STATUS `:12`, A1: "no helper can be started to do paid work"). |
| D9 | The only existing control surface is dev-only QA. | `src-tauri/Cargo.toml:34-38` (`dev-control`), `src-tauri/src/lib.rs:375-392` (control plugin under `vr_control_plugin`) | It must not be reused as the agent surface (R6; `SHAPE §3`, QA row). |
| D10 | The helper's signing identity has no recipe. | `src-tauri/tauri.conf.json` has no `externalBin` (grep: none); `right-release.config.mjs` has no helper signing step (`:276-359`); `SHAPE §5` requires `<bundle_id>.cli` under the product identity | A CLI added without a recipe would ship unsigned or ad-hoc, which E19 refuses. |
| D11 | No tool list, effect classes or licence tiers are defined. | `SHAPE §12` (ViewRight's list "not enumerated here") | Section 4 proposes one. Licence checks live in the app: the licence host `viewright.cc` (`src-tauri/src/license_host.rs:43`) and `rightkit_license_*` commands (`build.rs:112-116`); updates are the only Pro-gated feature today (`PENDING.md`/`STATUS.md:12`: "the licence gates updates only"; unverified whether Pro gates any tool). |

## 3. How it works today (facts)

- One bundle, one executable (`viewright`), Tauri 2, GUI subsystem on Windows (`main.rs:2`). Bundle id `app.viewright` (`src-tauri/tauri.conf.json:5`).
- Opening a file from outside: launch argv (`lib.rs:184-200`), second launch argv via single-instance (`lib.rs:353,372`; `app_lifecycle.rs:22`), macOS Apple open-document events (`app_lifecycle.rs:35`; registered `lib.rs:594`), drag and drop (`lib.rs:641-650`), file associations (`src-tauri/tauri.conf.json:63-` `fileAssociations`; `Info.plist`). Paths enter a broker (`path_broker`) that grants access; the renderer drains the queue after `rk_shell_open_paths_ready` (`app_lifecycle.rs:15`).
- Startup guard: when the app cannot start, it prints to stderr and shows a native alert, then exits 1 (`lib.rs:125-176`); this is the only stdout/stderr convention in the exe today.
- Formats: Markdown, MDX, TXT, HTML, DOCX, PDF, images (`docs/FEATURES.md`; `src-tauri/tauri.conf.json:55`). Format classification is `documents::format_of` (`documents.rs:192`), agreed with `shared/document_format_cases.tsv` by a test (`docs/TESTING.md:299`).
- Rust bin targets: one. Engine code: `src-tauri/src/*` is a single library `viewright_lib` (`Cargo.toml:10-12`) plus RightKit crates (`rightkit-pdf` with `host`, `rightkit-ocr` native, `rightkit-fs`, `rightkit-db`, `Cargo.toml:66-93`). No `rightkit-job-queue`, `rightkit-agent-tools` or `rightkit-daemon` server is used; `rightkit-daemon` is for roots and test mode (`Cargo.toml:79`; `rightkit-mandatory.json:6`).
- Pulse ships a contract (`pulse contract --json`) that `SHAPE §4` takes as the model (exit codes 0 to 3, `--yes` dry-run, NDJSON events on stderr).

## 4. The contract

All tools below are **proposed** (no decision yet beyond `SHAPE §7`'s `open <file>` and `contract`). `SHAPE §7` names only those two.

### 4.1 Binary, route and manifest

- **C1 The manifest is true.** `rightkit-mandatory.json` has no `notApplicable.M22`; `M22.role` is `host` and `entrypoints` lists `cli` and `contract`; `docs/rightkit-exceptions/M22.md` is deleted or rewritten. Source: R1 (D1).
- **C2 A console-subsystem CLI binary.** One new small binary in the bundle, not the GUI exe. Candidate name `viewright-cli` (proposed; `SHAPE` names none). It is Tauri-free and built through the RightKit engine kit (`rightkit-job-queue` `run_cli` and `Dispatcher`, wrapped by `rightkit-agent-tools` `host::run`, `SHAPE §3`). Test: on Windows `viewright-cli contract --json > out.json` writes to the file. Source: `SHAPE §0, §2, §7` (D2, D3).
- **C3 Host-first routing (proposed; needs a host service ViewRight does not have, section 5 G8).** `open` is `availability: host`: if the app is open, the CLI submits the call to its host service; if not, it launches the app in the background (macOS `open -g -j`; Windows minimized, no console) from the registry's app path, then calls it. Engine tools (4.2) run in-process when the app is closed and route to the app when open only if the app hosts the engine. Source: `SHAPE §2` (D5).
- **C4 `contract` and `--help` are built in; every tool carries the SHAPE §4 fields.** Each tool entry has `name`, `summary`, `input_schema`, `output_schema`, `events_schema` where it streams, `effect`, `approval`, `availability`, `licence`, `long_running`, `idempotent`; a validator fails a tool missing one (the columns for the proposed tools are G6, not yet drafted). `viewright-cli contract --json` validates against the embedded schema `rightkit-agent-tools/app-contract/1` and reports `contract: "viewright-cli"`, `contract_version: 2`, `app: "viewright"`, the app version, `bundle_id: "app.viewright"`, `platforms`, `exit_codes`, and the tools. `--help` exits 0. Source: `SHAPE §4, §6`.
- **C5 Exit codes and errors.** 0 OK, dry run or pending approval; 1 state not reached; 2 refused or bad usage with a stable `code`; 3 no result known (`unreachable` safe to retry, `unknown` check state first). Errors are `{"error":{code,message,retryable}}`; events go to stderr as NDJSON. Source: `SHAPE §4`.
- **C6 Registry entry (proposed; depends on G8).** The installer step and each app launch write `<suite>/shared/apps/viewright.json` with app, bundle id, version, absolute CLI and app paths, signing identity (Apple team `6KLGD3LLKF` plus identifier; Windows publisher), contract version, manifest sha256, host service name. `AppClient` verifies the CLI's signature against it before running. Source: `SHAPE §4` (D4).
- **C7 Refusals.** Resolved by the ViewRight owner chat, 2026-10-29: `open` returns `locked` (exit 2) when the legal gate is unanswered; all tools are free (Sage's #110 ruling, `docs/GO-TO-MARKET.md:40-42`), so no tool is refused for a missing Pro licence today. Test: with the gate unanswered `viewright-cli open <file>` exits 2 with code `locked`; every tool in `contract --json` has `licence: "free"`. Reversible; Adrian may override. A tool whose licence tier needs Pro refuses with exit 2 when the signed licence inside the engine says otherwise; the CLI takes no Pro status or device id from the caller; no test switch is honoured in a release build; credentials are never accepted in argv or environment; clipboard-named tools are refused. Source: `SHAPE §4, §10 J9` (R7).
- **C8 No agent surface from QA.** The release CLI contains neither the QA marker nor `desktop` or `browser` tool families; the dev-only control server is not exposed through `right-ctl <app>.*`. Test: the release binary scan (`right-release.config.mjs:34-54`) passes on both the app and the CLI. Source: R6, `SHAPE §6` step 5.
- **C9 The OCR worker switch stays private.** `--viewright-ocr-worker` is not a CLI tool and is not reachable through `viewright-cli`. Source: `STATUS.md:12` A1 (D8); proposed (no decision yet).

### 4.2 Proposed tool list

| Tool (proposed) | Effect | Approval | Availability | Licence | Notes |
|---|---|---|---|---|---|
| `contract` | read | none | engine | free | Built in (C4). Named in `SHAPE §7`. |
| `open <file>...` | write (adds a tab; records recent files and session state, both reversible local data) | none | host | free | Named in `SHAPE §7`. Input: absolute paths, optional `--wait` to return after the tab loads. Output: per path `{status: opened|refused, tab?}`; a missing, directory or oversize file is refused with a stable code (limits `documents.rs:10-12`). Brokered like a drop (`lib.rs:620-638`). |
| `info <file>` | read | none | engine | free | Proposed. Format (`format_of`, `documents.rs:192`), size, text encoding, fingerprint (`file_fingerprint`), PDF page count and encrypted flag via `rightkit-pdf` `host`. Needs the read path pulled off the Tauri broker (D6). Metadata only; never returns file content. |
| `status` | read | none | host | free | Proposed. Whether the app is running, version, open tab count, licence tier name (no token). |
| `render <file> --to html\|text` | write | none for stdout; `yes` for `--out` over an existing file | host | free | Proposed, **not available until a headless renderer exists**: today Markdown rendering is TypeScript (D7). Host route would run it in the app's webview; engine route needs a RightKit Rust owner. |
| `convert <file> --to <fmt> --out <path>` | write | `yes` when `--out` exists | host | free | Proposed and deferred for the same reason (D7). No format pairs are decided. |
| `ocr <file> [--page N]` | read | none | host | free (unverified) | Proposed and deferred. Uses the OS-native engine (`rightkit-ocr` native, `Cargo.toml:90`); must not become a paid-feature bypass (D8). |

No tool of effect `external`, `spend` or `destroy` is proposed: ViewRight posts, sends and spends nothing, and the CLI never deletes (`SHAPE §4`: destroy is move-to-Trash only). A later write tool (for example save) is not proposed: saving goes through the in-app save path with its atomic write and recheck (`PENDING.md`/`STATUS.md:20`).

### 4.3 Signing identity of the CLI helper (E19)

- **C10 One identity.** `viewright-cli` is signed with the product's identity: Developer ID Application `Adrian D'souza (6KLGD3LLKF)` (`src-tauri/tauri.macos.conf.json:28`), hardened runtime, notarized with the bundle, and a fixed helper identifier `app.viewright.cli` that never changes (`SHAPE §5`). On Windows it carries the same publisher certificate as `viewright.exe`. Nothing ad-hoc, no new id per build, in dev as well as release builds. Test (E19, `GATE-CONTRACT.md:206`): build twice, change one source file, `codesign -dv` / `signtool verify` on app and CLI report the same team, identifier and designated requirement. Source: R5.
- **C11 Keychain (proposed; inference).** Licence and update items are plain keychain entries `cc.viewright.*` (`src-tauri/src/license_host.rs:33-40`); the repo has no `.entitlements` and no `keychain-access-groups`. `SHAPE §5` says the CLI shares the access group `TEAMID.app.viewright`, which needs entitlements and provisioning that ViewRight lacks (unverified). Test: a headless licence read by `viewright-cli` succeeds with no prompt on the same signing identity, before and after a rebuild (J8). Source: `SHAPE §5`.
- **C12 Per-OS product.** The CLI is part of each OS's product, versioned and released with it; a Mac-only release carries a Mac-only CLI change. Source: R8.
- **C13 Distribution.** The CLI is built and signed by `rightkit-host-gate` and published through CI by default, like the app (`build-release-update.md` C8, C11). No signing code in the product repo. Source: R8, `workspace.md:42`.

## 5. Gaps

- **G1 Engine split scope.** Engine split first or `open` first defers to G9. Which headless tools run in a Tauri-free engine versus the live app. Deferred by Adrian (G9, 2026-10-29T13:43:28Z: "nah vr can do whatever, we will fix the actual clis later"). When CLI work resumes, ship `contract` and host-first `open` first, then add `info` once the read path is lifted off the path broker. Keep `render`, `convert` and `ocr` deferred. For: matches `SHAPE §7` and R3 ("lazy-loaded engine work can join later"). Against: Pulse and other apps cannot read ViewRight metadata headlessly until `info` exists, and `open` needs a GUI session. #101 waits on RightKit's design.
- **G2 Headless renderer.** `render` and `convert` need a Rust owner for Markdown and DOCX rendering. None exists (D7). Recommendation: file a RightKit issue before any tool is promised. Evidence for: `@rightkit/doc-render` is JS-only today. Against: a Node sidecar would add a runtime and breaks the Tauri-free rule.
- **G3 Licence tiers per tool (resolved).** Now a rule: see C7. Resolved by the ViewRight owner chat, 2026-10-29: all tools free, per Sage's #110 ruling ("no feature is paid", `docs/GO-TO-MARKET.md:40-42`). Reason: nothing is paid today. Reversible; Adrian may override.
- **G4 `open` with the legal gate unanswered (resolved).** Resolved by the ViewRight owner chat, 2026-10-29: `open` returns `locked`, exit 2. Reason: no silent bypass of acceptance. Reversible; Adrian may override.
- **G5 TCC attribution** for a spawned CLI is unproven (`SHAPE §5, §12`); proof journey J8.
- **G6 Exact manifest** (names, schemas, output shapes) is a draft for the ViewRight lane to freeze with RightKit; nothing here is final.
- **G8 Host service.** C3 and C6 assume a live ViewRight host service found through `rightkit-daemon` discovery (`SHAPE.md:38,45`). ViewRight has none: `rightkit-mandatory.json:4-7` declares M3 and M4 not applicable and M7 "ViewRight hosts and consumes no local service". Options: (a) adopt M7 and add an app-side service (the M3, M4 and M7 not-applicable exemptions expire 2026-11-30, rightkit#1140, so adoption is due then anyway); (b) argv-only launch through single-instance (today's route), which returns no result or tab id; (c) the CLI reports `accepted` only. Recommendation: (a), since `open` needs a result (exit codes, errors). For: `SHAPE §2`. Against: it adds a local listener that the manifest says ViewRight avoids. `open` stays proposed until decided.
- **G9 Adrian, later the same day, deprioritised ViewRight's CLI.**
  - **Quotes,** typed to the RightKit lead and relayed over Pulse:
    - 2026-10-29T13:41:32Z: "what does viewright have that an app needs? what kind of retarded shit is this? i know i said all apps and mandatory but what app could possibly need vr?"
    - 2026-10-29T13:43:28Z: "nah vr can do whatever, we will fix the actual clis later."
  - **Effect:**
    - M22 stays mandatory (no not-applicable declaration).
    - ViewRight's CLI surface is ViewRight's call and is deferred: "we will fix the actual clis later".
    - The lead's earlier "no host-only first release" ruling, below, is superseded by his words. It stays recorded as history.
    - No CLI work is scheduled. When it resumes, the first surface is `contract` plus host-first `open`, as `SHAPE §7` gives it.
  - **Superseded ruling (decided by the RightKit lead, 2026-10-29):** The RightKit lead was relayed over Pulse to this chat, reply to the 2026-10-29 readiness report: "ViewRight CLI: per Adrian, every app is usable WITHOUT the app open (host-first, headless fallback; SHAPE §7); a host-only first release contradicts that unless Adrian says otherwise." The ruling:
  - A host-only first release is refused.
  - ViewRight's first CLI release must include at least one headless tool that runs with the app closed. `info` is the candidate.
  - `open` stays host-first, launching the app in the background when it is closed (`SHAPE §2`).
  - Test: with the app closed, `viewright-cli info <file> --json` exits 0 with metadata and starts no GUI process.
  - D1a stays as the record of the `SHAPE §7` row's conflict.
  - G1's "only if G9 accepts a host-only first release" branch is closed, so `info` comes first.
- **G7 Dependencies.** Needs `rightkit-agent-tools` 0.4.0 and job-queue `OneShot` (`SHAPE §9` step 2), unpublished; the 2026-10-18 crate publish hold status is a lead check (`SHAPE §11`).

## 6. Proof required

On installed release-profile builds, Mac and Dell, outside the broker (`SHAPE §10`), as they apply to ViewRight:

- **J3 Discovery.** `right-ctl --list` shows ViewRight; `right-ctl viewright --tools` validates against the schema and lists the same tools as Pulse.
- **J6 QA never ships.** The release bundle (app and CLI) has no QA marker; `rightkit-qa ctl viewright health` fails against the release build and succeeds against the dev build; no `control-viewright` service registers from the release build.
- **J8 Signing (E19).** `codesign` / `signtool` readback shows the app and `viewright-cli` with the same product identity; after a rebuild a granted permission persists and a headless licence read works with no prompt.
- **Installed-build qualification (`SHAPE §6`).** The CLI is present at the registry path; its signature matches the product identity; `viewright-cli contract --json` validates against the embedded schema; `viewright-cli --help` exits 0.
- **Locked.** With the legal gate unanswered, `viewright-cli open <file>` exits 2 with code `locked` and opens nothing; after acceptance it opens.
- **J9 Refusals.** Bad input exits 2 with a stable code; a planted CLI path in the registry with a different signature is refused; a clipboard-named tool is refused.
- **Open.** `viewright-cli open <file>` with the app closed launches it in the background and the tab appears; with the app open it adds a tab, no second instance; a missing path exits 2.
- **Per-OS.** The Mac and Windows CLIs report their own app versions from `contract --json`.

## 7. Decisions for Adrian

None: every item is resolved or routed (see §4, §5).

## 8. Adversarial review

Reviewed by `legion:oracle` (sonnet), the stand-in for Muse Wonder Full, which returned 429. Adrian, 2026-10-29: "No one is ever blocked on any quota. If hit quota, do it via subagent." Muse record: command `C:\Users\adrds\AppData\Local\Programs\muse\muse.cmd exec --model muse-wonder-full-1.0 --workspace D:\Claude\viewright --disable-write --disable-shell --disable-web-tools --prompt-file <scratchpad>\contracts\cli-contract\review-prompt.md`; error `agent loop failed: model failed: API error 429 [request_id=b51cf080-2221-4937-8b1a-5d3eb2af33bd]: Subscription quota exhausted. Your usage window resets at 2026-10-29T13:57:29Z. (rate_limit_error)` (the run was made on the build contract; the same quota applied to all three). Review file: `scratchpad\contracts\review-E-oracle.md`.

Verdict of the first review: NOT READY, 8 findings. All eight were fixed with a change.

1. F1 (R1 softened the decision): fixed. Purpose quotes the decision; D1a and G9 added; G9.
2. F2 (no host service): fixed. D1b and G8 added; C3 and C6 marked proposed.
3. F3 (R4 unsourced): fixed. Labelled "attributed to Adrian by `SHAPE.md:58`; source not located".
4. F4 (tool table versus SHAPE §4): fixed. `render` effect is `write`; C4 requires every SHAPE §4 field; the columns are G6.
5. F5 (keychain access group): fixed. C11 reworded as an unverified inference with a headless-licence-read test.
6. F6 (citations): fixed. `decisions.md:156-158`; M318 marked Mac copy only; `pdf_adapter.rs` path; `lib.rs:184-200`.
7. F7 (D3, D8 facts): fixed. `decisions.md:260` added; OCR worker marked macOS only.
8. F8 (proof items): fixed. Installed-build qualification bullet added in §6.

Disagreements: none. A second review of the revised text has not run.

### Round 2 (coordinator-run review, legion:oracle sonnet; NOT READY)

Fixed: `render` row rebuilt as one row, single effect `write`, pipe escaped; D6 path `src-tauri/src/commands/pdf_adapter.rs:106`; M318 cited at `migration-workspace-rules.md:81` (the Mac line numbers did not exist); the decision text cited at `decisions.md:2662-2664` (Mac `mac-decisions.md:2338-2340`) in R1, D1, G9 and G9; format file name `shared/document_format_cases.tsv`; §7 item 3 now defers to item 4 (G1 reworded to match); D3 path repaired to `D:\Claude\decisions.md:260`; G8 option (a) notes the M3, M4 and M7 exemptions expire 2026-11-30 (rightkit#1140). Disagreed: none.

### Round 3 (S7 triage)

All four §7 rows left it: items 1 to 3 are owner decisions recorded in G4, G3 and G9; item 4 is routed to the RightKit lead and Sage as G9.

### Round 4 (final verification)

Fixed: M318 cited at `migration-workspace-rules.md:81-83`; D1a, G1 and §8 now point to G9, not §7 items; `locked` and all-free are in C7 with a test and a §6 proof step; G9 cites Adrian's "Who designs that shape?" as typed 2026-10-29T10:24:04Z to the RK lead and relayed over Pulse.
