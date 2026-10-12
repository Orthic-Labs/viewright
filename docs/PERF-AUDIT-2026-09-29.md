> Historical (2026-09-29). Current state: docs/ROADMAP.md.

# ViewRight Performance, Resource & Code-Health Audit — 2026-09-29

Scope: whole repo at `4914d3c` (`main`), 0.1.123. Lens: speed, lowest resource use, quick startup, low
latency, bundle/installer size, dead code, duplicated or needlessly complex logic, and native APIs
not being used.

Method: static tooling (`knip`, `jscpd`, `cargo machete`, `cargo tree`), a production `vite build`
inspected chunk by chunk, five parallel read-only code reviews (startup, Rust/IPC/binary, app shell,
document engines, bundle/dependencies), and targeted Node/Vitest measurements with the repo's own
fixtures. Every claim below carries a tag:

- **[measured]** — reproduced with a timing probe in this audit.
- **[verified]** — the cited code was re-read and the mechanism confirmed.
- **[reported]** — from a reviewer, with file:line evidence, not independently re-checked.

Coverage caveats: timings are V8/Node (the app runs JSC on macOS and Chromium/WebView2 on Windows —
absolute numbers differ, scaling does not). No installed-app, cold-start, memory, or GPU measurement
was possible from this Linux container; those need the Mac/Windows machines. Baseline: the
2026-09-17 audit's fixes are confirmed landed (OCR probe, PDF commit, markdown/licence commands async;
dead close-all code gone). Static health is good: 0.78% duplication, no unused Rust crates, one unused
JS export.

---

## Tier 0 — Large-document Markdown latency (user-felt, measured)

The M5 suite covers single-character typing, paste, local patch and undo. It never measures a
**newline edit**, and that is where the cost is.

| Operation (core only, no rendering) | 10k chars | 50k chars | 250k chars | Budget |
|---|---|---|---|---|
| Type one character | 1.6–3.2 ms | 2.7–4.9 ms | 13–24 ms | 32 ms |
| **Enter / paragraph split** | **56–96 ms** | **285–371 ms** | **2.0–3.7 s** | 32 ms |
| Full `markdownToPmDoc` parse | 64 ms | 340 ms | ~2.0 s | — |
| Undo+redo of one keystroke | 3.4 ms p95 | 7.5 ms p95 | 41.5 ms p95 | 50 ms |

### 0.1 Any newline edit falls off the local reconcile path into a full re-parse + O(N²) match — [measured]
`reconcileMarkdownSourceMap.ts:245-246` returns `null` from the single-block fast path whenever the
change contains `\r` or `\n`. The global path then rebuilds candidates for the whole document and
`pickBestByExactFingerprint` (`:358`) scans every candidate for every old node (≈3.5k × 3.5k at 250k).
Fix (M): index candidates by `kind\0rawHash\0semanticKey` (pass becomes O(N)); add a windowed local
path that re-parses from the containing top-level block to the end of the next block and accepts it
only when the window's last block ends on the mapped old boundary (fences/HTML/lists/definitions fall
back to global). Add an Enter case to the M5 corpus.

### 0.2 Typing in the Source drawer re-projects the hidden hybrid editor on every keystroke — [verified mechanism, reported cost ~1.5 s @250k, ~0.3–0.4 s @50k]
The hybrid view stays mounted; its core subscriber calls `syncFromCore` unconditionally
(`MarkdownEditor.tsx:630`) → `projectMarkdownToPm` → full `markdownToPmDoc` (`MarkdownProjection.ts:148`).
Fix (S): skip while hidden, set a dirty flag, re-project once on reveal/idle. Follow-up (M/L): project
only the top-level groups in `summary.oldToNew`.

### 0.3 Undo/redo redoes work the history already knows — [measured]
`commitHistoryTransition` (`MarkdownDocumentCore.ts:425`) re-derives the change with an O(n)
prefix/suffix scan (`diffMarkdownTransition`, ~2.2 ms × 2 at 250k) and then re-applies it to the old
buffer (`buffer.apply(diff)`, ~5.8 ms) only to obtain a change map. Profile at 250k: 37 ms avg =
6.0 applyResolved + 5.8 re-apply + 25.5 scan/reconcile/`toRaw`/preserved-ids/GC.
Fix (S): check `sourceMapCache.get(nextLogical)` first (undo right after an edit becomes a cache hit);
build the change map from the group's resolved edits via `applyResolvedWithChangeMap`; add an all-LF
fast path so `toRaw()` returns `logicalSource`. Estimate 25–37 ms → ~5–8 ms.

### 0.4 Undoing a coalesced typing burst is O(commands × document) — [reported: 72 ms for 30 keys, ~700 ms for 300 keys @250k]
`undo()` applies each inverse to a fresh buffer (`MarkdownDocumentCore.ts:346`); coalescing has no size
cap (`MarkdownHistory.ts:164`). Fix (S/M): merge adjacent single-range edits when coalescing, or compose
the group's changes and apply once.

### 0.5 The 90 ms notify loops back into `replaceFromExternal` with an O(N²) no-op — [reported: ~60 ms @250k per pause]
`useMirroredEditText.ts:24-27` → `core.replaceFromExternal` → `toRaw()`, full compare, and
`newMap.nodes.filter(n => oldMap.nodes.some(...))` (`MarkdownDocumentCore.ts:518`). Fix (S): early return
when `next === lastPublishedRaw`; use a `Set` in `buildExternalSummary`.

### 0.6 Other per-keystroke whole-document work — [reported]
- Issues panel re-parses the full document per commit (`analyzeMarkdown.ts:130`); Outline memoizes on a
  fresh `core.snapshot()` object (`useMarkdownOutline.ts:39`) so it rebuilds on caret moves. Key both on
  `core.state.revision`.
- `snapshot()` deep-copies ~3.5k nodes just to read `.logicalSource` on hot paths
  (`pmProjectionSync.ts:95`, `useCodeMirrorSourceEditor.ts:224,344`). Add a `logicalSource` getter.
- Local reconcile re-slugs every heading with a new `GithubSlugger` per keystroke; re-slug only on
  heading text change.
- Code-fence highlighting keeps unmapped decorations on `docChanged` (`codeFenceHighlight.ts:294`) —
  a one-frame colour misalignment — then rebuilds all fences; its 96-entry token cache (`:86`) is smaller
  than real fence counts, so off-screen fences re-tokenize after every pause. Map decorations through
  `tr.mapping`, rebuild the touched fence, size the cache ~1k.
- Markdown Find re-runs on every keystroke via `queueMicrotask(refreshFind)` (`MarkdownEditor.tsx:607`),
  walks the DOM with `getComputedStyle` per element (`searchUtils.ts:99`), maps offsets linearly, and
  calls `scrollIntoView` — moving the view while the user types. Debounce, no scroll on refresh,
  binary-search the mapping (shared with HTML).

---

## Tier 1 — Startup

Eager at first paint: ~620–634 KB JS + ~80 KB CSS. The restore design (active tab first, bounded
4-way fan-out, lazy format islands, hidden window with themed background) is already good.

1. **A file you launch with opens last** — [verified] `useDocumentRuntimeEffects.ts:303`
   `for (const path of initialOpenPaths) await open(path);` runs after the whole session restore,
   library refresh and setup recovery. Double-click-to-open shows yesterday's document first.
   Open and activate `initialOpenPaths` first; restore the session in the background. (S–M)
2. **The database opens synchronously before the window is built** — [verified] `lib.rs:176`
   `Db::open()` (WAL pragmas, `quick_check`, migrations) runs before WebView creation, and every
   second-instance handoff pays it. Open on a thread at the top of `run()` behind a lazy handle; move
   `quick_check` off the critical path. (M)
3. **macOS spawns `osascript` at every launch to warm a font list** only the image text tool uses —
   [reported] `lib.rs:274` → `system_fonts.rs:86`. Warm on first image open, or call
   `NSFontManager.availableFontFamilies` in-process via the existing `objc2` deps. (S)
4. **IPC waterfall before the active document exists** — [reported] listen → [`initial_open_paths`,
   `list_recent`] → `loadSession()` (independent, but awaited after, `:204`) → grant → read → chunk
   import. Move `loadSession()` into the `Promise.all` at `:142` (S); longer term one `bootstrap`
   command that Rust precomputes in `setup()` while the WebView boots, with the active document
   pre-granted and pre-read (M).
5. **Format chunk prefetch starts only after `read_document`, and Markdown also prefetches
   CodeMirror** (~424 KB) though it opens in Preview — [reported] `useDocumentLoader.ts:131-139`.
   Start the island import from the extension as soon as the session is known; defer `TxtEditor`
   prefetch to idle. (S)
6. **On macOS the early `boot.js` show never fires** (hidden WKWebView doesn't run rAF —
   `useReadyShow.ts:108-111` says so), so the window appears only after React commits, then makes two
   serial IPCs (`setBackgroundColor`, `show`); settings apply in a passive effect after the reveal
   reads `--reader-surface`. Show from Rust `on_page_load(Started)` or synchronously in `boot.js`;
   apply settings before `createRoot`. (S–M, [reported])
7. **Entry chunk carries ~100–140 KB not needed for first paint** — [verified in part]:
   - Browser-QA fixtures ship in production: `tauriBridge.ts:10` statically imports `browserQa`;
     `.qa-corpus` / `ViewRight QA` strings appear 6× in `tauriBridge-*.js` [verified]. Gate with a
     build-time `QA_BUILD` constant or dynamic import.
   - Phosphor ships all six weight maps (~71 KB in the entry) though code uses `regular`/`fill`
     [reported]. Generate icon components with only the used weights.
   - `SettingsPanel` + 9 sections, `CommandPalette`, `ShortcutHelp`, `LegalGate`, `updateLicense` +
     licence/update SDKs, and the whole `tauri.conf.json` (imported for 1100×750, `AppRoot.tsx:4`) are
     eager. `React.lazy` / dynamic import / constants. [reported]
8. **Wrong font preloaded** — [verified] `index.html:8` preloads Spline Sans Mono (accent); Inter
   (UI) and Sentient (reading) load late and reflow. Preload those two instead. (S)
9. **`/favicon.svg` 404s on every launch** — [verified] referenced in `index.html:7`, absent from
   `public/`. (S)
10. Update check fires at mount during restore (`AppLifecycle.ts:46-67`) — defer ~10 s / until idle.
    Settings mirror IPC write fires every launch; restored tabs each call `record_recent` (N DB writes,
    recents reorder every launch). [reported]

---

## Tier 2 — App shell: re-renders, storage, listeners

1. **A tab switch re-renders every live pane** — [verified] `onChangeView` is `requestViewChange`,
   whose deps include `activePath` (`useViewState.ts:65-89`); `DocumentRouter.tsx:492` compares it by
   identity, so all ≤8 live routers (and their heavy viewers) re-render on every switch, not just the
   two whose `active` changed. Two duplicate previous-active trackers each do a `useLayoutEffect`
   setState (`usePaneLiveness.ts:45-49`, `DocumentRouterTable.tsx:141-145`). Make the callback
   ref-stable (take `path`), compute previous-active once, wrap liveness updates in `startTransition`. (M)
2. **Shell memos defeated by fresh aggregate objects** — [reported] `tabs` and `docs`
   (`useDocumentTabs.ts:197`, `useDocuments.ts:618`) are new objects each render and sit in deps at
   `App.tsx:396,459,661,691`, so Sidebar/Toolbar/BottomBar re-render with App. Consequence:
   `Sidebar.tsx:217-280` tears down and re-adds window pointer listeners on each App render and clears
   the drag visual — an autosave mid-drag cancels the drag. `requestClose` deps (`useDocumentWatcher.ts:261`)
   re-render every sidebar row on a tab switch. Depend on stable members; latest-ref pattern. (S)
3. **Every diagnostic event rewrites localStorage synchronously** — [verified] `diagnostics.ts:84-107`:
   read+parse settings, read+parse the 80-entry ring, stringify+set, two legacy removes — on every
   `logEvent`, and diagnostics default to on (`settings.tsx:92`). Callers include each tab switch and
   view change. Keep the ring in memory, cache the flag, flush on idle/pagehide. (S)
4. **Whole-document work on the typing path in the shell** — [verified `untitledTitle`]:
   `types.ts:123` splits the entire buffer to take two words, called per notify by two `LiveTitle`s,
   every sidebar row, and the palette (a 5 MB clipboard paste allocates ~1M-element arrays repeatedly).
   Use `/\S+(?:\s+\S+)?/.exec(text.slice(0, 512))`. `DocActionBar.tsx:165` recomputes word stats on
   every notify even when hidden. [reported]
5. **File drafts write 2× the document to localStorage per pause and silently fail above ~2.5 MB** —
   [verified write] `documentDrafts.ts:65` `JSON.stringify(draft)` with `{base, text}`; quota errors are
   swallowed, so draft recovery silently does nothing for large files. Store a fingerprint instead of
   `base`, write on idle (or via IndexedDB/Rust), surface the cap. (S–M)
6. **Tauri listeners re-register on every `openDocs` change, with gaps** — [reported]
   `useDocumentRuntimeEffects.ts:331-345` (3 unlisten + 3 listen IPCs per change; a `file-changed`
   during the async re-listen is dropped) and `:350-373` (`onCloseRequested` — the dirty-quit guard is
   absent during the gap). Register once; read state through refs. `drop-debug` `console.info`s in
   production (`:340`). (S)
7. Session saved on every tab switch (2 localStorage writes + SQLite IPC, `:94-115`); settings context
   re-renders all 17 consumers per Ctrl+wheel zoom step and writes localStorage each step
   (`settings.tsx:340-345`); command palette items rebuilt every App render even when closed
   (`useCommandPalette.ts:96`); Find element recreated each render defeats the router memo while Find
   is open (`useSearchController.tsx:91-102`); deprecated `htmlApplyNonce` still forces a full App
   render per HTML save (`useHtmlSession.ts:83-87`); two permanent `will-change: opacity` full-viewport
   layers (`DocumentRouterTable.tsx:215,223`, ~14 MB each at 2560×1440 ×DPR²). [reported]

---

## Tier 3 — Native / Rust / IPC

Replace subprocess spawns with in-process OS APIs, and stop sending bytes through JSON.

1. **`xattr` subprocess on every path grant (macOS)** — [verified] `path_broker.rs:127`
   `Command::new("xattr")…output()`, including once per image in `list_sibling_images`
   (`document_io.rs:135`) and on the main thread for drag-drop. ~3–10 ms per fork/exec: a 500-image
   folder costs seconds. Use `libc::removexattr(path, "com.apple.quarantine", XATTR_NOFOLLOW)`. (S)
2. **Clipboard via `osascript` + `pbpaste` subprocesses (macOS)** — [verified] `clipboard.rs:294,318,353`.
   ~0.4–1 s per paste. Use `NSPasteboard` in-process through the existing `objc2-app-kit`. (S–M)
3. **PDF edit preview returns bytes as a JSON number array** — [verified] `compose_pdf_preview` →
   `invoke<number[]>` (`tauriBridge.ts:459`). A 10 MB candidate ≈ 36 MB JSON + a 10M-element JS array
   per edit/undo/redo. Return `tauri::ipc::Response` (already used at `pdf_adapter.rs:169`) or serve the
   candidate through the existing ranged `viewright-stream` protocol. Upload only the appended
   annotation tail (`annotation[source.len()..]`) instead of base64 of the whole file. Delete the
   caller-less `fetch_prepared_pdf_save_candidate` (sync, clones 10 MB, `save.rs:187`). (S–M)
4. **Every PDF edit recomposes from scratch** — [verified `compress`] each preview re-reads, SHA-256s,
   `Document::load_mem`s, re-applies all commands, and `doc.compress()` re-deflates **every** stream at
   `Compression::best()` (lopdf `object.rs:863`), then rewrites the file. One save = 4 full hashes +
   2 full parses. Cache `(Arc<Document>, sha)` by path+len+mtime; compress only new streams at level 6;
   latest-wins generation counter to drop superseded work. (M–L)
5. **Each pdf.js `getDocument` spawns its own worker** (tabs, every recompose, print, save-verify) —
   one shared `GlobalWorkerOptions.workerPort`. Release canvases on cleanup (`width = height = 0`),
   drop kept pages when the pane goes inactive, lower `MAX_PDF_CANVAS_PIXELS` 16 MP → ~8 MP.
   Thumbnails render with `intent: "print"`, building a second operator list. [reported]
6. **Custom protocols: a thread per request, uncapped reads** — [verified `site_root.rs`] `site_root.rs:322`
   spawns a thread and `fs::read`s the whole file for a full GET (a 2 GB video → 2 GB allocation); `bytes=N-`
   reads the whole remainder; pdf.js 64 KB range chunks → ~160 threads/opens/IPC per 10 MB PDF.
   Clamp 206 responses (~4 MB), use `spawn_blocking`/a pool, cache the `File` per token with `read_at`,
   raise `rangeChunkSize` to 512 KB–1 MB. [reported for the rest]
7. **File watcher rebuilt on the main thread for every tab change** — `watch_file(s)` are sync
   (`document_io.rs:217`); each call recreates the FSEvent stream and canonicalizes every path twice;
   per-event matching canonicalizes siblings (`watcher.rs:48`); debounce is trailing-only (a
   continuously appended file never fires and the event vec grows). One long-lived watcher, diff
   watch/unwatch, HashMap on `(parent, file_name)`, ignore `Modify(Metadata)`, 500 ms max-wait. Skip
   re-arms during session restore. [reported]
8. **Remaining sync commands doing filesystem/OS work on the main thread** — `grant_site_root` (up to
   12 levels × 9 stats), `grant_relative_file`, `initial_open_paths`, `open_linked_document`,
   `regrant_saved_target`, `file_fingerprint`, `take_print_preview_payload`, setup recovery load/save,
   `rightkit_logs_*`, `open_external`, `reveal_in_file_explorer` (child never waited → zombie).
   Default policy: `async` + `spawn_blocking`. [reported]
9. **Other copies** — DOCX save base64-encodes byte by byte in JS (`tauriBridge.ts:293-311`) → raw
   request body; `read_relative_asset` returns up to 8 MB as base64 (`html_assets.rs:289`) → `Response`;
   text read copies twice (`documents.rs:198,290`); OCR makes ~4 copies of each page image
   (`ocr.rs:48`, `lib.rs:143`, `cg_image_from_rgb`) → hand the PNG to Vision/WIC directly; PDF font
   resolve copies the whole font per command (`font.rs:184,208`) → `Arc<[u8]>`; every save first
   `fs::copy`s a full backup (`documents.rs:389`) → atomic rename on POSIX, `ReplaceFileW` on Windows;
   rightkit-logs opens the file and issues unbuffered writes per event. [reported]
10. **HTML Safe preview runs up to 120 frames of re-setup after every srcdoc change**
    (`HtmlViewer.tsx:684`), re-binding anchors and re-running Find each frame; no asset cache — every
    rebuild re-reads images/styles/scripts over base64 IPC (`htmlInline.ts:312`). [reported]
11. **Image text overlay** allocates two full-resolution Fabric canvases with retina scaling
    (`FabricTextOverlay.tsx:44`) — a 6000×4000 image at DPR 2 ≈ 2 × 384 MB — and recreates them when
    toggling tools. `enableRetinaScaling: false`, size to the stage with a `viewportTransform`. [reported]
12. **DOCX relays out the whole document per keystroke** (vendor `useLayoutPipeline.ts:212,233`) and a
    global `document.fonts` `loadingdone` listener (`useLayoutTriggers.ts:58`) makes every mounted DOCX
    pane — hidden ones included — clear caches and relayout when any font loads anywhere. Skip when
    inactive. [reported]
13. QoS: tag warmers, watcher and stream workers `QOS_CLASS_UTILITY` so Apple Silicon schedules them on
    E-cores. [reported]

---

## Tier 4 — Bundle, installer and binary size

Minification, tree-shaking, no sourcemaps, one React/ProseMirror/DOMPurify — all fine. Raising
`build.target` would save almost nothing. The waste is in assets and libraries that ship unused.

| # | Item | Saves | Tag |
|---|---|---|---|
| 1 | Shiki `bundle/web` ships ~65 themes; 2 used → `createHighlighterCore` + explicit themes/langs | ~1.3 MB | verified |
| 2 | KaTeX `.ttf` + `.woff` next to `.woff2` (never fetched by WebKit/WebView2) → strip from CSS | ~876 KB | verified |
| 3 | Shiki grammars never curated (`vue-vine`, `angular-ts`, `blade`, `imba`… `cpp` 767 KB); `bundle/web` lacks rust/go/swift/kotlin | ~0.7–1.5 MB | reported |
| 4 | Shiki Oniguruma WASM as base64 JS (`wasm-*.js` 607 KB) → `createJavaScriptRegexEngine` (also works in macOS Lockdown Mode); **plus merge the two highlighter singletons** (`CodeBlock.tsx:13`, `codeFenceHighlight.ts:73`) | ~560 KB + one engine/grammar set | verified |
| 5 | pdf.js `*_nowasm_fallback.js` — needed only if WASM is disabled (macOS Lockdown Mode); drop on Windows only | ~597 KB (Win) | reported |
| 6 | docxtemplater/pizzip/xmldom/pako (`processTemplate-*.js`) reachable only from unused `DocumentAgent.applyVariables` | ~263 KB | verified (no app caller) |
| 7 | Two KaTeX copies (app 0.18.7, mermaid's 0.16.47) → `pnpm.overrides` | ~259 KB | verified |
| 8 | `format-module-graph.json` emitted into `dist/` but only read by a build script | ~233 KB | verified |
| 9 | Vendored DOCX core bundled twice inside `DocxPane` (`coreAgent.ts`/`coreUtils.ts` import `core/src`, others import `core/dist`) | ~80–200 KB, parsed per DOCX open | reported |
| 10 | Installer ships both `.icns` and `.ico` filetype icons on both platforms → per-platform `tauri.*.conf.json` | ~0.9 MB (Win) / 0.2 MB (Mac) | reported |
| 11 | pdfBench harness compiled into production `PdfViewer` chunk (~14 KB); dynamic `import.meta.env[key]` inlines the whole env object; 7 `pdf_bench_*` Rust commands always registered | ~14 KB + safety | verified (JS) |
| 12 | Rust: three HTTP clients (reqwest 0.12 via `tauri-plugin-http` for one TS fetch, reqwest 0.13 via updater, `ureq` for one POST at `license.rs:790`); lopdf default features pull chrono/jiff/time/rayon (unused, rayon keeps a thread pool); `windows` 0.61 + 0.62; no `strip` | est. 2–5 MB binary | reported |

Also: `bundle.macOS.minimumSystemVersion` is unset (Tauri default 10.13) while the JS target already
requires Safari 16.4 — set it to the real floor.

---

## Dead code & "AI slop"

- **Test-only modules** (knip blind spot — tests are entries): `MarkdownView.tsx`,
  `MarkdownMiniSourceEditor.tsx`, `blockDraft.ts`, `protectedBlockKind.ts`, `citations/parser.ts`,
  `references/linkPicker.ts`, `references/sessionIndex.ts`, `security/sanitizeMarkdownHtml.ts` (its tests
  give false assurance — production sanitizes with DOMPurify), `analysis/inspectMarkdown.ts`,
  `tables/markdownTableFallback.ts`, `core/MarkdownSourceAdapter.ts`, `perf/performanceBudget.ts`
  (~57 KB source). Delete, and run `knip --production` in CI.
- `descendantElements` facade re-export (`htmlOperationPlanner.ts:798`) — delete the re-export only;
  17 unused exported types; `MarkdownSurfaceId.Diagnostics`; `@radix-ui/react-select` dependency;
  stale `knip.json` ignores (`qwik/**`, `.audit/**`).
- Deprecated `htmlApplyNonce` still wired end to end; `void applyNonce` lint silencer.
- `isTauri`/`inTauri` defined 6 times (`tauriBridge.ts:13` already exports it).
- Back-compat aliases with one caller (`onChangeView` = `requestViewChange`, `useViewState.ts:88`);
  optional-for-compat params with a single caller (`blockDrafts?`, `dropViewState?`); re-checked guards
  (`useViewState.ts:93,104`).
- Enumerations restating a simple condition: `formatUsesActive` (`DocumentRouter.tsx:430`) = `format !== "web"`.
- Distraction-free toggle + toast copy-pasted 3× (`App.tsx:627,1007,1020`), toast fired inside a
  setState updater.
- Stale comments that now mislead: `vite.config.ts` "app entry is ~100kB", `App.tsx:651` "stable props",
  `Sidebar.tsx:82`, `SidebarRow.tsx:5`, `system_fonts.rs:65` "from Settings", `ORDINARY_LIVE_PANE_LIMIT`
  docs (`tabMountPolicy.ts:9`).
- Worth consolidating (jscpd): `useCloseAll.ts:136/151` (byte-identical branches), the Sidebar
  `DocumentMenu` rendered twice (`SidebarCollapsedRail:252` / `SidebarExpandedPanel:292`), shared
  split-pane props (`DocumentRouter.tsx:366/395`). `HtmlDocument`/`HtmlSafeBlockEditor`/`htmlPmParse`
  self-duplication is maintainability only, not a hot path.
- `pdfBenchTransport.ts` is **production** code (the macOS range loader) — rename it.

---

## Correctness bugs found in passing

| Bug | Where | Tag |
|---|---|---|
| Cross-document Find: scope sticks at "all" after close, provider replaced after first match, only searches live panes silently | `useSearchController.tsx:41-79`, `useCrossDocSearch.ts:78` | reported |
| Command palette selection never resets as the query narrows — Enter can run the wrong item | `CommandPalette.tsx:57-59` | reported |
| Autosave or dirty flip mid-drag cancels sidebar tab drag | `Sidebar.tsx:217-280` | reported |
| Large-file drafts (>~2.5 MB) silently not saved | `documentDrafts.ts:65-68` | verified write path |
| `file-changed` events and the dirty-quit guard can be lost during listener re-registration | `useDocumentRuntimeEffects.ts:331-373` | reported |
| Code-fence colours misaligned for a frame after each edit | `codeFenceHighlight.ts:294` | reported |
| Markdown Find scrolls the view while typing | `useMarkdownSearchProvider.ts:81` | reported |
| PDF font id may not round-trip (`list_entries` English name vs `resolve` first name) | `font.rs` | reported |
| `reveal_in_file_explorer` leaves a zombie `open -R` child | Rust commands | reported |
| Any CJK DOCX is forced to the read-only text fallback | `docxFallback.ts:14-16` | reported |
| rightkit-logs appends can interleave (per-call store, lock excludes nothing) | rightkit-logs | reported |
| Linux target does not compile (`secret-service` runtime feature missing) | `src-tauri/Cargo.toml:107` | verified |

---

## Recommended order

1. **Quick wins, one PR, all S-effort** — font preload + favicon; QA fixtures out of prod; pdfBench
   out of prod; KaTeX woff/ttf strip; KaTeX dedupe; Shiki single highlighter + two themes + curated
   grammars (+ JS engine behind a fence-corpus check); `format-module-graph.json` out of `dist`;
   `xattr` → `removexattr`; `untitledTitle`; diagnostics ring in memory; `onChangeView` ref-stable;
   hidden hybrid skips `syncFromCore`; `initialOpenPaths` first; `loadSession` into the `Promise.all`;
   `compose_pdf_preview` → `Response`; `strip = "symbols"` + lopdf `default-features = false`.
   Expect roughly 4–5 MB off `dist`, ~15% off the eager bundle, and the worst tab-switch and
   launch-with-file latencies gone.
2. **Markdown newline path** (Tier 0.1) with an Enter case added to the M5 budgets — the largest
   user-felt latency in the app.
3. **Undo/redo + coalescing + `replaceFromExternal`** (0.3–0.5).
4. **Native replacements** — `NSPasteboard`, `NSFontManager`, one watcher, protocol pooling/caps,
   async sync-commands, DB open off the critical path.
5. **PDF edit pipeline** — document cache, targeted compression, shared worker, canvas release.
6. **Dead code + slop sweep**, then `knip --production` in CI.

Each step: focused tests first, `pnpm verify`, then installed-app acceptance on Mac and Windows for
anything touching native, startup, PDF, DOCX or file handling (`docs/agent-rules.md`).

---

## Status — batch 1 landed (2026-09-29)

Merged to `main` via `claude/wonderful-shannon-mh2vpu`. Source verification on Linux: `pnpm verify:js`
green (262 files / 2,284 tests, guards, fonts, 24/24 DOCX fidelity, build, format graph, mac-assoc);
Rust fmt/check/regression guards/274 tests green; clippy shows only the 6 pre-existing Linux-only
dead-code errors; `pnpm audit --prod` clean.

| Item | Result (Node, 250k chars unless noted) |
|---|---|
| 0.1 Newline edits (windowed reconcile + indexed global match) | Enter 2.0–3.7 s → ~18 ms; 50k ~300 ms → ~10 ms |
| 0.2 Hidden hybrid skips projection while Source drawer is open | 0 projections while hidden, 1 on reveal |
| 0.3 Undo/redo reuses cached maps + composed change maps | 27–41 ms → ~8 ms |
| 0.5 `replaceFromExternal` no-op early return | 60–107 ms → ~0.2 ms |
| Tier 1.1/1.4 Launch file opens first; `loadSession` in parallel | tabs placed in final order, no jump |
| Tier 1.8/1.9 Font preload (Inter + Sentient), favicon 404 removed | — |
| Tier 2.1 Stable `requestViewChange` | uninvolved panes no longer re-render on tab switch |
| Tier 2.3 Diagnostics ring in memory, idle/pagehide flush | no localStorage I/O per event |
| Tier 2.4 Bounded `untitledTitle` | — |
| Tier 3.1 `xattr` subprocess → `libc::removexattr` | — |
| Tier 3.3 Dead `fetch_prepared_pdf_save_candidate` removed | — |
| Tier 4.1–4.4, 4.7, 4.8, 4.11 Shiki curated (2 themes, curated langs, one instance, binary WASM + JS-engine fallback), KaTeX woff2-only + deduped, module graph out of dist, QA fixtures + pdfBench out of prod | dist 19.1 MB → 16.0 MB |
| Tier 4.12 (part) `strip = "symbols"`, lopdf without chrono/jiff/time (rayon kept: 2× faster `load_mem`) | — |

Deliberately **not** shipped:
- `compose_pdf_preview` raw `Response` — `crates/pdf/src/save.rs:12-16` records that the raw response
  path fails in WKWebView. Planned instead: serve the candidate through `viewright-stream`.
- Editor code-fence syntax colouring — it never worked before; enabling it waits for item 0.6's
  decoration-mapping/cache fixes (`FENCE_SYNTAX_TOKENS_ENABLED` in `codeFenceHighlight.ts`).

### Mac follow-up — startup corrections (0.1.124)

- Launch files open without awaiting saved-session metadata or token grants.
- First successful launch becomes active even when an earlier launch path fails; errors remain visible.
- Launch tabs stay after already-restored untitled buffers & before saved file tabs. Background restore
  cannot shift their sidebar positions; a launched file already in the saved session keeps its launch
  position instead of moving back into its old slot.
- Regression checks cover delayed session loading, failed-first multi-file launch, absolute sidebar
  positions during out-of-order restore, & real `useDocuments`/loader composition.

### Native validation required before release (not possible from Linux)

**macOS (installed, notarized build):**
1. `cargo check`/`clippy` for `aarch64-apple-darwin` (new `libc::removexattr` path in `path_broker.rs`).
2. Download a file (so it carries `com.apple.quarantine`), open it via drag-drop and via Finder "Open
   With"; `xattr -l <file>` before/after shows the attribute removed; no Gatekeeper prompt.
3. Markdown Preview code blocks are syntax-coloured (Shiki loads `assets/onig-*.wasm` over the app
   protocol); try js, ts, python, rust, go, swift, and an unknown language (plain text).
4. Math renders (KaTeX woff2 only); a Mermaid diagram with math labels renders.
5. Double-click a `.md` in Finder while ViewRight is closed with a saved multi-tab session: the clicked
   file is active first, tabs never jump, other tabs restore in the background.
6. Large Markdown (≥50k chars): Enter, paste, undo/redo feel instant; typing in the Source drawer, then
   closing it, shows the updated rendered view with the caret in place.
7. PDF edit mode: edit text, undo, redo, save (preview path unchanged, but lopdf features changed).
8. Settings → Diagnostics on/off still honoured; logs still recorded after a quit/relaunch.

**Windows (installed, signed build):** items 3–8, plus confirm no regression in clipboard paste and
file associations.
