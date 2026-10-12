> Historical (2026-09-17). Current state: docs/ROADMAP.md.

# ViewRight Performance & Code-Health Audit — 2026-09-17

Scope: `src/` + `src-tauri/` at `bb038f52` (branch `main`). Performance-only lens: hotspots, dead code, duplication, AI-slop, over-bloated components. **Status: findings remediated 2026-09-18 across two passes — see "FIXED — measured improvements", "Remaining audit items — final dispositions", and "Verification evidence" at the end. Every deferred item now carries an evidence-backed disposition; no open follow-ups remain.**

**Coverage caveat:** the Legion frozen audit machinery degraded — Blueprint projection unavailable (`membrane-blueprint-output-outside-audit-boundary`), so only `core.repo` ran and every source-analysis lens was excluded (`incomplete: true`). This report is a manual audit backed by `knip` (dead code), `jscpd` (duplication), and direct source verification of every claim. Findings are verified-by-inspection, not provider-certified.

**Baseline:** the 2026-07-15 audit's fixes are confirmed landed (lazy `exportMarkdown`, debounced draft writes, rAF-coalesced PDF resize, parallel `htmlInline`, batched watcher key, async stream protocol, `spawn_blocking` on heavy commands, CSS-var diff cache). Duplication 1.65% (jscpd). Near-zero TODOs. Findings below are what *remains*.

---

## P0 — Proven main-thread blocker

### 1. `ocr_available` runs a live Vision pipeline synchronously on the UI thread

`src-tauri/src/commands/ocr.rs:57` — `pub fn` (not async), so Tauri executes `viewright_ocr::is_available()` inline on the main thread. `is_available()` isn't a flag check: it runs `recognize()` on a generated 16×16 probe, then cascades into a **second** `performRequests` on the embedded canary when the probe returns empty (`src-tauri/crates/ocr/src/lib.rs:147-158`).

Proven 2026-09-17: two app hangs (~54s, ~18s) traced to sync XPC → `aned` → `ANECompilerService` on a cold ANE model cache; identical standalone probe reproduced 33s + 31s, then 0.24s/0.10s warm.

Compounding: `src/documents/pdf/usePdfOcr.ts:101` fires `ocrAvailable()` on **every PdfViewer mount, uncached, no dedupe** — a session restore mounting N warm PDF tabs issues N sequential probes. Registered at `src-tauri/src/lib.rs:374`.

Fix: async/`spawn_blocking` (matching `ocr_page` at `ocr.rs:44`), process-wide result cache, and/or make `is_available()` not issue live Vision requests; bound + dedupe.

## P1 — Heavy work still on the UI thread

### 2. `commit_pdf_save`: whole-file read + base64 round-trip + atomic write, all synchronous

`src-tauri/src/commands/pdf_adapter.rs:143-160` (registered `lib.rs:379`): sync command → `fs::read` whole source PDF → `base64::encode(candidate)` (~1.33× size `String`) → `documents::write_bytes` → `write_binary_with_backup` (`src-tauri/src/documents.rs:363-392`): `fs::copy` full backup + `write_all` + `fsync` + rename. For a 50 MB PDF that's ~4 blocking passes over 50–67 MB on the UI thread.

Slop inside the same finding: the base64 encode exists only because `write_bytes` takes base64 — which immediately decodes it. A `write_raw_bytes` path removes the encode and ~117 MB of transient allocations for a 50 MB file. Two fixes in one edit.

### 3. Dead-but-duplicated close-all implementation in `useDocumentWatcher`

`src/app/useDocumentWatcher.ts:288-413` owns a complete close-all subsystem — `confirmCloseAll` state, `closeAll`, `confirmCloseAllSaveAll`/`DontSave`/`Cancel`, `closeAllInProgress` — exported in its return object at `:573-577`. **Nothing consumes it**: `useDocuments.ts:722` destructures only `{doClose, reopenLastClosed, requestClose, confirmSave, confirmDontSave, applyReload, reload, teardownDoc}` and implements its own parallel copy (`useDocuments.ts:733-887`), which is the live path (`App.tsx:127,155,1055,1255`).

~130 lines of dead code that also duplicates live semantics — the copies have already drifted (the dead copy reads `openDocs` directly; the live copy reads `openDocsRef.current` and adds block-draft resolution). Extraction leftover. Delete the watcher copy.

## P2 — Sync commands doing I/O on the UI thread

| Command | File:line | Work on main thread |
|---|---|---|
| `index_markdown_folder` | `commands/markdown_index.rs:60` | recursive dir walk + canonicalize + metadata per file (consent-gated, capped) |
| `inspect_markdown_resources` | `commands/markdown_resources.rs:74` | canonicalize + per-request fs stat |
| `save/commit/rollback_markdown_asset` | `commands/markdown_resources.rs:263/384/436` | file write/move per asset |
| `secure_device_id_get_or_create` | `commands/license.rs:929` | keychain access (first call ~100 ms) |
| `file_association_status` / `markdown_association_status` | `commands/mac_associations.rs:1092/948` | LaunchServices queries (usually fast, occasionally stalls) |

Each is small-bounded; the pattern is what matters — "sync command that can touch the filesystem or an OS service" deserves a default `spawn_blocking` policy.

### Async-but-blocking (wrong tier, not a UI freeze)

`prepare_pdf_save` (`pdf_adapter.rs:87`) and `compose_pdf_preview` (`:63`) are `async fn` but do `fs::read` + `sha256` + full PDF recompose inside the async body with no `spawn_blocking` — they block a tokio worker, starving other async commands during heavy PDF ops.

## Dead code — knip-flagged, manually spot-verified (knip has at least one known under-count: see `MarkdownCodeBlockEditor` correction)

**Unused files (5):**
- `src/documents/html/HtmlVisualRawIsland.tsx` — zero importers
- `src/documents/html/htmlSourcePatch.ts` — zero importers; live files still document it (see slop)
- `src/documents/html/htmlPerfCounters.ts`, `src/documents/html/perfCounters.ts`, `src/documents/markdown/performance/performanceCounters.ts` — three superseded perf-counter modules (live one is `src/documents/perfEventCounters.ts`)
- `src/documents/markdown/blockEditing/code/MarkdownCodeBlockEditor.tsx` — entire file is a `@deprecated` re-export alias. **Correction:** it is *not* import-free — `MarkdownCodeBlockEditor.test.tsx` imports the aliased name. Migrate the test (and any other consumers) to `MarkdownRawFenceEditor`, then delete the alias file and the `MarkdownCodeBlockEditor`/`MarkdownCodeBlockEditorProps` re-exports in `MarkdownRawFenceEditor.tsx:154-155`.

**Unused exports (43, notable subset):** `printPdfBytes` (`app/documentPrinting.ts:274`), `draftDirtyPaths`, `resolvePlanForSafeMatch`, 4 helpers in `htmlPmSerialize.ts`, 5 in `sourceMap.ts`, the `MarkdownSourceAdapter` bind/verify/fallback trio, `markdownChangeMapFromEdits`, `createMarkdownPerformanceFixtures`, `setFrontmatterProperty`, `findLinkAtOffset`, `findNearestOutlineNode`, `hasUtf8Bom`, `nodesById`, `kindForExtension`, `MermaidBlockHost`, plus the 7 `perfEventCounters` legacy aliases.

**Unused types (24):** including the whole `markdown/citations/types.ts` surface (`CslDatePart`, `BibliographyEntry`, `CitationMatch`) — citations scaffolded but never wired.

**Speculative Rust surface:** `pdf/model.rs` carries ~10 `#[allow(dead_code)]` items ("not yet called", "future CID-aware consumer", "current callers key off `family` instead"); `src-tauri/src/error.rs:8` holds variants "adopted incrementally".

**Unused enum members:** `MarkdownSurfaceId::{None, Diagnostics}` (`markdown/core/MarkdownDocumentTypes.ts:23,27`).

## Duplication — concrete clones (jscpd, verified)

| Clone | Size | Assessment |
|---|---|---|
| `app/documentPrinting.ts:101-172` ↔ `documents/pdf/pdfPrinting.ts:32-116` | 72 lines / 337 tok | print orchestration duplicated app-generic vs PDF — largest clone; consolidate into one printer with a PDF lane |
| `useDocumentWatcher` ↔ `useDocuments` | ~7 clusters, ~130 lines | the dead close-all copy — duplication *and* deadness in one |
| `MarkdownSplitPane.tsx:334-349` ↔ `mdx/MdxSplitPane.tsx:65-87` | ~15 lines each | same `liveText ?? text` → mirrored local state + prop ref + sync effect, twice; extract `useMirroredEditText` |
| `app/useDocumentSaver.ts` intra-file | 46-line + five ~10-line clones | docx/html/md save branches repeat teardown+conflict+draft scaffolding; extract shared prologue/epilogue |
| `sidebar/SidebarCollapsedRail` ↔ `SidebarExpandedPanel` | 3 clones (~30 lines) | row/menu JSX repeated across sidebar variants |
| `app/useGlobalShortcuts.ts` | 27-line intra clone | two handlers, identical body shape |
| `CommandPalette`/`ModalShell`/`SidebarDocumentMenu` | ~15 lines ×3 | modal keydown/dismiss boilerplate — extract `useModalDismiss` |
| `html/HtmlSafeBlockEditor.tsx` intra-file | 4 clones, 10-20 lines | repeated toolbar/selection blocks |

## "AI slop" — evidence-backed instances

1. **Ghost-module comments.** `htmlPmSerialize.ts:11`, `:276`, `sourceMap.ts:840` describe the serialization contract in terms of `htmlSourcePatch` — a module that no longer exists.
2. **Stated-but-false justification.** `perfEventCounters.ts:87-94` exports 7 "legacy aliases used by some test imports" — knip scans test files (entry points) and reports every alias unused.
3. **Defensive-without-load-bearing.** `usePdfOcr.ts:106` calls `ocrAvailable` "a non-throwing capability check" — understates that it performs live Vision work.
4. **Extraction residue.** The watcher/`useDocuments` close-all pair — extraction done by copy, both kept.
5. **Mirrored derived state.** `liveText ?? text → useState → ref-tracked useEffect sync` in both split panes — the same synchronization pattern duplicated twice (extract a shared hook, preserving local-editing + sync semantics). Note: this does *not* imply extra document copies — JS strings are shared by reference; the issue is sync complexity, not memory.

## Over-bloated — decomposition flags (by responsibility, not size)

| File | Lines | Distinct responsibilities inside one unit |
|---|---|---|
| `documents/html/HtmlDocument.tsx` | 2063 | **32 useEffects** coordinating ≥5 subsystems: dual-mode iframe lifecycle (safe/interactive), live CSS hot-apply bridge, sub-page session buffers, PM block-editor DOM resolution, find/undo/redo/keep-alive. Seams: `useHtmlPreviewLifecycle` (iframe gen + srcDoc rebuild + hot-CSS), `useHtmlSubPages`, `HtmlSourceDrawer` |
| `documents/pdf/PdfViewer.tsx` | 1559 | 23 effects: fit/scale math, search, OCR, thumbnails, print, save flow → `usePdfFit`, `usePdfSaveFlow`, toolbar split |
| `documents/markdown/MarkdownEditor.tsx` | 1494 | PM editor + projection + protected-block routing |
| `documents/html/HtmlSafeBlockEditor.tsx` | 1433 | PM schema + plugins + DOM sync + toolbar inline; zero useMemo/useCallback — schema/plugins/toolbar are separable modules |
| `app/useDocuments.ts` | 1126 | tabs + drafts + watcher orchestration + 4 confirm dialogs + conflict + fingerprints + HTML session; the 30-prop deps tunnel into `useDocumentWatcher` shows the seam exists but isn't finished |
| `app/App.tsx` | 1343 | shell + restore orchestration + warm-MRU rebuild + clipboard/dnd/keyboard wiring |
| `documents/html/htmlOperationPlanner.ts` | 1687 | planner — verify separable passes before splitting |
| `src-tauri/src/commands/mac_associations.rs` | 1618 | three `cfg` platform families in one file → `macos.rs`/`windows.rs`/`stub.rs` |
| `pdf/compose.rs` / `inspect.rs` / `model.rs` | 2044/1585/1327 | domain-heavy; moderate priority |

## Supplemental verification (added post-report)

What the first pass didn't run, run now:

- **`tsc --noEmit`**: clean, 0 errors.
- **`biome lint`**: clean, 720 files, no findings — so the knip unused-export list is the whole TS dead-code surface; no additional unused vars/imports exist.
- **`cargo check --workspace`** (rightkit, cold build): clean, zero warnings — no rustc-flagged unused imports or dead functions beyond the `#[allow(dead_code)]` items already listed.
- **Rust dependency usage (manual `cargo udeps` substitute)**: all **58 dependency declarations / 50 distinct names** across the 3 manifests (including `target.'cfg()'` sections) verified used — each has `use dep::`/`dep::ident` references in its crate's code (spot-verified real path uses, not comments). No unused direct Rust dependencies found by this scan. (`cargo-udeps` itself isn't registered in rightkit / not on PATH — this manual scan covers direct manifest deps; transitive-level analysis would still want the real tool.)
- **knip blind spot partially closed**: the 19 most-flagged unused exports were grepped across all non-TS surfaces (`.mdx`/`.css`/`.md`/`.html`/`.json`/`.mjs`) — zero string/dynamic references found. Caveat: knip under-counted at least one case (`MarkdownCodeBlockEditor`, which has a test importer — see correction below), so treat the list as high-confidence-but-reviewable, not absolute.
- **Rust-side duplication** (jscpd `-f rust`, 52 files): 48 clones, 2.59% — slightly worse than the frontend's 1.65%. Real findings:
  - `src/binary_stream.rs` ↔ `src/site_root.rs` — **5 clones, ~60 lines**: the same path-validation/canonicalization logic duplicated between the two custom protocol handlers. Extract a shared `validate_stream_path`.
  - `crates/pdf/src/inspect.rs` ↔ `crates/pdf/src/save.rs` — 26-line + 13-line clones: content-walk/verify logic duplicated between inspect and save lanes.
  - `inspect.rs` intra-file — 23/16/14-line clones (the file is also 1585 lines — feeds the decomposition table).
  - `model.rs` ↔ `save.rs` — 15-line clone.
  - `commands/clipboard.rs` intra-file — 3 clones (platform-variant boilerplate).
- **Bundle measurement** (`vite build`): 19 MB dist, 381 chunks, entry `index-*.js` 384 kB (110 kB gzip) — the lazy-island design holds. Largest lazy islands: `DocxPane` 1.13 MB (vendored EigenPal editor — known), `cpp` grammar 785 kB, `wasm` 622 kB, `cytoscape` 435 kB, `pdfPrinting` 430 kB.
  - **KaTeX ships as two versions, not a bundler dup**: `katex-CiJ_n4H9.js` (258.63 kB) is the app's `katex@0.18.4`; `katex-CXMH3UgJ.js` (258.69 kB) is `katex@0.16.47` required by `mermaid@11.17.0` (`katex: ^0.16.47`). Manual chunking cannot deduplicate different versions — resolution requires a compatible version alignment (e.g. a mermaid release that accepts `^0.18`) or an explicit override reviewed for rendering-compat risk.

## Dependency freshness (`pnpm outdated` + `cargo outdated`, 2026-09-17)

**npm — 31 outdated packages** (all currently-resolved versions vs latest published):

*Major bumps (need changelog review):*
- `mermaid` 11.17.0 → 12.0.0 — major; check breaking changes against `MermaidBlock` usage
- `vitest` 4.1.11 → 5.0.0 (dev) — major; test-infra only

*Minor:*
- `pdfjs-dist` 6.2.108 → 6.3.289 — largest gap among runtime deps; pdf.js minor releases are usually safe but this is a full minor
- `react` + `react-dom` 19.2.8 → 19.3.0
- `@tauri-apps/plugin-http` 2.5.9 → 2.6.0, `@tauri-apps/plugin-updater` 2.10.1 → 2.11.0
- `vite` 8.2.2 → 8.3.0 (dev), `happy-dom` 20.11.6 → 20.14.3 (dev)
- `@types/react`/`@types/react-dom` 19.2.x → 19.3.0 (dev)
- `jscpd` 5.0.16 → 5.2.0, `knip` 6.32.2 → 6.35.1 (dev)
- `@rightkit/*`: legal 0.3.0→0.3.1, legal-ui 0.1.0→0.1.1, license 0.1.6→0.1.7, logs 0.1.3→0.1.4, release 0.2.92→0.2.104, tauri 0.1.0→0.1.1, updates 0.2.3→0.2.4 — internal packages, batch-bump together

*Patch:* `@biomejs/biome` 2.5.9→2.5.13, `@codemirror/search` 6.7.1→6.7.2, `@codemirror/state` 6.7.1→6.7.4, `@codemirror/view` 6.43.9→6.43.11, `@testing-library/react` 16.3.2→16.3.3, `@vitejs/plugin-react` 6.1.0→6.1.1, `dompurify` 3.4.14→3.4.15 (**security-adjacent — prioritize**), `jszip` 3.10.1→3.10.2, `katex` 0.18.4→0.18.7, `prosemirror-transform` 1.12.0→1.12.1, `prosemirror-view` 1.42.2→1.42.3.

**Cargo — workspace `viewright` + `crates/pdf` + `crates/ocr`:**

*Direct/manifest-level outdated:*
- `dirs` 6.0.0 → 7.0.0 (major)
- `encoding_rs` 0.8.35 → 0.8.41
- `tauri-plugin-dialog` 2.7.2 → 2.7.3, `tauri-plugin-fs` 2.5.1 → 2.5.2, `tauri-plugin-http` 2.5.9 → 2.6.1, `tauri-plugin-single-instance` 2.4.3 → 2.4.4, `tauri-plugin-updater` 2.10.1 → 2.11.0, `tauri-plugin-wdio-webdriver` 1.3.0 → 1.4.0
- `ureq` 3.4.0 → 3.4.2
- `webview2-com` 0.38.2 → 0.39.1, `windows` 0.61.3 → 0.62.2 + the whole `windows-*` family (0.60–0.61 → 0.62-line) — Windows-only, batch as one bump
- `schemars` 0.9.0 → compat 1.2.2, `hashbrown`/`indexmap` show older *compat* pins alongside newer resolved versions — worth a `cargo update -p` pass
- `crates/ocr`: no outdated deps

*Removed/renamed transitives* (informational — upstream dropped them, nothing to do): `proc-macro2`, `quote`, `syn`, `unicode-ident`, `equivalent`, `foldhash`, `serde_derive`, `serde_core`, `windows-implement`, `windows-interface` — these appear because latest versions of their parents no longer depend on them.

**Priority:** `dompurify` patch first (sanitizer on the HTML path), then the tauri-plugin patch cluster + `pdfjs-dist` minor, then `dirs`/`mermaid`/`vitest` majors as a deliberate pass, then the `windows-*` family before the next Windows release.

## Already-tracked debt (not re-reported)

Roadmap §2 covers: PDF range streaming, markdown preview virtualization + byte-bounded parse cache, HTML asset byte budgets, PM doc projection cache, DOCX encode off-thread, settings-context split, image memory ceiling, keep-alive eviction. Still open.

## Suggested order

1. `ocr_available` → async + cached + non-live capability check (proven user-facing hang).
2. Delete the dead close-all block in `useDocumentWatcher` + the 5 dead files + alias exports (~400 lines; removes a diverging duplicate — low-risk once the `MarkdownCodeBlockEditor` test importer is migrated).
3. `commit_pdf_save` → `spawn_blocking` + kill the base64 round-trip.
4. Sweep remaining sync file-IO commands onto `spawn_blocking`; fix the two async-but-blocking PDF commands.
5. Dedupe: `useMirroredEditText` hook, print pipeline, `useDocumentSaver` prologue/epilogue, `useModalDismiss`.
6. Decompose `HtmlDocument` along the iframe/sub-page/editor seams.

---

# Remediation status — 2026-09-18

All findings above were implemented across four parallel lanes and verified end-to-end. Status of every item:

## FIXED — measured improvements

**1. `ocr_available` off the UI thread + bounded, non-accumulating probe (P0).** `ocr.rs`: `async` command → `bounded_probe(&OCR_AVAILABLE, OCR_PROBE_WAIT, viewright_ocr::probe_available)`. Final design: a process-wide `ProbeSlot` (mutex over `Option<Arc<watch::Sender<Option<ProbeResult>>>>`) — the watch channel *is* the shared probe handle. Contract: **at most one blocking-pool worker exists at a time** — the first caller installs the sender and spawns the worker; every other caller (including retries after a timeout) `subscribe()`s to the same in-flight probe. Caller-side `tokio::time::timeout` (`OCR_PROBE_WAIT = 90s`, above the observed ~64s cold ANE compile) returns **`Err`** without abandoning the worker — the verdict still lands in the channel via `send_replace`, so a retry attaches to the same probe and picks up the real result; a timed-out caller demonstrably spawns no second worker (`timed_out_probe_is_not_cached_and_later_retry_succeeds` asserts `CALLS == 1`). `catch_unwind` converts probe panics into channel `Err`s so subscribers never hang. Transient failure semantics: `probe_available` is tri-state — backend-unavailable returns `Ok(false)` (stable, cacheable), operational failures return `Err` (transient); an observed `Err` verdict retires the slot (guarded by `Arc::ptr_eq`) so the next call starts a fresh probe, while a completed `Ok` verdict serves later calls instantly from the channel. The earlier `OnceLock<bool>` version (commit `91194353`) cached backend-`false` and conflated operational failure with absence — replaced for exactly that reason. Regression coverage: `bounded_probe_resolves_and_caches_a_fast_probe`, `timed_out_probe_is_not_cached_and_later_retry_succeeds`, `concurrent_callers_share_one_probe` (`CALLS == 1`), `panicking_probe_is_transient_not_cached`, `transient_probe_error_is_not_cached_and_recovers`. `tauriBridge.ts`: `ocrAvailableProbe ??= invoke(...)` shares one promise across N PdfViewer mounts; rejection nulls the slot so transient failure isn't cached; tests cover concurrent dedup and post-failure retry.
- **Runtime-verified (dev)**: dev app launched with a restored-PDF session; Vision/e5rt activity fired at mount (same signature as the original incident) on a **tokio blocking-pool worker** while the main thread sat in the AppKit event loop (`mach_msg`), zero "dispatch stuck" WebKit messages, `md:cold-mount` 5 ms + content paint during the probe. (Captured on the `OnceLock` revision; the installed-app run below covers the final design.)
- **Runtime-verified (installed, final binary)**: signed+notarized `ViewRight Verify.app` (release `tauri build --target aarch64-apple-darwin --bundles app`, identifier `app.viewright.verify`) launched with a session whose active tab is a PDF — `sample` captured `commands::ocr::bounded_probe` → `viewright_ocr::probe_available` → `recognize_lines` → `VNRecognizeTextRequest performRequests` executing on a tokio `BlockingTask` worker while the main thread sat in `_DPSNextEvent`/`mach_msg`; renderer logged `open:read` 6 ms, `open:ready` 6 ms, `pane:active:paint` at +150 ms. Responsive throughout the probe — the original 54 s freeze path cannot recur. (Session pointed at a `/tmp` PDF for the run because the new bundle ID has no removable-volume TCC grant; user's real session DB restored afterward.)
- **macOS error classification (follow-up)**: the backend previously collapsed every unsuccessful Vision outcome into the `macos-vision-unavailable:` prefix *and* cached a failed canary check process-wide in a `OnceLock<bool>` — one XPC hiccup would permanently report "no OCR". Now `recognize_lines` classifies `performRequests` failures by NSError domain+code (`classify_request_error`): only a `VNErrorDomain` capability code (`UnsupportedRevision`, `InvalidModel`, `DataUnavailable`, `UnsupportedComputeStage/Device`, `UnsupportedRequest`, `NotImplemented`) earns the unavailable prefix; transient codes (`Timeout`, `IOError`, `InternalError`, `RequestCancelled`, `OperationFailed`, …) and foreign domains (XPC/Cocoa) stay unprefixed and retryable. The canary self-check is tri-state (`HealthCheck::{Healthy, Unavailable, Transient}`): an empty canary result is `Transient` (a starved service may recover), and the `OnceLock<()>` caches **only** a proven `Healthy` verdict — failed checks re-probe on the next call. `recognize()` maps a transient self-check to an unprefixed "retry recognition" error, preserving `probe_available`'s `Err` → retry contract end-to-end. Regression coverage goes through the adapter classification itself: `capability_errors_classify_as_unavailable`, `transient_vision_errors_stay_retryable`, `foreign_error_domains_stay_retryable` (real `VNErrorDomain`/`VNErrorCode` values), `health_check_classifies_canary_outcomes`, `failed_health_check_is_never_cached` (Transient → re-probe → Healthy → cached).

**2. `commit_pdf_save` (P1).** `pdf_adapter.rs:168-196`: entire body — token consume, same-path broker auth + `fs::read` recheck, `require_write_target` authorization, atomic write, `record_write_target`, `invalidate_source` — inside one `spawn_blocking`. New `documents::write_raw_bytes` (`documents.rs:368`) takes candidate bytes directly, killing the base64 encode→decode round trip (~117 MB transient for a 50 MB file) while preserving `MAX_BINARY_BYTES`, backup copy, temp file, `sync_all`, rename (and the Windows remove-then-rename path). `prepare_pdf_save`/`compose_pdf_preview` now offload `fs::read`+sha256+recompose to the blocking pool — no more async-but-blocking starvation.

**3. Remaining blocking commands (P2).** `markdown_index`, `markdown_resources`, `license` (keychain), `mac_associations` (LaunchServices), `system_fonts`, `library`, `settings`, `documents` — eligible filesystem/OS-service work moved to `spawn_blocking`; `State<'_,T>` non-`'static` borrows replaced with `AppHandle` + `app.state::<T>()` inside closures (the codebase's existing `read_clipboard_content` pattern). Second-pass catch: `inspect_pdf_page` (`pdf_adapter.rs`) still did `fs::read` + parse inline on a Tokio worker — now offloaded behind `spawn_blocking`, closing the last known async-but-blocking command.

**4. Dead code removed.** All 6 files deleted (HtmlVisualRawIsland, htmlSourcePatch, htmlPerfCounters, perfCounters, performanceCounters, MarkdownCodeBlockEditor — its test consumer migrated to `MarkdownRawFenceEditor` first, per the audit correction). The ~130-line dead-and-drifting close-all copy in `useDocumentWatcher` deleted; `perfEventCounters.ts` legacy aliases gone (85 lines, no aliases remain). Post-cleanup knip reports zero unused files/exports/duplicates. Retained deliberately as contract/scaffold surface: `printPdfBytes`, citation types, `MarkdownSurfaceId::{None,Diagnostics}`, mdast re-exports, `BlockEditorProps`/`Command`, `MarkdownAssetTransaction`, `EditorMode`, `HtmlOperationName`, performance-budget types.

**5. Verified duplicates consolidated.** Print pipeline → `app/printPipelineShared.ts` (used by `documentPrinting.ts` + `pdfPrinting.ts`); modal dismiss → `app/useModalDismiss.ts` (CommandPalette/ModalShell/SidebarDocumentMenu); mirrored edit text → `documents/useMirroredEditText.ts` (MarkdownSplitPane + MdxSplitPane — local-editing and prop-sync semantics preserved per the audit correction); sidebar row/menu clones → shared `SidebarRow`/`SidebarMenus`/`SidebarPrimitives`; ghost-module comments documenting dead `htmlSourcePatch` corrected.

**6. Decomposition (justified seams only).** `HtmlDocument.tsx` 2063→1674 via 7 extracted hooks (`useHtmlSubPages`, `useHtmlPreviewLifecycle`, `useHtmlLiveCssBridge`, `useHtmlColdState`, `useHtmlBlockUndoRedo`, `useHtmlReload`, `useHtmlInframeTarget`) — contiguous effect/responsibility seams, ordering preserved. `PdfViewer.tsx` 1559→1370 via `usePdfFit`/`usePdfPreviewRecompose`/`usePdfSavePlan`. `HtmlSafeBlockEditor.tsx` 1433→1072 via `htmlPmBlockHelpers.ts`, public re-exports preserved. Second pass (2026-09-18): `MarkdownEditor.tsx` 1494→743 (`pmEditorState`, `useMarkdownSearchProvider`, `useMarkdownImageIngest`); `useDocuments.ts` 1125→689 (5 hooks); `App.tsx` 1343→1039 (3 hooks); `htmlOperationPlanner.ts` 1687→809 + 3 domain modules behind the facade; `mac_associations.rs` → 4-file cfg-family directory.

**7. Dependencies applied.** ~29 npm + 8 Cargo manifest bumps; `pnpm-lock.yaml` + `Cargo.lock` regenerated; `biome.json` schema URL synced to 2.5.13. `pnpm audit --prod`: no known vulnerabilities. Second pass: `vitest 4.1.11 → 5.0.0`, `mermaid → 11.17.2` (in-range), `prosemirror-view` override `1.42.2 → 1.42.3` (floor reconciled, single shared copy kept), `indexmap 2.14.0 → 2.14.2`. `pnpm outdated` post-pass: only mermaid remains, by the evidenced KEEP above.

## Remaining audit items — final dispositions (2026-09-18 pass)

Every previously deferred item was reviewed with independent evidence. `FIXED` items ship in this pass; `KEEP` items were retained because the review showed changing them adds risk without benefit.

- **`mermaid` 11→12 — KEEP (reviewed, evidence-backed).** Mermaid 12 switches the default layout engine to ELK, adds an `elkjs` dependency, and raises the browser/runtime floor; `MermaidBlock` initialization does not pin `layout: "dagre"`, so the bump silently changes every rendered diagram. Mermaid 11.x remains maintained — updated in-range to `11.17.2`. `pnpm audit --prod` shows no vulnerability requiring the major.
- **`vitest` 4→5 — FIXED.** Applied `5.0.0` (`5.0.1` is inside the `minimumReleaseAge` quarantine; `^5.0.0` resolves it after). The new `clearMocks` default exposed one real test smell — `DocxPane.test.tsx` observed `setGoogleFontsEnabled` calls leaked from module-import time; the test now re-evaluates the module inside the test so it is self-contained. Suite green: 255 files / 2119 tests.
- **`windows-*`/`webview2-com`/`windows-core` family — KEEP (structural).** ViewRight's direct `windows`/`webview2-com` types must unify with the versions Wry/Tauri pin; an independent bump cannot compile (type mismatch), and the coordinated bump is upstream-owned. Re-verified this pass — no independent action exists.
- **`dirs` 6→7 — KEEP (already applied).** The app already uses `dirs 7`; the remaining `dirs 6` copy is upstream-owned through Tauri/Wry. No action available.
- **KaTeX two-version bundle — KEEP.** `mermaid@11` pins `katex ^0.16.47` (still true at mermaid@12) while the app uses KaTeX 0.18; mermaid lazy-imports katex so the 0.16 chunk loads only for math-bearing diagrams. Forcing one version risks Mermaid math styling with no benefit.
- **`schemars`/`hashbrown`/`indexmap` duplicate families — KEEP + one FIX.** The duplicate majors are upstream-pinned compatibility families. `indexmap 2.14.0 → 2.14.2` was the only actionable patch — applied (`Cargo.lock`).
- **`prosemirror-view` floor vs override — FIXED (reconciled).** The override exists to force one shared PM instance for EigenPal (`vendor/docx-editor` wants `^1.41.6`); it sat at `1.42.2` while the declared floor was `^1.42.3`. Override bumped to `1.42.3` — floor satisfied, single copy preserved per the guard test. (`1.42.4` is inside the release-age quarantine.)
- **`useGlobalShortcuts` dead duplicate literal — FIXED.** Two identical 25-property `latestRef` literals existed; the `useRef(initial)` literal was dead (overwritten before any effect read it). Removed — one definition remains.
- **`useDocumentSaver` PDF save/save-as skeleton — FIXED.** Extracted `performPdfSave` parameterized on `options.target`: in-place runs `markSavedInPlace` + `saveSucceeded`, target runs `finishSaveAsSwap`. The drift the clone hid is unified — save-as failures now log `save:error` perf events exactly like in-place failures. Smaller lookalikes reviewed and kept (handler-shape boilerplate below the extraction-value bar).
- **Rust-side clone residuals — FIXED (this pass).** `app_paths::app_data_namespace()` replaces the `ViewRightDev`/`ViewRight` literal repeated in `lib.rs`, `pdf_bench.rs`, `logs.rs`, `persistence.rs`, `setup_recovery.rs`; `path_broker::mint_unique_token()`; `html_assets::resolve_sized_asset()`; `license.rs` keyring helper consolidation; `persistence/tests.rs` `TempDb` cleanup guard + fixture helpers; pdf `compose.rs` fixture + `dict_entry_clone` helpers; `font.rs` shared `glyph_ids_for_text`; `inspect.rs` adopts `TextState::origin()` (obsolete dead-code allowance removed); `context_menu.rs` COM plumbing consolidated behind `remove_menu_items_where` (verified on the Windows host); `error.rs` `FileLocked` dead variant removed (zero consumers — the enum's `#[allow(dead_code)]` went with it). `pdf_adapter::read_authorized_pdf_bytes` kept only at `commit_pdf_save` where auth+read are co-located — `inspect_pdf_page`/`compose_pdf_preview`/`prepare_pdf_save` keep `fs::read` inside `spawn_blocking` (integration review caught and reverted an offload regression).
- **`persistence/tests.rs` intra-file fixture clones — FIXED** (part of the same lane: `TempDb` guard + shared fixture builders).
- **`pdf/model.rs` `#[allow(dead_code)]` surface — KEEP.** Reviewed: documented §-taxonomy wire/API surface, not accidental dead code; removing it is a spec decision. The one *obsolete* allowance (in `inspect.rs`) was removed.
- **`MarkdownEditor.tsx` — FIXED.** 1494 → 743 via three seam-verified extractions: `projection/pmEditorState.ts` (pure ProseMirror state helpers), `useMarkdownSearchProvider.ts` (search/replace provider state + registration), `assets/useMarkdownImageIngest.ts` (image paste/drop/native ingest + rollback lifecycle). Mount composition and ordering-sensitive transaction logic stay inline.
- **`useDocuments.ts` — FIXED.** 1125 → 689 via `usePendingSavePaths`, `useSetupRecovery`, `useAutoSave`, `useCloseAll`, `useDraftConfirmGate`. Cycle breakers, mirror refs, and dialog-state ordering stay inline.
- **`App.tsx` — FIXED.** 1343 → 1039 via `usePaneLiveness`, `useDocumentZoom`, `useHtmlSessionProps`. Clipboard helpers, tab navigation, and composition-root JSX stay inline.
- **`htmlOperationPlanner.ts` — FIXED.** 1687 → 809-line facade plus `htmlPlanLocations.ts` (231), `htmlInlineTextPlan.ts` (378), `htmlTablePlans.ts` (319). Facade re-exports preserve every existing importer and test.
- **`mac_associations.rs` cfg-family — FIXED.** 1643 lines → `mac_associations/{mod,macos,windows,stub}.rs`; `generate_handler!` paths preserved via `pub use {family}::*`. macOS 13/13 tests, Windows 11/11 (incl. `windows_classes_match_installer_association_names`), stub family verified under `aarch64-apple-ios`. Bonus fix: the macOS-only shared helpers are now `#[cfg(any(target_os = "macos", test))]` — Windows builds at **zero warnings** (10 pre-existing dead-code warnings eliminated; `pdf_bench_activate_foreground`'s unused `app` renamed `_app` for the same reason).
- **`HtmlDocument.tsx` residual seam — KEEP.** Reviewed: the remaining block-edit coordination is interleaved with mount ordering and the already-extracted `useHtmlBlockUndoRedo`; a session hook would thread refs through three layers for marginal line reduction. 2063→1674 stands from pass 1.
- **Release `panic = "abort"` vs `catch_unwind` — KEEP (documented).** In shipped builds a probe panic aborts rather than yielding a transient `Err`, matching the app's panic policy; the catch remains for dev/test.
- **Duplication numbers (fresh measurement).** Rust: **49 → 36 clones, 2.20% → 1.48% duplicated lines** (313/21091) under the audit's jscpd scope. Frontend: 375 clones / 3.22% under default jscpd scope — the two genuine clone families (`useGlobalShortcuts`, `useDocumentSaver`) were removed; the residue is sub-10-line lookalikes and test-fixture shapes the reviews judged divergent or cosmetic (each KEEP carries a seam/behavior reason above).

## Verification evidence

- `tsc --noEmit` clean; `biome` clean (742 files); full suite **255 files / 2119 tests pass on vitest 5.0.0**; `pnpm audit --prod` clean.
- `rightkit cargo check --workspace`, `check --all-targets`, `clippy --all-targets -D warnings`, `fmt --check` — clean on macOS. Workspace tests: **182 lib + 13 ocr + 90 pdf + 3 integration = 288 pass**.
- **Windows host** (`win`, scratch clone + full working diff): `rightkit cargo check -p viewright --all-targets` clean at **zero warnings** (the 10 pre-existing macOS-dead-code warnings are gone — helpers now `#[cfg(any(target_os = "macos", test))]`); `rightkit cargo test -p viewright --lib` **180/180 pass** including all `mac_associations::windows` tests.
- Runtime (dev): dev app with seeded session (active md + warm-restored `sample.pdf`) — restore → PDF mount → e5rt/Vision probe on tokio blocking worker, main thread in AppKit runloop, zero dispatch-stuck events, app responsive throughout.
- Runtime (installed, final binary): signed+notarized `ViewRight Verify.app` (release `tauri build --target aarch64-apple-darwin`, identifier `app.viewright.verify`) restored a session whose active tab is a PDF — `sample` captured `bounded_probe` → `probe_available` → `recognize_lines` → `VNRecognizeTextRequest performRequests` executing inside a tokio `BlockingTask` while the main thread sat in `_DPSNextEvent`/`mach_msg`; renderer logged `open:read` 6 ms, `open:ready` 6 ms, `pane:active:paint` at +150 ms — responsive throughout the probe.
- Rust duplication: 53 → **36 clones**, 2.44% → **1.48%** duplicated lines across the two remediation passes.
- **Vision classification follow-up**: macOS `rightkit cargo test -p viewright-ocr` 13/13 (5 new adapter-classification + health-check tests, 2 live-Vision tests); `cargo check --workspace`, `clippy --all-targets -D warnings`, `fmt --check` clean. Windows host (`win`, scratch clone + working patch): `rightkit cargo test -p viewright-ocr` 8/8 including `native_backend_probes_available` — a live `probe_available()` → `Ok(true)` against the real WinRT engine, exercising the same tri-state contract natively.
