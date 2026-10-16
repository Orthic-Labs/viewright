> Historical (2026-07-16). Current state: PENDING.md.

# ViewRight go-live audit — finding disposition

**Date:** 2026-07-16
**Repository tip reviewed:** `987ecdd7`
**Purpose:** Reconcile the current-tree audit, the MiniMax performance audit, and today's uncommitted agent documents against the actual code and release evidence.

## Disposition rules

- **PENDING** means the issue or missing release evidence survives verification on the current tree.
- **REFUTED** means the claim is contradicted by current code/tests, was already fixed, is outside the agreed launch scope, or describes an explicitly accepted product choice rather than a defect.
- **Critical** means hold public launch until resolved or explicitly signed off. **Medium** means fix soon or accept deliberately. **Low** means polish, hardening, or documentation debt.
- Local HTML network access is an explicit product decision. It is therefore **refuted as a security finding**. A future regression that breaks the opaque-origin sandbox or exposes Tauri IPC would be a security defect; browser-parity network access itself is not.

## Sources reviewed

| Source | State | Treatment |
|---|---|---|
| `.audit/2026-07-16T09-05-31-783Z/audit-report.md` | Current Codex audit evidence | Rechecked and merged below. |
| `docs/PERF-AUDIT-2026-07-15.md` | Consolidated Claude + MiniMax performance audit | Fixed items refuted; explicitly deferred items retained. |
| `docs/PRESSURE-TEST-2026-07-16.md` | Untracked, substantive pressure test | Every material claim triaged below. |
| `docs/ARCHITECTURE.md` | Modified today | New Phase 2 claims checked; several are stale or unsupported. |
| `.agent/docs/architecture.md`, `.agent/docs/product.md` | Modified generated Blueprint output | No independent findings; not treated as audit authority. |
| `PR.md` | Untracked, 74-byte title only | No findings. |
| `PRESSURE_TEST_REPORT.md` | Untracked, empty | No findings. |

## Executive disposition

- **Pending:** 3 critical, 19 medium, 17 low.
- **Refuted:** 33 claims or claim groups.
- The deterministic gate already passed under the repository's pinned runtime: TypeScript, 641 Vitest tests, regression guards, production build, site preflight, Rust fmt/check/test/clippy, and production dependency audit. Root dependency/CVE, secret, and Cargo checks were clean. Semgrep returned no findings with partial coverage only (TS/TSX parse and timeout gaps; L-17).
- Static bundle shape is healthy. The remaining performance work is bounded to large-document and long-session cases, not a general launch-blocking architecture failure.

---

## PENDING — critical

### C-01 — The live Windows installer still embeds the superseded evaluation-era license

**Evidence:** The downloaded live installer and the local published artifact are identical: SHA-256 `49219C2BB765C5931EA7AD853178CEF237E7C5D4969997B254B48B3764D0866C`, 8,095,592 bytes (`.audit/2026-07-16T09-05-31-783Z/live/windows-current-proof.json`). That release predates launch-license commit `7e31b78f`; the current `LICENSE.md` is the free-all-features/lifetime-updates license.

**Required disposition:** Publish a newly signed Windows artifact containing the current license, then verify live hash, installer text, signature, manifest, and updater registration.

### C-02 — The installed app still labels itself “Proprietary Evaluation License”

**Evidence:** `src/settings/sections/AboutSection.tsx:18`; the stale wording is also locked by `src/settings/SettingsPanel.test.tsx:259`. This contradicts `LICENSE.md` and the current commercial model.

**Required disposition:** Replace the label with the current license name/summary and update the test before release.

### C-03 — Native release acceptance is not yet complete or evidenced for the launch artifacts

**Evidence:** The repository instructions explicitly retain installed/native dogfood for broad PDF/DOCX fidelity, image external-edit and Save As, Explorer/Finder associations after opt-in, signed/notarized macOS runtime behavior, and the live payment/webhook/paid-updater path. Static checks cannot prove these surfaces.

**Required disposition:** Run and record the launch acceptance matrix on the exact signed Windows and notarized macOS artifacts, including NSIS hooks, macOS hardened-runtime/signing behavior, payment, activation, entitlement, patch/update routing, and update-manifest smoke tests.

---

## PENDING — medium

| ID | Finding | Current evidence / impact |
|---|---|---|
| M-01 | Multi-file OS “Open with” handles only the first path. | `src-tauri/src/app_lifecycle.rs:23` uses `.find(...)` and emits one `open-file`. Selecting several files loses all but the first launch argument. |
| M-02 | License and updater bearer material can fall back to `localStorage`. | `src/state/updateLicense.ts:143-165`. The OS keyring is preferred, but fallback tokens are readable by renderer script. The opaque HTML iframe currently has no IPC/storage access; this is defense in depth against future renderer compromise. |
| M-03 | Activation and release HTTP calls have no application-level timeout. | `src/state/updateLicense.ts` calls the pinned clients without an `AbortSignal`; an unhealthy network can leave UX pending until the platform/client timeout. |
| M-04 | A rejected device-ID initialization promise is cached until reload. | `src/state/updateLicense.ts:120-127` memoizes `deviceIdReadyPromise` without clearing it on rejection. A real keyring/device-ID failure poisons later activation/check attempts for the session. |
| M-05 | `pnpm qa:functional:browser` is not a viable functional lane. | `package.json:23` invokes `scripts/qa-browser-functional.mjs`, which builds production assets while relying on the QA bridge; that bridge rejects the mocked path in production. The ordinary browser and functional lanes still exist, so this is not critical. |
| M-06 | `verify:launch` checks a stale installer filename. | `scripts/check-live-commerce-routes.mjs:6` expects `ViewRight_0.1.12_x64-setup.exe`, while the live downloads page correctly uses the stable `current/ViewRight_x64-setup.exe` route. The official launch command therefore fails on stale test data rather than product behavior. |
| M-07 | The default `pnpm` shim is broken on the machine runtime. | Current audit evidence shows Node 26.4 failing inside the shim (`Cannot use 'in' operator ... integrity`). Verification passes with the repository-pinned Node 24 + pnpm 11.12.0, but release operators can accidentally use the broken default. |
| M-08 | The suite dependency audit cannot cover the waitlist workdir. | RightKit invokes `pnpm audit` for `workers/waitlist`, whose audit endpoint returns HTTP 410. The workdir currently has dev dependencies only; this is a gate-coverage failure, not evidence of a known vulnerability. |
| M-09 | Corrupt persistence silently falls back to memory. | `src-tauri/src/persistence.rs:73-86` detects integrity failure, but `src-tauri/src/lib.rs:108-113` only logs before substituting in-memory state. Recents, pins, session, and view state then stop persisting without an in-app warning. |
| M-10 | PDF open still buffers the entire document in renderer memory. | `src/documents/pdf/usePdfDocumentLoader.ts:75` calls `res.arrayBuffer()`. Range transport is not wired through pdf.js, so very large PDFs pay full-buffer memory and startup cost. |
| M-11 | HTML asset inlining has a count cap but no aggregate byte, concurrency, or cancellation budget. | `src/documents/html/htmlInline.ts:3-5` caps at 250 assets and uses unbounded per-phase `Promise.all`; Rust caps each asset at 8 MB (`html_assets.rs:8`). Pathological local sites can still create a large burst. This is performance hardening, not a reason to remove browser-parity networking. |
| M-12 | Hybrid Markdown serializes the full ProseMirror document on each edit transaction. | `src/documents/markdown/MarkdownEditor.tsx:81` calls `pmDocToMarkdown(doc)` synchronously. Large documents can produce typing jank. |
| M-13 | Markdown preview still parses/renders the full document on the main thread. | The MiniMax audit explicitly deferred worker parsing and variable-height block virtualization; `docs/ROADMAP.md` retains it. Large preview documents remain the main Markdown scaling risk. |
| M-14 | DOCX save still base64-encodes the complete output on the JS main thread. | `src/state/tauriBridge.ts:258-277`. Rust write/decode work was moved off the IPC thread, refuting the original catastrophic claim, but frontend encoding remains a large-file stall and memory multiplier. |
| M-15 | Image editing has a high full-resolution memory ceiling and commits React updates during Fabric drag events. | The 50 MP cap can imply roughly 200 MB per RGBA surface before copies; `src/documents/image/FabricTextOverlay.tsx:60` calls the change path on every `object:moving` event. |
| M-16 | Activated document tabs have no keep-alive eviction policy. | `DocumentRouterTable` retains activated viewers and hides inactive ones. This preserves state but permits long-session memory growth across many PDF/DOCX/image tabs; the roadmap already records the tradeoff. |
| M-17 | MDX preview is hard-coded to a light document palette. | `src/documents/mdx/MdxPreviewFrame.tsx:85-100`. Dark-mode users get an inconsistent embedded preview. |
| M-18 | Locked ViewRight application typography has not fully propagated through the desktop UI. | **Color/storefront portion resolved 2026-07-16:** app themes, embedded viewer fallbacks, DMG sources, project instructions, and shared storefront sources now use `#3FA3DE` dark / `#0C6AA5` light; checkout and OG sources use Tanker + Geist; `scripts/check-brand-contract.mjs` prevents regression and pixel-checks app/file-type assets. **Still pending — medium:** workspace brand authority locks Geist for UI/body while `src/styles/index.css` still makes Switzer the desktop application chrome font. This is visible release drift, not a security defect, and should move with the separately pending workspace-scheme rollout rather than this asset fix. |
| M-19 | DOCX input has a compressed-file cap but no decompressed archive budget. | Rust limits the `.docx` container to 150 MB (`src-tauri/src/binary_stream.rs:10-15`), while the vendored editor calls JSZip `loadAsync` and expands XML/media entries without a verified aggregate uncompressed-size or ratio limit. A deliberately compressed local DOCX can create memory/CPU exhaustion. |

---

## PENDING — low

| ID | Finding | Current evidence / impact |
|---|---|---|
| L-01 | A hard kill can lose the last bounded file-draft debounce interval. | File-backed drafts are retained and restored, refuting the pressure test's broad data-loss claim; the remaining exposure is only edits inside the roughly 400 ms debounce window before an uncatchable process kill. |
| L-02 | Crash leftovers named `.vr-bak-<oldpid>` are not scavenged later. | `src-tauri/src/documents.rs:278-285` cleans the active backup on the normal path, but there is no startup sweep for a prior crashed process. |
| L-03 | View-state read failures are converted to defaults. | `src-tauri/src/persistence.rs:233-247` uses `.unwrap_or_default()`, masking DB read errors as a harmless reset. |
| L-04 | Embedded format-table parsing uses `.expect()`. | `src-tauri/src/documents.rs:20-36`. The TSV is developer-controlled and compiled into the app, so this is a release-validation guard gap rather than a normal user crash path. |
| L-05 | PDF page virtualization uses a symmetric 150% margin with immediate unload. | `src/documents/pdf/PdfViewer.tsx:254-267`. Fast direction reversals may cause avoidable rerender churn; no measured functional failure was found. |
| L-06 | Failed WebView2 `TrySuspend` attempts are not retried. | `src-tauri/src/webview_idle.rs:75-83`. This affects an optional power optimization, not correctness. |
| L-07 | Find-result counts are not announced as live status. | `src/app/FindBar.tsx:216-218` has no `aria-live`/status semantics. |
| L-08 | New image text overlays default to white. | `src/documents/image/ImageViewer.tsx:207`. The default can be invisible on light images until edited. |
| L-09 | Danger-toast styling bypasses theme tokens. | `src/app/ToastViewport.tsx:8-20`. Low-impact visual drift. |
| L-10 | PDF error UI uses hard-coded white/red colors. | `src/documents/pdf/PdfViewerBody.tsx:98`. Low-impact theme/accessibility polish. |
| L-11 | Search-controller callbacks/element state have avoidable identity churn. | `src/app/useSearchController.tsx:55-93`. This is a small render-hygiene opportunity, not the per-keystroke app-wide rerender claimed by the architecture note. |
| L-12 | Today's `docs/ARCHITECTURE.md` additions cite a missing audit artifact and promote stale plans as live gaps. | The new text references `.audit/2026-07-15T23-48-46-104Z/audit-report.md`, which is absent. Several cited decomposition/upgrade plans are historical or superseded. Do not merge those claims into canonical architecture until reconciled. |
| L-13 | A legacy direct R2/RightApps publisher and stale references remain in the tree. | The canonical path is the published RightKit pipeline; the old script is non-canonical and conflicts with current release rules. Remove or clearly quarantine it and update references so operators cannot select the wrong publisher. |
| L-14 | Deferred performance tail remains: settings-context breadth, hidden PDF canvas retention, synchronous network-path canonicalization, and true PDF slot windowing. | These are already recorded as P2/P3 roadmap work. They affect extreme sessions or network paths and do not overturn the clean static/build gate. |
| L-15 | Native file dialogs use blocking picker calls inside async commands. | `src-tauri/src/commands/dialogs.rs:55-63` and the save equivalent occupy a Tokio worker while the modal dialog is open. The UI is intentionally waiting for user selection, so this is a small resource-hygiene issue rather than the correctness stall claimed by today's architecture draft. |
| L-16 | Platform clipboard `unsafe` adapters lack isolated OS-boundary tests. | `src-tauri/src/commands/clipboard.rs:102,140,173` wraps Windows clipboard handles and buffers in three `unsafe` blocks. The crate test gate is healthy, but these platform calls are primarily covered by review/native dogfood rather than mocked unit tests. |
| L-17 | The Semgrep pass did not parse or fully taint-analyze every target. | `.audit/2026-07-16T09-05-31-783Z/sast.log` contains several TypeScript/TSX partial-parse warnings and fixpoint timeouts. It reported no findings, but should be described as partial supporting evidence rather than complete SAST coverage. |

---

## REFUTED — verified evidence

| ID | Refuted claim | Evidence / disposition |
|---|---|---|
| R-01 | Local HTML network access or default interactive rendering is a go-live security defect. | **Explicitly refuted by product decision.** `docs/HTML_SECURITY_INVARIANTS.md:17-28,57-63,79-80` locks browser-parity HTTP/HTTPS. `src/documents/html/HtmlDocumentView.tsx:67` uses a sandbox with scripts but no `allow-same-origin`; `src/documents/html/HtmlDocument.test.tsx:84-89` guards the opaque origin. Network access remains allowed. |
| R-02 | File-backed session restore passes paths where one-shot tokens are expected and therefore always fails. | `src-tauri/src/commands/library.rs:114-126` converts persisted paths into fresh one-shot known-file tokens; `src/app/useDocumentRuntimeEffects.ts:147-151` consumes those tokens. The pressure test inspected the persistence layer but skipped the command adapter. |
| R-03 | PDF reloads whenever view state is committed. | `src/app/useViewState.ts:63-69` writes to a ref without changing the loaded-document prop. The loader dependencies are stable method references plus primitive initial values; reporting view state does not construct a new `initialView` object. |
| R-04 | One deleted setup-recovery file aborts recovery for every document. | `src-tauri/src/setup_recovery.rs:125-129` ignores an individual grant failure and continues. |
| R-05 | Ungraceful shutdown broadly deletes file-backed text drafts. | File drafts use `vr.filedraft.*`; launch pruning targets `vr.draft.*`. They restore in the loader, are debounced, and flush on `beforeunload`/visibility changes. Only L-01's bounded hard-kill window remains. |
| R-06 | The eight-entry write-target ring causes a completed save to lose bytes. | The ring is for immediate re-grant after a successful write, not the write itself (`src-tauri/src/path_broker.rs:10-14`). More than eight concurrent post-write re-grants could affect readback/open authority, not erase a saved file. |
| R-07 | Swallowing `record_write_target` errors is an ordinary lost-save path. | The file write has already succeeded. Failure requires broker-lock poisoning; release panic behavior aborts instead of continuing in that state. |
| R-08 | The initially hidden window can remain hidden forever if setup restore never arrives. | `src/app/useReadyShow.ts:59-62,91-102` has a 30-second fallback that shows the window. |
| R-09 | `open_linked_document(from: None)` is an arbitrary-file privilege escalation. | This is the intentional typed/pasted path UX, documented in `src/state/tauriBridge.ts:488-493`. Local HTML runs in an opaque-origin iframe without Tauri IPC, so document scripts cannot invoke the command. |
| R-10 | Release devtools are an undocumented backdoor. | F12 devtools are an intentional documented ViewRight feature (`state.md`, `docs/FEATURES.md:86`, and the Cargo feature comment). The contrary quote added to today's architecture draft does not exist in canonical policy. |
| R-11 | A symlink swap after grant bypasses the path broker. | `src-tauri/src/path_broker.rs:135-141` canonicalizes on every existing-file use. A swapped symlink resolves to the new target, which lacks a grant and is denied. |
| R-12 | Mermaid rendering has no debounce. | `src/documents/markdown/MarkdownView.tsx:53-66` debounces the preview source before the Mermaid component receives it. Theme changes correctly rerender immediately. |
| R-13 | Visible but unfocused windows should be forcibly suspended. | `src-tauri/src/webview_idle.rs:22-29` deliberately suspends only hidden/minimized windows; visible unfocused work may still be user-observable. This is policy, not a leak. |
| R-14 | `editsRef` grows forever after tabs close. | `src/app/useDocumentWatcher.ts:148-155` deletes the entry on close. |
| R-15 | Live URL preview's white page canvas is an application theme bug. | `src/documents/web/LivePreviewPane.tsx:54,59,71-72` themes the outer viewer while intentionally rendering a browser-like white page/device canvas. |
| R-16 | There is no shell error boundary. | `src/main.tsx:4,22-24` wraps the application in `AppErrorBoundary`. |
| R-17 | HTML CSP must be split per surface before launch. | `srcdoc` inherits the embedder CSP, and the locked HTML invariant requires the current app-wide allowances. A different architecture can be designed later, but the current exception is intentional and guarded. |
| R-18 | Render-isolated edit APIs described by planning docs were never implemented. | `src/app/useDocumentTabs.ts:57-75` implements `writeEditsLive`, `subscribeEdits`, and `getEditSnapshot`; regression guards cover the architecture. |
| R-19 | macOS traffic-light capture has a check/use race. | `src-tauri/src/traffic_lights.rs:91-101` holds the defaults lock across the state transition; the claimed interleaving is not possible. |
| R-20 | `functions/releases/latest.json.ts` is dead and should be deleted now. | Repository authority explicitly says older installed Tauri versions still call this thin proxy. It may be decommissioned only after those installs age out. |
| R-21 | Patch registration is a no-op that blocks the current release pipeline. | The cited behavior belongs to the legacy publisher. Canonical publishing is the exact published RightKit pipeline, which owns patch/update registration. L-13 covers removing operator ambiguity. |
| R-22 | PDF annotations/forms, regex/filesystem search, first-run sample files, or hybrid-Markdown expansion are missing launch blockers. | `docs/FEATURES.md` and `docs/GO-TO-MARKET.md` do not promise these for launch. They are future scope, not broken release commitments. |
| R-23 | The Rust surface is essentially untested. | The verified gate runs 83 Rust tests plus fmt/check/clippy; the audit's “32 files / 83 test attributes” framing does not establish missing coverage. Native artifact acceptance remains separately pending as C-03. |
| R-24 | Missing hosted CI is a release-process gap. | Hosted CI and installer workflows are explicitly forbidden for this project; verification, signing, and publishing are local through RightKit. |
| R-25 | A required runtime `.env`/configuration validation layer is missing. | The desktop app has no required runtime environment configuration of that kind. Release credentials belong to the local publishing pipeline, not app startup. |
| R-26 | The legacy and RightApps updater endpoints are an accidental authority conflict. | This is an intentional compatibility bridge: RightApps is authoritative; the legacy Worker is a thin proxy for old installs. |
| R-27 | The original MiniMax/Claude Tier 1–4 performance defects are still open. | `docs/PERF-AUDIT-2026-07-15.md` records the fixed pass and verification. Current code confirms heavy Rust operations moved off IPC, HTML fetches were parallelized, drafts/settings were debounced, restore fan-out bounded, markdown export/image dependencies lazy-loaded, PDF/DOCX search improved, watcher cleanup added, and resize/clipboard work corrected. Residual pieces are explicitly retained as M-10–M-16 and L-14. |
| R-28 | MiniMax's rejected side claims should be re-opened: eager fonts, cache bypass, unbounded broker, nested broker/DB locks, idle thread storm, printing timer leak, or inflated command/test counts. | The consolidated audit re-verified and rejected these claims; current code does not supply contrary evidence. They should not be re-chased without a reproduction. |
| R-29 | The application has a broad, launch-blocking performance architecture failure. | Viewer code splitting, lazy dependencies, bounded restore work, PDF visibility rendering, debounced find/drafts, and clean production builds are all present. Remaining risks concern unusually large documents and very long tab sessions and are ranked individually above. |
| R-30 | `Access-Control-Allow-Origin: *` on `viewright-stream://` exposes arbitrary local files. | Stream URLs contain broker-minted capability tokens, reject missing/unknown tokens, restrict MIME/size, and cannot enumerate paths (`src-tauri/src/binary_stream.rs:108-145`). The wildcard lets the renderer consume the custom protocol; it does not create a file grant. |
| R-31 | `updateLicense.ts` must be decomposed into four files before release. | The missing cited architect artifact makes the proposed boundary unverifiable, and size alone is not a behavioral defect. Concrete issues in that module are separately captured as M-02 through M-04; decomposition is optional implementation design. |
| R-32 | Historical plan filenames, an absent hosted EigenPal workflow, or the old `preflight:site` deliverable are missing runtime features. | The named implementation plans were superseded by different boundaries; hosted CI is forbidden; and the site source/release authority moved to Hetzner/RightKit. L-12 retains the real issue: mark those plans historical instead of treating planned filenames as current requirements. |
| R-33 | Schema migrations are absent and a general “PII purge” is a mandatory launch feature. | `src-tauri/src/persistence.rs:46-110` implements versioned migrations. Recent/session paths are intentional local-first product state; no launch promise requires a destructive global purge flow. Silent corruption fallback remains the concrete issue at M-09. |

## Release decision

**Do not call the current live artifacts launch-ready yet.** Resolve or explicitly accept C-01 through C-03. The medium and low items can be handled as a short launch-hardening queue, but none justifies reversing the local-HTML browser-parity decision.
