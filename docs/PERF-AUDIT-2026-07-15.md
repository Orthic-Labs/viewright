> Historical (2026-07-15). Current state: docs/ROADMAP.md.

# ViewRight Performance Audit — Consolidated Final (2026-07-15)

> **STATUS — fixed 2026-07-15 (6-agent parallel pass):** Tiers 1–4 and the safe Tier-5 items implemented across 38 files (+1141/−474). Verified: `tsc --noEmit` clean, 641 Vitest tests pass, `pnpm build` ok, Rust `cargo check`/`clippy`(0 warnings)/`fmt`/`test`(83) pass.
> **Done conservatively (noted inline):** T4-5 PDF slot cost cut via `content-visibility`/`contain-intrinsic-size` rather than true DOM windowing (scroll-to-page/search-jump not re-verifiable headlessly); T1-3 frontend base64 left as-is (the win was the Rust `spawn_blocking` side; existing chunked loop already avoids `apply()` stack pressure).
> **Deferred (feature-sized, NOT in this pass):** T4-3 markdown-preview block virtualization + parse-worker — only the `RenderNode` memo half (T5-3) shipped; full windowing of variable-height blocks with find-highlight + outline scroll-sync needs dedicated work, not a parallel-batch edit. T5-14 CodeBlock already adequately cached (no change).
> **Round 2 (same day):** a SOL second-opinion audit was triaged against this tree — 4 items fixed immediately (PDF-search quadratic chunk rescan, restore fan-out bounded to 4, MDX iframe height-post churn, `watch_files([])` watcher leak); the valid remainder (PDF range streaming, HTML asset byte budget, settings-context split, image memory ceiling, keep-alive eviction) is parked in [ROADMAP.md](ROADMAP.md) §2.


Scope: performance only — lazy loading, render lifecycle, main-thread blocking, IPC, hangs, long-session degradation. No security, no fixes applied. Repo tip at audit time: `47eedc6e`.

Method: two independent audits merged — a 5-agent Claude audit (startup, React render hygiene, viewer main-thread work, IPC/Rust blocking, leaks/lifecycle) and a MiniMax audit. Every Tier 1–2 finding and every MiniMax-unique claim was re-verified against the actual code before inclusion. Findings MiniMax reported that did **not** survive verification are listed at the bottom so nobody re-chases them.

Source key: **C** = Claude audit, **M** = MiniMax audit, **C+M** = found by both.

---

## Verdict

The lazy-loading architecture is genuinely good: format viewers are properly code-split (`React.lazy` + manual chunks), background tabs are keep-alive placeholders until first activation, PDF pages/thumbnails are virtualized with a worker, find-as-you-type is debounced everywhere, and listener/observer/dispose hygiene is unusually disciplined. The hang risk concentrates in three structural issues (sync Rust commands on the UI thread, full-document work per keystroke, serialized IPC fan-outs) plus one side-door that defeats the lazy-load design.

**If you fix only three things:** async/`spawn_blocking` the heavy Rust commands (T1-1), debounce the per-keystroke draft write (T2-1), lazy-import `exportMarkdown` (T3-1).

**Cross-cutting fix themes** (each clears several findings at once):

1. **`spawn_blocking` on every Rust path that touches >1 MB** — `read_document`, `write_document(_base64)`, `read_relative_asset`, `write_binary_with_backup`, `binary_stream` non-range reads, clipboard DIB, `list_sibling_images`. No `.await` exists in the crate, so `async fn` + `spawn_blocking` is the right primitive everywhere.
2. **Bulk/parallel IPC** — collapse the `await`-in-`for` loops: HTML asset inlining, session restore, MDX import resolution, per-open metadata calls, cross-doc search.
3. **Debounce the per-event persistence paths** — draft writes, settings mirror, wheel-zoom settings updates (the 400 ms debounce in `useViewState` is the house pattern; apply it).
4. **A single worker harness** would take markdown parse, Shiki, and DOCX find scans off the UI thread.

---

## Tier 1 — structural, worst hang potential

### T1-1. All Tauri commands are sync and run on the UI thread — **C** (high)
Every command registered in `src-tauri/src/lib.rs:211` except the two file dialogs is a plain `fn`. Verified against pinned tauri 2.11.2 / tauri-macros 2.6.2 source: a sync command body runs inline inside `Webview::on_message` on the platform IPC thread — the main/UI thread on WebView2 (Windows) and WKWebView (macOS). A slow command freezes rendering, input, and all pending IPC. Root amplifier for most findings below. Fix is targeted: `async fn` + `spawn_blocking` on the heavy commands only.

### T1-2. HTML open: up to 250 sequential blocking IPC round-trips — **C+M** (high)
`src/documents/html/htmlInline.ts:93-169` awaits `readRelativeAsset` one at a time inside four `for` loops (images, media, stylesheets, CSS `url()`s; `MAX_INLINE = 250`). Each call is a sync Rust command doing `std::fs::read` + base64-encode of up to 8 MB on the UI thread (`src-tauri/src/commands/html_assets.rs:169`). Same serial pattern in `htmlInteractive.ts` (script srcs). Fix: batch into one `read_relative_assets_batch` command, or at minimum `Promise.all` within each loop.

### T1-3. DOCX save round-trips the whole file as base64, synchronously, on both sides — **C+M** (high)
`src/state/tauriBridge.ts:251` builds base64 via a byte-by-byte `String.fromCharCode` loop on the JS main thread (no yielding; 150 MB raw cap → ~200 MB string). `write_document_base64` (`src-tauri/src/commands/document_io.rs:54`) then decodes and does copy-backup + `write_all` + `sync_all` + rename inline on the UI thread (`documents.rs:234-276` — the backup is a full `fs::copy` of the original). A binary read path (`binary_stream`) already exists; the write path should get an equivalent (streamed/chunked write or at least `spawn_blocking` + worker-side encode).

### T1-4. `viewright-stream` protocol: non-range requests read the whole file into memory on the UI thread — **M** (medium-high) *(missed by C)*
`src-tauri/src/binary_stream.rs:171`: the custom protocol handler is registered with the **synchronous** `register_uri_scheme_protocol` (`lib.rs:82`); a non-range GET does `std::fs::read` of the entire file (up to the 150 MB cap) into a `Vec` inline. pdf.js issues range requests, but image/media loads fetch whole files. Fix: move to the async protocol registration + `spawn_blocking`, or force range streaming above ~1 MB.

---

## Tier 2 — per-keystroke / per-gesture jank

### T2-1. Every keystroke writes the full document to localStorage synchronously — **C** (high)
`onTxtChange` (`src/app/useDocuments.ts:326`) calls `writeDraft`/`writeFileDraft` on every CodeMirror change; `writeFileDraft` (`src/app/documentDrafts.ts:32`) `JSON.stringify`s `{base, text}` — two copies of the document — per character typed, then a synchronous `localStorage.setItem`. The React side of this path is correctly engineered (uncontrolled editor, `editsRef`, no App re-render); the draft write undoes it with O(document) blocking I/O per keystroke. Most likely cause of "typing feels laggy in big files". Fix: 300–500 ms trailing debounce.

### T2-2. Ctrl+Scroll zoom does app-wide work on every wheel tick — **C** (high)
`onDocumentWheel` (`src/app/App.tsx:287`) calls settings `update()` unthrottled. Each tick: full settings-context re-render → `applySettings` re-derives and re-writes ~50 CSS custom properties with no diffing (`src/settings/settings.tsx:128-197`) → `localStorage.setItem` of the entire settings JSON → IPC mirror write → SQLite UPSERT (`settings.tsx:246-259`). Same unthrottled pattern on the line-height slider (`src/settings/sections/TypographySection.tsx:67`). Contrast: `useViewState` persists with a proper 400 ms debounce. Fix: rAF-throttle the zoom update; debounce the mirror write; diff CSS vars in `applySettings`.

### T2-3. HTML sub-page editing re-renders the whole app per keystroke — **C** (high)
`setHtmlPageEdited` (`src/app/useHtmlSession.ts:114`) produces a new object per keystroke → `setHtmlPages` at App level (`src/app/useDocumentTabs.ts:118`) → full App re-render, `htmlPropsByPath` recompute over **all** open HTML tabs (`src/app/App.tsx:317`), and an unmemoized `DocumentRouterTable` re-map over every tab (`src/app/DocumentRouterTable.tsx:25` — no `React.memo` boundary, 7 fresh closures per tab per render). This is exactly the pattern the txt/md path avoids. Fix: keep sub-page buffers in the ref (already mirrored), debounce the state publish; memo `DocumentRouterTable`.

### T2-4. "Show invisible characters" is O(document) per keystroke — **C** (high, gated on the setting)
`invisibleCharactersExtension` (`src/documents/txt/sourceExtensions.ts:78-105`) calls `doc.toString()` and loops every character on every `docChanged` — no debounce, no viewport limiting. Fix: decorate only the visible ranges (CodeMirror provides them).

---

## Tier 3 — startup

### T3-1. `exportMarkdown` eager import defeats the lazy-island design — **C** (high)
`src/app/App.tsx:44` statically imports `exportMarkdown.ts`, which statically imports the entire unified/remark/rehype toolchain **and constructs the processor at module scope** (`src/documents/markdown/exportMarkdown.ts:1-21`). That drags the markdown parser stack into the entry chunk and runs setup on every cold launch — the exact payload `DocumentRouter` lazy-splits. Fix: `await import()` at the export/copy call sites.

### T3-2. Session restore is fully serialized — time-to-usable scales linearly with tab count — **C+M** (high)
Restore loop (`src/app/useDocumentRuntimeEffects.ts:131`) awaits each tab sequentially; each `open()` then awaits `recordRecent` → `syncPinned` → `refreshLibrary` sequentially (`src/app/useDocumentLoader.ts:156-159`). `refreshLibrary` re-queries the entire recents list from SQLite once per restored tab. Each added tab also retriggers `watchKey` → full watcher re-registration, O(N×D) syscalls (`src/app/App.tsx:358`, `src-tauri/src/watcher.rs:64`). ~6+ blocking IPC round-trips per tab before the active tab appears. Fix: `Promise.all` the per-tab side-effects; run `refreshLibrary` + watcher registration once after the loop; optionally a bulk `grant_session_paths` command.

### T3-3. Startup IPC chain has avoidable serialization — **C** (medium)
`getInitialOpenPath()` and `refreshLibrary()` awaited back-to-back though independent (`src/app/useDocumentRuntimeEffects.ts:77`). Every restored background tab also fire-and-forget prefetches its viewer chunk (`useDocumentLoader.ts:121-152`) — deliberate, but competes with the main bundle during first paint on large sessions.

### T3-4. Cold-launch EmptyState headline uses an un-preloaded font — **C** (low)
`index.html:8` preloads only Spline Sans Mono; the EmptyState headline renders in Sentient (`font-serif`, `src/app/chrome.tsx:273`) which only starts fetching after first paint → visible fallback→Sentient reflow. Fix: preload Sentient too.

---

## Tier 4 — medium: heavy work on plausible inputs

### T4-1. First PDF search walks every page sequentially with no incremental results — **C+M** (medium)
`src/documents/pdf/usePdfSearch.ts:62-72` awaits `getPage(n)` + `getTextContent()` one page at a time; a 1000-page PDF looks frozen on first Ctrl+F. Mitigated for repeat searches by the per-page text cache. Fix: chunked `Promise.all` (~8 pages) + publish incremental match counts; optionally warm extraction in the background after load.

### T4-2. DOCX find rescans the whole document per query, twice on replace-all — **C+M** (medium)
`scanDocxMatches` (`src/documents/docx/docxFind.ts:22-47`) walks `doc.descendants` building a per-character position map on every query; `replaceAll` runs it twice. No cache (PDF search has one). Fix: memoize flattened text per doc revision, invalidate on `docChanged`.

### T4-3. Markdown preview: sync full parse + no block virtualization — **C+M** (medium)
`parseMarkdown.ts:32` runs the full unified pipeline via `runSync` on the main thread (mitigated by 8-entry LRU + 150 ms debounce); `MarkdownView.tsx:266` then mounts one React subtree per block for the whole document with no windowing. `MarkdownEditor.tsx:162` does a full ProseMirror doc rebuild on mount and on genuine external text changes. Multi-MB markdown files stutter on open/edit. Fix: worker for the parse; viewport-window the preview blocks.

### T4-4. PDF re-rasters visible pages unthrottled during window resize — **M** (medium) *(missed by C)*
`src/documents/pdf/PdfViewer.tsx:142`: `new ResizeObserver(() => applyFit(fitMode))` — no debounce. Every resize tick recomputes fit → `setScale` → visible pages re-render (canvas re-raster) continuously during an interactive window drag. Fix: rAF-throttle + skip if scale delta is sub-percent.

### T4-5. PDF mounts a placeholder div per page up-front — **C** (medium)
`src/documents/pdf/PdfViewerBody.tsx:58-80`: one slot div per page as soon as `numPages` is known — thousands of DOM nodes for huge PDFs, even though canvases are IntersectionObserver-virtualized. Fix: window the slot list like the thumbnail rail.

### T4-6. Find passes force style recalc per element; HTML find rebuilds all highlight spans per query — **C** (medium)
`getVisibleTextNodes` (`src/documents/searchUtils.ts:69-103`) calls `getComputedStyle` on every element per find pass (used by HTML find, markdown find, hybrid-editor mapping). Safe-mode HTML find (`src/documents/html/HtmlViewer.tsx:166`) does a full span unwrap + rewrap DOM mutation pass per query. Fix: skip the computed-style check for element types that can't hide, or cache per pass; incremental highlight diffing.

### T4-7. Cross-doc search fans out serially across all open tabs — **C+M** (medium-low)
`src/app/useCrossDocSearch.ts:35-51` awaits each tab's full-document scan sequentially; `navigateTo` replays `provider.next()` when no `seek()`. Bounded to the explicit "search all tabs" action. Fix: `Promise.all` + stream counts.

### T4-8. Watcher emits one event per changed file — **C** (medium)
`src-tauri/src/watcher.rs:136-147`: a burst (git branch switch touching N open files) fires N events → up to 2N blocking IPC round-trips (fingerprint + re-read per file). Also re-canonicalizes every path per debounce pass (`watcher.rs:129`, **M**, minor). Fix: emit one batched changed-set event.

### T4-9. MDX compile resolves imports serially — **M** (medium-low) *(missed by C)*
`collectResolvedImports` (`src/documents/mdx/mdxCompiler.ts:126-144`) awaits `resolveImport` per import statement in a `for` loop (2 IPCs each). Fix: collect specs, then `Promise.all`.

### T4-10. Quadratic trailing-whitespace diagnostic — **C** (medium, capped by 350 ms linter delay)
`sourceDiagnostics` (`src/documents/txt/sourceFormatting.ts:137`) recomputes `lines.slice(0, index).join("\n")` per flagged line — O(n²) on whitespace-heavy files. Fix: running offset accumulator.

### T4-11. macOS: sync subprocess spawns on the UI thread — **C** (medium-low)
Clipboard read spawns `osascript` and waits, inline in a sync command, per paste (`src-tauri/src/commands/clipboard.rs:26`, `apple_script.rs:2-17`). `list_system_fonts` runs the AppleScript enumeration inline if called before the background warm finishes (`system_fonts.rs:59`).

### T4-12. Windows: clipboard DIB copied while clipboard is held, on the UI thread — **M** (medium-low) *(missed by C)*
`clipboard_dib_bytes` (`src-tauri/src/commands/clipboard.rs:~124`) opens the clipboard, `GlobalLock`s the DIB, and copies the full blob into a `Vec` inline in the sync command — a 100 MB screenshot paste stalls the UI and holds the system clipboard meanwhile. Fix: `spawn_blocking`.

### T4-13. Image island loads fabric + react-image-crop for every image, tool used or not — **M** (medium-low) *(missed by C)*
`ImageViewerStage.tsx:2` statically imports `FabricTextOverlay` (→ `fabric`, ~300 KB) and `ImageViewer` pulls `ImageCropTool` (→ `react-image-crop` + CSS). The island itself is lazy, so this costs image-open time, not cold start. Fix: dynamic-import behind `tool === "text"` / `tool === "crop"`.

---

## Tier 5 — low: polish and long-session hygiene

- **T5-1. Possible staleness bug (correctness-adjacent):** `documentRouterPropsEqual` never compares the `html` prop (`src/documents/DocumentRouter.tsx:294`) — `pageBuffers`/`applyNonce` changes alone can be swallowed by the memo. **C** (medium confidence).
- **T5-2. Unpruned per-path records:** `views`/`viewsRef`/`viewMetaRef` (`src/app/useViewState.ts`) and `renderedPaths` (`src/app/App.tsx:228`) never delete closed paths; `ToastViewport` timer map entries never deleted after firing (`src/app/ToastViewport.tsx:40`). `teardownDoc` already prunes six other maps — extend it. **C**.
- **T5-3. `RenderNode` unmemoized:** full recursive `createElement` pass per `MarkdownView` render on large docs (`src/documents/markdown/renderNodes.tsx:44`). Subsumed mostly by T4-3 virtualization. **M** *(missed by C)*.
- **T5-4. Protected-block re-parse:** each markdown `raw_block` node view parses its own source via `parseToTree` (`src/documents/markdown/MarkdownProtectedBlock.tsx:38-50`); many blocks can thrash the shared 8-entry LRU. Small sources, low cost. **M** *(missed by C)*.
- **T5-5. `saveAllHtmlPages` writes pages serially** (`src/app/useHtmlSession.ts:198`) — intentional (stop on first conflict, documented in code), but could parallelize with abort. **M**.
- **T5-6. Windows font enumeration uncached:** registry walk per `list_system_fonts` call (`src-tauri/src/commands/system_fonts.rs:8-30`); macOS has a warm cache, Windows doesn't. Called rarely (Settings). **M** *(missed by C)*.
- **T5-7. Callback identity churn:** `openDocs` (array identity flips on every doc change) sits in `useCallback` deps in `useViewState.ts:53` and friends — re-created handlers, re-attached listeners. Mostly absorbed downstream; a ref-read pattern would quiet it. **M** (low).
- **T5-8. `menuSlot` memo may bust per render** if upstream `onSave`/`onPrint` identities are unstable (`src/app/App.tsx:548`). Cost is one small subtree. **M** (plausible, unconfirmed).
- **T5-9. `useCommandPalette` rebuilds the command list while closed** (`src/app/useCommandPalette.ts:46`). **C**.
- **T5-10. Sidebar sorts/filters inline per render** (`src/app/Sidebar.tsx:136`) — the component is memoized, list is small; trivial. **M** (severity was overstated).
- **T5-11. Splitter drag listeners self-clean only on pointerup** (`src/documents/useSplitResize.ts`) — unmount mid-drag leaves them until the next pointerup (which does fire and clean); worst case one stale state-setter call. **M** (edge).
- **T5-12. `FabricTextOverlay` disposes + recreates the canvas on `imageSize` change** (`src/documents/image/FabricTextOverlay.tsx:34`) — imageSize changes rarely (load/crop); dispose hygiene itself is correct. **M** (trivial).
- **T5-13. Image export draws full-resolution canvas + CSS filter synchronously** before async encode (`src/documents/image/nativeImageEdit.ts:175`, 50 MP ceiling) — one-off user action. **C**.
- **T5-14. Shiki highlights land in an unstaggered burst** on first open of code-heavy docs (`src/documents/markdown/CodeBlock.tsx:56`) — well mitigated by cache. **C+M**.

---

## MiniMax claims that did NOT survive verification (do not re-chase)

1. **"All 8 fonts (526 KB) download up front"** — wrong. `@font-face` declarations don't fetch; browsers download a face only when used text matches the family. Only the default UI font (preloaded) and the doc font actually fetch. The valid sliver — Sentient not preloaded — is T3-4.
2. **"MarkdownView bypasses the treeCache"** — wrong. `MarkdownView.tsx:55` calls `parseToTree`, which *is* the cached entry point (8-entry LRU in `parseMarkdown.ts`).
3. **"PathBroker `allowed`/`stream_tokens` grow unbounded"** — overstated. Known-token cap 256, write ring cap 8, per-path stream-token eviction on re-grant, and `teardownDoc` revokes path grants on tab close. Growth is bounded by open tabs, not total files ever opened.
4. **"`list_recent` holds DB mutex + broker mutex per row"** — the locks are not nested; the DB lock is released before per-row token minting. Per-row broker lock acquisition is real but micro.
5. **"`webview_idle` accumulates threads under resize storms"** — visible-window resizes hit the early `resume()` return and spawn nothing. One 45 s generation-guarded sleeper thread per minimize/hide event; bounded by user actions.
6. **"`documentPrinting` 90 s fallback lacks cleanup"** — `clearTimeout` exists on both completion paths (`documentPrinting.ts:22,28`).
7. **MiniMax's headline counts (~140 findings, "6 hang-grade")** — inflated by nits and the invalid items above; the deduped real surface is what this document lists.

---

## Verified good (no action needed)

- Format-island code splitting + manual chunks (`vite.config.ts`), keep-alive lazy first-render of background tabs, window-show on first real paint (double-rAF).
- PDF: worker offload, IntersectionObserver page virtualization with unload, windowed thumbnails, `task.destroy()` on teardown.
- Shared FindBar 180 ms debounce across all formats; CodeMirror's own viewport rendering.
- Mermaid/KaTeX/Shiki lazy singletons with caches; Mermaid renders serialized through one queue.
- Cleanup hygiene: matched `listen()`/`unlisten`, `URL.createObjectURL`/revoke fully paired, fabric `dispose()`, CodeMirror/ProseMirror destroy, autosave map cleared on unmount, watcher debounce thread exits when the sender drops.
- Rust: bounded caches in `path_broker` (256/8 caps with eviction comments), single watcher replaced not stacked, no `.await` in the crate (so `spawn_blocking` adoption is mechanical).
- `useViewState` view-state persistence properly debounced at 400 ms (the house pattern the other persistence paths should copy).
