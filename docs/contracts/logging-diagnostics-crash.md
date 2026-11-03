# Logging, diagnostics and crash reporting: contract
> **Update 2026-11-03 (Adrian's ruling):** the only test surface is e2e journeys on the installed build, on real data with snapshot/restore. Removed 2026-11-03: all Vitest files, Rust `#[test]`s (unit tests), `scripts/qa-*.mjs` browser journeys and `qa:browser`, the PDF bench (`pdf_bench.rs`, `bench-native`), `qa-e2e/tests/upgrade.rs` and `fixtures/schema-v1.sql`, dev/debug builds, test-mode features and fixture databases. References below to those suites, files or builds describe the pre-2026-11-03 state, not current practice.

Status: draft for adversarial review, 2026-10-29.
Issue: none filed (docs only; the coordinator files the tracking issue).
Scope: the native diagnostics log (`src-tauri/src/logs.rs`, including the early pre-install append path), the renderer diagnostics trail (`src/state/diagnostics.ts`), the Diagnostics and Privacy sections of Settings (email to support), and crash reporting (native panic hook, renderer window errors). Owners: `rightkit-logs`, `@rightkit/logs`, `rightkit-crash`, and the shell's `LogsRuntime` and crash service. Inventory capabilities: structured-logging, crash-reporting (plus the settings-ui Diagnostics row).
Source of each fact: repo-relative `path:line` read in the working tree on 2026-10-29; `D:\Claude\decisions.md:N`; `gh` issue numbers; read-only reads of `D:\Claude\rightkit` at `origin/main`. Inferred items say so. No build, test, install or app run was done.
Working tree versus HEAD: HEAD is `4f087ad0`. `package.json` and `.githooks/` are uncommitted; no file cited here differs from HEAD.

## 1. Purpose and owner's decisions

The app keeps a local, bounded, redacted log so a user can report a problem, and records panics and renderer errors into it. Nothing is uploaded: `legal/PRIVACY_NOTICE.md:25` says "ViewRight has no background telemetry uploader."

Adrian's decisions:

- A1. Issue #55, "Adrian, 2026-10-16 (app chat brief): full port to RightKit with all old code removed."
- A2. Issue #376 objective: "each app keeps only its own product code, and every shared mechanic has exactly one owner in RightKit."
- A3. `decisions.md:2306-2309` (Adrian, binding, 2026-10-24): placement by class; non-product code only under a path-scoped exception with an expiry of at most 90 days.
- A4. Issue #382 (Adrian, 2026-10-22): "I want full parity table between Mac and Windows. I want to know exactly where and why my apps differ on both platforms." Its section 6 names crash reporting and logs per platform.
- A5. `decisions.md:2662-2664` (Adrian, 2026-10-29): "Cli for every app, yes."

Decisions by others (labelled):

- L1. RK3 Mac lead, `decisions.md:1166`, scoped to HeardRight issue #193 and called "suite-consistent": "no telemetry at all ... crash reports only via rightkit-crash, opt-in, no content." Whether it binds ViewRight is open (gap G1).
- L3. ScrapeRight, `decisions.md:1137` and `:1838` (2026-10-17, lead's text): "closed #258 (no telemetry)". A second suite instance of the no-telemetry rule beside L1.
- L4. Support address default: `decisions.md:1081` (GenRight #96 entry): defaults, including `hello@orthiclabs.com`, move into `@rightkit/legal`, "Adrian: legal and licensing must not be re-asked per app". ViewRight overrides with `hello@viewright.cc` (`DiagnosticsSection.tsx:32`).
- L2. Astra and Fable, status "Implementation candidate; not published" at write time (`decisions.md:1886`), View 9: a shared bounded persistent diagnostics recorder lives in `@rightkit/logs`; diagnostics are content-free before persistence; "keep product mailto as app composition." This is why "Email to support" stays in the app.

Rules for every app (2026-10-29): (1) M22 CLI mandatory, which `docs/rightkit-exceptions/M22.md:5` contradicts (see the settings contract D9); (2) E19, one signing identity per product (`docs/GATE-CONTRACT.md:206` at `origin/main`), which matters here only because crash and log paths are keyed on the app id; (3) separate products per OS, R9 of `build-release-update.md`: Adrian, 2026-10-29T10:28:38Z, typed to the RightKit lead and relayed: "Now technically both OS are separate products and for a long time I was developing HR on Mac much more than windows. This shouldn't force both apps to match at all times but it's true for broker, Rk, legion, pulse." The log path and the Windows uninstall differ per OS, so proof is per OS; (4) publication through CI by default (`docs/GATE-CONTRACT.md:39`, rule text attributed to Adrian 2026-10-29; no verbatim quote).

## 2. Findings: defects

| # | Defect | Evidence | Effect |
|---|---|---|---|
| D1 | "Clear log" can report success while records are still queued. | `src/settings/sections/DiagnosticsSection.tsx:34-41`; `src/state/diagnostics.ts:239-243` (`clearAllDiagnostics` awaits the shell's clear); owner gap recorded in `docs/rightkit-exceptions/M15.md` b1 (`LogsRuntime::clear` does not flush; open as `rightkit#1055`, exception expires 2026-11-30). | A record queued at the moment of Clear can appear after Clear returned success (not run; per M15). |
| D2 | "Email to support" opens the mail client even when the copy failed, and the body says the log "has been copied". | `DiagnosticsSection.tsx:17-33` (`copyLog` swallows the error and sets "failed"; `emailLog` then always sets `window.location.href` to the `mailto:`). | A user sends an empty report believing the log is on the clipboard. |
| D3 | The early and the late diagnostics gate default differently when the settings document cannot be opened. | `src-tauri/src/commands/settings.rs:64-72` (`persisted_diagnostics_enabled`: unreadable means on) against `:77-82` (`startup_diagnostics_enabled`: cannot open means off); `src-tauri/src/logs.rs:51-52,84`; `src-tauri/src/lib.rs:502`. | Startup events are recorded on, then recording switches off once setup runs. The two comments disagree on purpose; no rule picks one. |
| D4 | Free-form `detail` text is scrubbed only on the crash path, so the on-disk `events.jsonl` keeps it unscrubbed. The exported bundle is scrubbed. | `logs.rs:155-157` scrubs; `record_detail` at `logs.rs:130-132` does not. Unscrubbed callers (all of them): `lib.rs:305,442,479,604`, `license_host.rs:248`, `external_navigation.rs:28`, `native_pdf.rs:60`, `explorer.rs:425`, `pdf_adapter.rs:90`, `ocr_worker.rs:29`. `lib.rs:439-442` logs `could not open the database ({err})`. Key-based redaction only: `rightkit-logs/src/redact.rs:51-70` at `origin/main`. The export path is clean: `diagnostics.ts:233` calls the shell collect, which key-redacts and scrubs every string (`rightkit-logs` `collect.rs:106-109,135-136`; `logs_commands.rs:496-511` at `origin/main`). The store and writer do no value scrubbing (`store.rs`, `writer.rs` in `rightkit-logs-0.3.5`, read by the reviewer; not re-read here). | A startup error can leave a path with the account name in `events.jsonl` on disk. That breaks L2 ("content-free before persistence"), though not the emailed bundle. |
| D5 | The list shown in Settings is not what is copied or emailed. | `DiagnosticsSection.tsx:13,97-103` shows the renderer ring (`getDiagnostics`); `diagnostics.ts:231-235` copies the native bundle in Tauri. | The user reads one log and sends another. |
| D6 | The renderer gate and the native gate read different copies of the setting. | `diagnostics.ts:115-145` reads the localStorage mirror `vr.settings.v1`; the native gate reads `settings.json` (`settings.rs:64-82`). | When the boot cache is absent or stale, the renderer records on while native is off until the app syncs them (inferred; the sync is `setDiagnosticsEnabled`, `diagnostics.ts:168-171`). |
| D7 | No test covers the native gate or the early append path. | `src-tauri/src/logs.rs` (166 lines, read in full) has no test module; `src/state` holds no diagnostics test file. | D3 and D4 can regress unseen. |
| D8 | A panic before the panic hook is installed, and a process-level crash, leave no record. | The hook is installed at `lib.rs:297`, after `app_paths::prepare()` and `mode::init_or_exit` (`:278-283`); failures of `prepare` and `init_or_exit` (`:279-283`) go to `report_fatal_startup` (`:131-`, alert and stderr only), while failures after them already record through `record_detail` (`:442`, `:604`). Panic strategy is unwind (`lib.rs:293`). No fault or process-gone handler in `src-tauri/src` (grep for `SetUnhandledExceptionFilter`, `sigaction`, `minidump`, `ProcessFailed` found none). | A panic or failure inside `prepare`/`init_or_exit`, an abort, a native fault or a gone WebView2 process leaves no record (inferred from absence). The post-`prepare` startup failures are recorded today. |
| D9 | Windows uninstall "Delete app data" removes folders that do not hold the log or settings. | `src-tauri/windows/installer.nsi:875-877,888-890` (`$APPDATA\${BUNDLEID}`, `$LOCALAPPDATA\${BUNDLEID}`, identifier `app.viewright`, `tauri.conf.json:5`); the log is `<data>/Orthic Labs/ViewRight/logs/events.jsonl` (`logs.rs:25-31`; `app_paths.rs:4-5,210` (`data_local_dir`)). First reported in `docs/AUDIT-2026-10-19.md:28` (fix proposed there: delete `ViewRight` and `ViewRightDev` in Roaming and Local). `BUNDLEID` is `{{bundle_id}}` (`installer.nsi:56`), that is `app.viewright`; the same uninstall also leaves `viewright.db` and `settings.json`, and the deletion sits behind the "Delete app data" checkbox (`installer.nsi:432-461`). | A user who deletes app data keeps a diagnostic log (inferred). |
| D10 | Stale text about owner versions and lines. | `logs.rs:2` says shell 0.5.0; `Cargo.toml:72,76-77` pin `rightkit-crash =0.3.6`, shell `=0.6.0`, `rightkit-logs =0.3.5`. `M15.md` cites `rightkit-logs 0.3.3` and `@rightkit/logs 0.1.5` (installed 0.1.6, `package.json:43`). #248's comment cites `lib.rs:242-276` and `rightkit-crash =0.3.0`; the hook is at `lib.rs:297`; `state.md:81` is stale (#248 comment). | Readers verify against the wrong version. |
| D11 | The settings and diagnostics code stands on ledger rows that lapse 2026-11-30. | `.rightkit/ownership-exceptions.json`: `src-tauri/src/logs.rs` (`rightkit#1055`), `DiagnosticsSection.tsx` (`rightkit#1065`). `src/state/diagnostics.ts` has no row; inventory row: "Not in ledger; no issue." | After lapse, three app files carry shared mechanics with no cover; `diagnostics.ts` never had cover. |

No row contradicts an Adrian decision about logging. C1 records the owner reading of L1. Pause ruling: no rule here says "no further development"; the 2026-10-12 pause rows are stale per Adrian's 2026-10-22 "Mr, cr and vr were active yesterday migrating to mandatory packages. They're status is bullshit" (`D:\Claude\decisions.md:2180`).

## 3. How it works today (facts)

### 3.1 Native log
- File `<data>/Orthic Labs/ViewRight/logs/events.jsonl`, capped at 4 MiB, writer queue 1024 (`logs.rs:22-31`).
- One runtime: the shell's `LogsRuntime`, created in `setup` by `logs::install` (`logs.rs:66-88`, called at `lib.rs:478`), with ViewRight's extra redaction fragment `html`. The shell owns `rightkit_logs_write|collect|clear` and `rightkit_crash_window_error` (`build.rs:189-192`); only the `main` window may call them (`logs.rs:92-97`).
- Early path: before `install`, `record*` appends synchronously through a `JsonlStore` on the same file, gated by `EARLY_ENABLED`, read once from `settings.json` (`logs.rs:45-56,108-121`). `persisted_diagnostics_enabled` opens the settings document without caching it (`settings.rs:64-72`).
- Gate: `set_enabled` updates both gates (`logs.rs:101-106`); `settings_set` calls it after every settings commit (`settings.rs:183-188`); setup calls it again from `startup_diagnostics_enabled` (`lib.rs:502`).
- Error records flush for 250 ms so they reach disk before an abort (`logs.rs:108-117`).
- Native record sites: `app_started`, startup fatals, `logs_runtime_unavailable`, `license_host_unavailable`, `external_navigation_failed`, explorer timing, PDF and OCR details (`lib.rs:305,442,479,503,604`; `license_host.rs:248`; `external_navigation.rs:28`; `explorer.rs:425`; `pdf_adapter.rs:90`; `native_pdf.rs:60`; `ocr_worker.rs:29`).

### 3.2 Renderer trail
- `@rightkit/logs` `createDiagnosticsRecorder` keeps an 80-entry ring under `vr.diagnostics` with a static label allowlist (`diagnostics.ts:19-111,147-153`); a label not in the list is dropped. Accepted entries mirror to the native log as `renderer_error`, `renderer_perf` or `renderer_<kind>` with fields `kind`, `surface`, `duration_ms`, `name` only (`:155-193`).
- Window `error` and `unhandledrejection` are recorded, with two benign cases filtered (`:249-275`); window crash capture goes to the shell's crash service and is dropped by the native gate when diagnostics are off (`:282-285`).

### 3.3 Settings UI
- Diagnostics section: Email to support, Copy log, Refresh, Clear log, and the ring list; when diagnostics are off it says so and offers nothing else (`DiagnosticsSection.tsx:43-107`). The support address is `hello@viewright.cc` (`:32`, `AboutSection.tsx:29`). The on/off toggle lives in Privacy (`PrivacySection.tsx:54-58`); Privacy also offers copy and clear.

### 3.4 Crash reporting
- Native: `rightkit_crash::install_panic_hook(logs::crash_config())` (`lib.rs:297`), with `write_report_file(false)` and `capture_backtrace(false)`; the sink scrubs message and location and records `rust_panic` or, for window reports, `renderer_crash` at error level (`logs.rs:137-165`). `rightkit-crash =0.3.6`, feature `window-errors` (`Cargo.toml:72`).
- Renderer: `installWindowCrashCapture({ invoke })` (`diagnostics.ts:285`) forwards window errors through the shell's service; the React boundary records `react:boundary` (`src/app/ErrorBoundary.tsx:22`).
- Upload: none. Sharing is the user's `mailto:` or clipboard action.

## 4. The contract

C1. All diagnostics are local. No code uploads logs, crash data or events; sharing is a user action. Source: `PRIVACY_NOTICE.md:25`; L1 as read by the lead. Resolved by the ViewRight owner chat, 2026-10-29: local recording is on by default and nothing is uploaded; sending happens only through the user's Email action. Reason: it matches the Privacy Notice and loses no data; L1 was written for HeardRight. Reversible; Adrian may override.
C2. One log file, one runtime: after setup every native and renderer record passes through the shell `LogsRuntime`; before setup only the early path may write, to the same file under the same gate. Source: `logs.rs:1-9`; A1, A3.
C3. The diagnostics choice has one source of truth, `settings.json`. Key absent means on (the product default, `settings.rs:59`). For an unreadable document the early and the late gate agree. Resolved by the ViewRight owner chat, 2026-10-29: unreadable means on in both, as the early gate does today (`settings.rs:62-72`); the late gate at `settings.rs:77-82` changes from off to on (code change pending). Reason: that is when a report is most needed. Reversible; Adrian may override. The renderer follows the native value once it loads. D3, D6.
C4. "Off" is honoured from the first native event after relaunch, for the renderer trail, native records, panics and window crash reports. Source: `settings.rs:55-62`; #385 item 1.
C5. Every free-form string written to the log passes `scrub_text` and `redact_url_text`, quoted content is redacted (`redact_quoted`), and the `detail` key is treated as free text; fields otherwise are fixed labels, ids and counts. The scrub keeps the shape of a path (`rightkit-logs` `scrub.rs:23-25` at `origin/main`: `/Users/ada/app/src/main.rs:4` becomes `/Users/<user>/app/src/main.rs:4`), so the test is: no home directory, account name or document text; a masked shape such as `~/...` or `<user>` is allowed. Source: L2 ("content-free before persistence"); `diagnostics.ts:155-161`. The native `record_detail` callers must meet it (D4).
C6. Renderer events use only labels in `DIAGNOSTIC_EVENTS`; a new call site adds its label. Source: `diagnostics.ts:16-18`.
C7. The log is bounded: 4 MiB file, 80-entry ring, queue 1024. Source: `logs.rs:22-23`; `diagnostics.ts:147`.
C8. Clear means the log is empty when success is shown: queued writes are drained first, and a failed drain keeps the log and reports an error, in both the Diagnostics section (which today swallows the error, `DiagnosticsSection.tsx:36-40`) and the Privacy section (`PrivacySection.tsx:77-80`). The owner fix is in `LogsRuntime::clear`. Source: `M15.md` b1 (the app lead's triage verdict, no Adrian decision); `rightkit#1055`.
C9. Every copy action (Email to support, Diagnostics Copy, Privacy copy at `PrivacySection.tsx:61-71`) reports a clipboard failure to the user. "Email to support" copies the same content the user can see, tells the truth about the clipboard, and opens the mail client only after a successful copy; when the clipboard is denied it offers a fallback (save the bundle to a file, or open the mail with instruction text only). Proposed (no decision yet); fixes D2 and D5. The mailto stays app composition (L2).
C10. Panics and renderer window errors are recorded as `rust_panic` and `renderer_crash` with scrubbed message and location, no backtrace, no report file. Source: `logs.rs:137-165`.
C11. Startup failures after `prepare` and `init_or_exit` succeed are recorded through the early path as well as shown. Met today (`lib.rs:442,604` use `record_detail`); add a test. Failures of `prepare` and `init_or_exit` stay alert and stderr only, because nothing may write before the root is settled (`lib.rs:279-283`). The second half is source-based; the first is proposed (no decision yet) as a test requirement; D8.
C12. Resolved by the ViewRight owner chat, 2026-10-29: when the user ticks "Delete app data", the uninstaller deletes `ViewRight` and `ViewRightDev` in Roaming and Local, per the audit's fix (`docs/AUDIT-2026-10-19.md:28`). Reason: it is a user-initiated uninstall option, not an agent deletion; grounded on id 2.21 (destruction is reserved to Adrian, so he may override). Reversible; Adrian may override. Not testable on Mac: the repo defines no Mac delete flow. D9.
C13. The renderer reaches the log and crash commands only from the `main` window. Source: `logs.rs:92-97`.
C14. Diagnostics, log and crash behaviour is recorded per OS in the parity table. Source: A4.
C15. The M22 CLI exposes no log or crash content tool unless it is `read` effect, scrubbed as C5. Source: A5; proposed for the clause.
C16. Harness builds (`qa-native`, `bench-native`) and test runs never write under the installed `ViewRight` folder; an installed dev bundle writes there by design. Source: `app_paths.rs:5-8,33-36`; `decisions.md:260` (2026-10-16, a ViewRight finding: "installed dev builds keep the real app data"); Adrian, `decisions.md:1239`: "dev build will use the same path and ID else there's permission issues."

## 5. Gaps

- G1. Resolved by the owner chat in C1 (L1 bound to sending only); kept for the evidence. Does L1 ("crash reports ... opt-in") bind ViewRight? Recommend: yes for any upload, and keep local recording on by default because nothing leaves the machine. For: L1 says "suite-consistent"; default is on (`settings.tsx` `DEFAULTS`, `settings.rs:59`). Against: L1 was written for HeardRight (#193) by the lead, and the notice calls the log "optional" (`PRIVACY_NOTICE.md:23`).
- G2. Native detail scrubbing (D4) may need a shell change, not an app one. Recommend a RightKit issue to scrub string values before persistence on native append. For: the shell scrubs strings on the renderer path (`logs_commands.rs:327,358-381` at `origin/main`) and in the export, but not before the native write. Against: the export is already clean, so the exposure is the file on disk only.
- G3. Fault and process-gone capture (D8). Recommend a RightKit capability issue; do not build in the app. For: A1-A3. Against: unwind-only panics cover most Rust faults.
- G4. Uninstall folders (D9): no contract covers the uninstaller. The destruction question is decided in C12 (owner decision, Adrian may override); the installer change itself needs an owner.
- G5. `diagnostics.ts` has no ledger row (D11). Recommend an issue and a row, or a move into `@rightkit/logs` as the inventory proposes.

## 6. Proof required

On installed builds, Mac and Dell, outside the broker:
1. With diagnostics on, open, save and force a handled error; Settings > Diagnostics lists entries; Copy puts the native bundle on the clipboard; its content holds no home directory, account name or document text; a masked shape such as `~/...` or `<user>` is allowed.
2. Turn diagnostics off, relaunch, trigger a panic in a dev-control build and a window error: neither is recorded. Turn on: both appear as `rust_panic` and `renderer_crash`.
3. Email to support with the clipboard denied: no mail client opens and the user is told (C9).
4. Queue a burst of events and press Clear: the file is empty after it returns and stays empty for 2 s (C8).
5. Cause a startup failure that carries a path in its message (read-only data folder). Two checks: the line in `events.jsonl` has no home directory, account name or document text, and a masked shape such as `~/...` or `<user>` is allowed (C5, C11); the exported bundle meets the same test.
6. Windows: uninstall with "Delete app data"; `Orthic Labs\ViewRight\logs` is gone (C12). Mac: record what the user can delete today (gap G4).
7. Pre-setup event with diagnostics off: relaunch with diagnostics off and a forced startup error after `prepare`; nothing is written (C4, C11).
8. Settings document unreadable: the gate behaves per C3 in the early and the late stage.

## 7. Decisions for Adrian

None: every item is resolved or routed (see §4, §5). The former L-S1, L-S2 and L-S3 are owner decisions recorded in C1, C3 and C12 (2026-10-29 triage).

## 8. Adversarial review

Verdict: reviewed by `legion:oracle` (sonnet), standing in for Muse Wonder Full, which returned 429. Adrian, 2026-10-29 (relayed by the RightKit lead): "No one is ever blocked on any quota. If hit quota, do it via subagent." The first verdict was NOT READY, 8 findings, 46 citations checked and 4 wrong, with the D4 effect claim refuted. All 8 were fixed in the text above; none was answered without a change. Disagreements: none. A second review of the revised text has not run.

Muse record (author, first brief, 2026-10-29 about 10:56 UTC; the one run is stored for this contract too). Command: `C:\Users\adrds\AppData\Local\Programs\muse\muse.cmd exec --model muse-wonder-full-1.0 --workspace D:\Claude\viewright --disable-write --disable-shell --disable-web-tools --prompt-file <scratch>\contracts\logging-diagnostics-crash\review-prompt.md`. Output: `agent loop failed: model failed: API error 429 [request_id=c9f20afa-66d7-43b3-ab88-a6a20db4c2ae]: Subscription quota exhausted. Your usage window resets at 2026-10-29T13:57:29Z. (rate_limit_error)`. An earlier informal `legion:oracle` pass by the author (16 findings, citation and scope fixes) was also applied.

| # | Finding | Answer |
|---|---|---|
| F1 | C16 contradicts the code and `decisions.md:260`, `:1239`. | Fixed: C16 reworded (harness builds and test runs never write under the installed folder; an installed dev bundle does by design); both decisions cited. |
| F2 | D4's effect overstated; the bundle is scrubbed. | Fixed: D4 now says only `events.jsonl` on disk is unscrubbed and the export is clean (`collect.rs:106-109,135-136`; `logs_commands.rs:496-511`, re-opened at `origin/main`); G2 drops "unverified"; proof 6.5 split into a file check and a bundle check. |
| F3 | G4/C12 point at a non-existent owner. | Fixed: decided in C12 (owner decision, 2026-10-29 triage), with the evidence kept in D9; C12 says it is not testable on Mac. |
| F4 | C3 settles D3 by fiat. | Fixed: decided in C3 (owner decision, 2026-10-29 triage: unreadable means on). |
| F5 | Missed or under-attributed decisions. | Fixed: L3 (`decisions.md:1137`, `:1838`), L4 (`decisions.md:1081` support default; the reviewer cited 1085, which is an unrelated line), L2 marked "implementation candidate; not published". |
| F6 | Four wrong lines. | Fixed: `PrivacySection.tsx:61-71`, `app_paths.rs:209`, `lib.rs:279-283`, `settings.rs:183-187` (each re-opened first). |
| F7 | Id 318 miscited. | Fixed: cited at `migration-workspace-rules.md:81-83`. |
| F8 | C9 has no fallback. | Fixed: C9 gives a fallback (save to file, or a mail with instruction text only). |

Rule 3 now cites Adrian's 2026-10-29T10:28:38Z quote as in R9 of `build-release-update.md`. Pause ruling: no rule here says "no further development"; the stale pause is resolved in section 2 with Adrian's 2026-10-22 words at `D:\Claude\decisions.md:2180`.

### Round 2

A second read-only review found all 8 round-1 findings fixed and one open medium finding set; verdict NOT READY. Fixed:
- `scrub_text` keeps the shape of a path (`scrub.rs:23-25`): C5 and proofs 6.1 and 6.5 now say "no home directory, account name or document text; a masked shape such as `~/...` or `<user>` is allowed".
- C12 labels id 136 as disk-hygiene context only and grounds the question on id 2.21; the fold section says the same.
- Uninstall cites: the condition at `installer.nsi:875-877`, the `RmDir` at `:888-890`, `docs/AUDIT-2026-10-19.md:28` and its fix (delete `ViewRight` and `ViewRightDev` in Roaming and Local), in D9 and C12.
- D8 and C11 split: failures after `prepare` are already recorded (`lib.rs:442,604`), marked "met today; add a test"; only `prepare` and `init_or_exit` failures (`lib.rs:279-283`) stay alert-only.
- Cleanup: `app_paths.rs:210`, `settings.rs:183-188`; the GATE-CONTRACT line is labelled "rule text attributed to Adrian 2026-10-29; no verbatim quote".
Disagreements: none. Status: round 1 and round 2 reviews done and fixed; round 3 verification done.

### Round 3

Verification found logging READY with low findings; the remaining ones were references to the removed L-S2 and L-S3 (now C3 and C12) and the review status, fixed here. No further review is pending from the author.

## 9. Workspace and migration entries folded in

Line numbers in this section are those of the lead's migration files (the workspace register as of 2026-10-29, `<SCRATCH>\contracts\migration-*.md`); they can differ from the Dell copy's numbering cited in sections 1 and 7.

Migration id 2.21 (Adrian, 2026-10-15: ask him for destruction) grounds the uninstall decision in C12; id 136 ("Disk policy correction", Adrian, 2026-10-17: "no automatic deletes without his approval") is disk-hygiene context only. No other entry in `migration-viewright.md` or `migration-workspace-rules.md` touches logging, diagnostics or crash reporting. The decisions that apply are in section 1 (A1-A5, L1-L2) with who decided. Not placed here: ids 42, 43, 44, 49, 64, 129, 130.0, 155, 236.1 (other contracts), and every workspace-rule entry (disk, roles, gate, relay, research plans) for lack of a logging clause. Id 318 (`migration-workspace-rules.md:81-83`, not in the Dell copy; Adrian, locked: SellRight is exempt) is noted only as the reason the RightApps backend is out of scope.
