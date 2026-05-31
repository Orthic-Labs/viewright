# ViewRight Deep Technical Audit

Verification of actual code paths across all subsystems. Every finding is backed by traced execution paths with file:line references.

---

## A. RENDERING FINDINGS

### A.1 File Detection Audit

**Rust `format_of()`** — `src-tauri/src/documents.rs:64-80`
**TypeScript `formatFromPath()`** — `src/documents/types.ts:61-83`

Both are perfectly parallel. Default fallback for unknown extensions: `"txt"`.

| Extension | Detection | Notes |
|-----------|-----------|-------|
| `.json`, `.xml`, `.yml`, `.csv`, `.log` | `"txt"` (default) | Opens as plain text — correct |
| `.doc`, `.xls`, `.rtf`, `.ppt` | Blocked by `isUnsupportedBinary` before open | `types.ts:126-146` |
| `.exe`, `.dll`, `.zip`, `.mp4` | Blocked by `isUnsupportedBinary` | Correct |
| `.3gp`, `.ogg`, `.flv` | `"txt"` (default) | **Not in blocklist** — binary files ≤20MB will be decoded as garbled text |
| No extension | `"txt"` (default) | Opens as text — correct |

**Three separate MIME functions exist** — `image_mime()` (`documents.rs:82-99`), `stream_mime()` (`binary_stream.rs:12-27`), `asset_mime()` (`commands/html_assets.rs:14-30`). All three are internally consistent for their respective roles. No missing extensions within each function's domain.

**Binary unknown file safety net:** 20 MB text limit (`documents.rs:6`, enforced at `documents.rs:218-219`) prevents reading huge binaries. Below 20 MB, `decode_text()` tries UTF-8 fast path → chardetng fallback → `lossy=true` flag if decoding had errors. The UI receives the `lossy` flag but has **no explicit "binary garbage" warning** — content renders as garbled text with replacement characters.

### A.2 Rendering Pipeline Trace Per Format

All viewers are `React.lazy()` and keyed by `doc.path` (`DocumentRouter.tsx:92-96`). Every path traced:

```
TXT:   readDocument → decode_text → content string → IPC → DocumentRouter "txt" → ViewRightTextEditor
MD:    readDocument → decode_text → content string → IPC → DocumentRouter "md" → TextEditor/MarkdownView
HTML:  readDocument → decode_text → content string → IPC → DocumentRouter "html" → HtmlDocument
PDF:   readDocument → metadata-only + stream_token → IPC → assetUrl → DocumentRouter "pdf" → PdfViewer
DOCX:  readDocument → metadata-only + stream_token → IPC → assetUrl → DocumentRouter "docx" → DocxPane
IMAGE: readDocument → full read + base64 data:URL + stream_token → IPC → DocumentRouter "image" → ImageViewer
```

**Double format detection:** Format detected in Rust (`format_of`) for read-path branching AND in TypeScript (`formatFromPath`) for client-side routing. Both must stay in sync.

**Failure points verified:**
- `isUnsupportedBinary` → `setError()` toast (`useDocuments.ts:128-132`)
- `authorize_existing_for_read` failure → IPC error → catch (`useDocuments.ts:160`)
- Size exceeded → Rust error string → IPC → catch
- Missing stream token → `bridge.ts:52` throws `"binary stream token missing"`
- Token revoked mid-render → `serve_token_request` returns 403 → viewer error

### A.3 Live Preview Audit

**Update pipeline** (`src/documents/html/HtmlDocument.tsx`):

| Mechanism | Trigger | Debounce | What happens |
|-----------|---------|----------|--------------|
| `appliedKey` snapshot | Navigation, sub-page load, Save/Apply/Discard | None (synchronous) | `setApplied(buffer)` → rebuilds `srcDoc` |
| Interactive `srcDoc` rebuild | `applied`, `nonce`, `themeKey`, `pendingFragment` change | None (synchronous) | Full `buildInteractivePreviewHtml` with IPC for asset inlining |
| CSS hot-apply | `activeBuffer` change when drawer open + interactive mode | **200ms** via `setTimeout` | `extractInlineStyleCss()` → `postLiveCss()` → bridge swaps `#__vr_live_css__` |
| Typing-stop rebuild | `activeBuffer` differs from `applied`, drawer open | **250ms** after last keystroke | `setHtmlApplyNonce(n => n+1)` → triggers snapshot + rebuild |

**CSS-only vs structural detection** (`HtmlDocument.tsx:14-17`): `structuralPart()` strips `<style>` content to detect CSS-only edits. If only CSS changed, interactive mode hot-applies without full rebuild. Non-CSS changes wait for the 250ms debounce then trigger a full `srcDoc` rebuild.

**Scroll preservation:** `scrollYRef` captures iframe scroll position; restored after rebuild via injected script (`htmlInteractive.ts:142-147`).

**Synchronization gap:** The source drawer edits `activeBuffer` (a React state). The preview reads `applied` (a snapshot taken at specific triggers). These are intentionally desynchronized — the preview only updates on Save/Apply/typing-stop, not per keystroke. This is the "Browser Overrides" model documented at `HtmlDocument.tsx:42-47`.

---

## B. EDITING FINDINGS

### B.1 DOCX Loading Integrity

```
DocxPane.tsx:67-72 → fetch(streamUrl).arrayBuffer() → setBuffer(buffer)
                   → DocxEditor documentBuffer={buffer} (vendor)
                   → parseDocx(buffer) → 12-stage pipeline → Document → toProseDoc → ProseMirror
```

**Corrupt DOCX:** Handled by vendor. If `fetch()` fails, `buffer` stays null — shows "Loading…" indefinitely (`DocxPane.tsx:71`).

**Password-protected DOCX:** **No password prompt exists.** The vendor receives raw encrypted bytes. Behavior is vendor-dependent. PDF has explicit password handling (`PdfViewer.tsx:74-90`), but DOCX does not.

**Size limit:** 150 MB (`documents.rs:7`, enforced at `documents.rs:177-179`).

### B.2 DOCX Save Integrity

```
ref.current?.save() → Blob/ArrayBuffer/Uint8Array
  → writeDocumentBytes(path, data) → bridge.ts:151
  → invoke("write_document_base64") → document_io.rs:44-49
  → base64 decode → documents::write_bytes(path, bytes)
  → std::fs::write(path, bytes)
```

| Finding | Severity | Location |
|---------|----------|----------|
| `std::fs::write` truncates then writes — **no atomic write-then-rename** | **Medium** | `documents.rs:166` |
| Original file overwritten in-place with **no backup** | **Medium** | `documents.rs:166` |
| `Uint8Array` subarray correctly sliced to avoid pool garbage | Good | `DocxPane.tsx:87-88` |
| Base64 length checked before decoding (prevents huge allocation) | Good | `documents.rs:156-158` |
| Decoded size checked against 150 MB cap | Good | `documents.rs:163-164` |

**Corruption risk scenario:** If the process crashes after `std::fs::write` truncates the file but before bytes are flushed, the file is left partially written. Safe pattern: write to temp file → `rename()` over original (atomic on NTFS).

### B.3 DOCX Format Preservation

All round-trip fidelity is **vendor-dependent** (Eigenpal). ViewRight never touches OOXML directly. Features likely lost or degraded:
- Track changes (`<w:ins>`/`<w:del>`)
- Embedded OLE objects
- ActiveX controls
- Macros (`vbaProject.bin`)
- Custom XML parts
- Document protection/restrictions

**Vendor upgrade guards** — `vendor-upgrade-guard.test.ts:12-24` asserts 4 critical integration props survive vendor bumps. `docx-adapter-boundary.test.ts:8-15` verifies vendor toolbar is stripped and host toolbar is rendered.

### B.4 Image Pipeline Audit

**Decode path:**
- Display: `displaySrc` = stream URL → `<img src>` → browser native decode
- Export: `exportSrc` = data URL → `new Image()` → `ctx.drawImage()` → canvas

| Finding | Severity | Location |
|---------|----------|----------|
| No `onError` handler on display `<img>` — corrupt image shows broken icon silently | **Medium** | `ImageViewerStage.tsx:109-119` |
| Animated GIF/WebP export captures only first frame silently | **Low** | `nativeImageEdit.ts:93` |
| SVG with `<foreignObject>` can embed HTML (but scripts blocked by `<img>` context) | **Info** | SVG-as-image spec |
| No color space handling — wide-gamut (P3) images down-converted to sRGB on export | **Info** | Canvas default |
| `loadImage()` has no timeout for large data URLs | **Low** | `nativeImageEdit.ts:68-73` |

**Transform parity verified:**
- CSS filter string generated by `cssFilterForAdjustments()` is **identical** for preview and export (`nativeImageEdit.ts:57-67`)
- Text layers correctly unaffected by adjustments in both paths (CSS: separate canvas; export: `ctx.filter = "none"` reset at `nativeImageEdit.ts:108`)
- Rotation/flip uses same values in CSS transform and canvas `ctx.rotate()`/`ctx.scale()`

**Save pipeline:**
- `canvas.toBlob()` with `null` check — rejects on tainted canvas (`imageSave.ts:84-86`)
- Minimum export dimensions: 1×1 (`nativeImageEdit.ts:51-56` uses `Math.max(1, ...)`)
- JPEG quality: 0.92 hardcoded, consistent between `toDataURL` and `canvasToArrayBuffer`
- **No frontend guard on canvas area** — 8× resize on a 4000×3000 source = 32000×24000 canvas = ~28 GB RAM. `MAX_BINARY_BYTES` (150 MB) only checked on Rust write.

---

## C. SECURITY FINDINGS

### C.1 HTML Security

**CSP verified (Interactive):**
```
default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline';
img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'
```

**CSP verified (Safe):**
```
default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:;
base-uri 'none'; form-action 'none'
```

No `script-src` in safe mode → falls back to `default-src 'none'` → zero scripts allowed.

**Sandbox verified:**
- Interactive: `sandbox="allow-scripts"` — **no `allow-same-origin`** → opaque origin
- Safe: `sandbox="allow-same-origin"` — **no `allow-scripts`** → can read DOM for find
- Test-enforced: `HtmlDocument.test.tsx:44-48`

| Finding | Severity | Location |
|---------|----------|----------|
| `blob:` in `script-src` redundant (already has `'unsafe-inline'`) | **Low** | `htmlInteractive.ts:130` |
| `<meta http-equiv="refresh">` not blocked — can navigate iframe to external URL | **Low** | Not stripped by CSP or DOMPurify |
| `window.open()` not intercepted inside sandboxed iframe | **Low** | Bridge script doesn't hook it |
| `FORBID_ATTR` only lists `onerror`, `onload`, `onclick` — other event handlers survive DOMPurify (mitigated by CSP blocking execution) | **Info** | `HtmlViewer.tsx:113` |

**Bridge forgery analysis:**
- SessionId UUID baked into bridge script as string literal — readable by in-frame JS
- A malicious page **can** forge postMessage to parent with correct sessionId
- Impact limited: all hrefs resolved through Rust `grantRelativeFile` with directory containment check
- Worst case: navigate to other files within same site root (designed behavior)

**Navigation restrictions verified:**
- `file://` URLs blocked at multiple layers (bridge click interception + Rust scheme allowlist)
- `javascript:` URLs blocked by Rust `open_external` scheme allowlist (`external.rs:10-14`)
- Form submission blocked by CSP `form-action 'none'`
- CSS `url()` exfiltration blocked by CSP `connect-src 'none'` + `img-src data: blob:` only

### C.2 Path Security

**Path traversal blocked:** `normalize_existing_file` uses `std::fs::canonicalize()` which resolves `..` and symlinks (`path_broker.rs:43-50`).

**HTML asset containment:** `resolve_contained_asset` canonicalizes both base and target, checks `target.starts_with(&containment)` (`html_assets.rs:66-76`). Tests verify `../` traversal and absolute Windows paths are blocked (`html_assets.rs` tests).

**Stream token lifecycle:** Tokens revoked on tab close (`path_broker.rs:117-131`). New requests after revocation get 403 (`binary_stream.rs:107-109`). Race window exists (TOCTOU in `revoke_path` vs `grant_stream_token` at `path_broker.rs:142-192`) but impact is low.

**External link guard:** `installExternalLinkGuard()` monkey-patches `window.open()` on parent window (`bridge.ts:173-184`). Only allows `http://`, `https://`, `mailto:` (`external.rs:10-14`). Does NOT protect inside sandboxed iframe.

### C.3 Image External Editor

`editImageExternal` invokes Rust `edit_image_external` command (`bridge.ts:241-244`). On Windows, opens in MS Paint via `opener::open()` (`external.rs`). The path is authorized through PathBroker. No command injection risk — `opener` uses Windows `ShellExecute`, not shell execution.

---

## D. PERFORMANCE FINDINGS

### D.1 Startup

| Finding | Severity | Location |
|---------|----------|----------|
| Triple-layered anti-flash system (visible:false + boot.js + lastInk cache) | Good | `tauri.conf.json:25`, `public/boot.js`, `settings.tsx:90-94` |
| `useReadyShow()` double-rAF with 4s safety timeout | Good | `useReadyShow.ts:1-34` |
| Heavy viewers lazy-loaded via `React.lazy()` | Good | `DocumentRouter.tsx:11-19` |
| KaTeX CSS statically imported into markdown chunk (loaded even if no math) | **Low** | `Math.tsx:5` |

### D.2 File Open

| Finding | Severity | Location |
|---------|----------|----------|
| `list_recent`/`list_pinned` do 2 fs syscalls per entry — 140 for 70 entries | **High** | `commands/library.rs:19-26` |
| 6 sequential IPC calls per file open | **Medium** | `useDocuments.ts` (`open`) |
| ~7 fs syscalls per HTML asset | **Medium** | `commands/html_assets.rs:71-97` |
| `format_of` allocates String via `to_ascii_lowercase()` on every call | **Medium** | `documents.rs:68` |
| MIME mapping duplicated 3 times in Rust | **Medium** | 3 files |
| Redundant `format_of` call in `read_document` | **Low** | `commands/document_io.rs:17-18` |

### D.3 Render Speed

| Finding | Severity | Location |
|---------|----------|-------|
| Markdown: full re-parse on every source change — no debounce | **High** | `MarkdownView.tsx:31-38` |
| Search: `getVisibleTextNodes` calls `getComputedStyle` on every DOM element | **Medium** | `searchUtils.ts:44-46` |
| Search: `findLiteralMatches` uses `toLocaleLowerCase()` (3-10× slower) | **Medium** | `searchUtils.ts:29-30` |
| Code blocks: N independent highlight effects for N blocks | **Low** | `CodeBlock.tsx:30` |

### D.4 Keystroke Performance

| Finding | Severity | Location |
|---------|----------|----------|
| Every keystroke: `setEdits` → `titleFor` depends on entire `edits` → cascading re-render | **High** | `useDocuments.ts` (`titleFor`), `useDocumentTabs.ts:33-36` |
| `isDirty` identity churns on every DOCX/image dirty toggle (new Set) | **High** | `useFormatDirtyState.ts:38` |
| Image: `JSON.stringify` comparison on every edit including slider drags at 60fps | **Medium** | `ImageViewer.tsx:69-74` |
| WYSIWYG: `turndown` serializes full `innerHTML` on 200ms debounce | **Medium** | `ViewRightTextEditor.tsx:58-62` |

### D.5 Memory

| Finding | Severity | Location |
|---------|----------|----------|
| PDF: search text cache never cleared — 10-50 MB for 500-page doc | **Medium** | `usePdfSearch.ts:22` |
| PDF: thumbnails never evicted — ~50-100 MB for 500-page doc | **Medium** | `PdfThumbnails.tsx:24` |
| Image: 4-5 simultaneous copies (display img, crop img, Fabric canvas, export Image, data URL) | **Medium** | Multiple files |
| Image: data URL string in React state (~27 MB for 20 MB image) | **Medium** | `bridge.ts:54` |
| Rust: ~134 MB peak for 50 MB image (intermediate base64 + data URL) | **Medium** | `documents.rs:198-204` |
| PDF: no per-page canvas size cap — huge page can OOM | **Medium** | `PdfViewer.tsx:142-147` |
| Image: no frontend guard on canvas area — 8× resize can allocate ~28 GB | **Medium** | `nativeImageEdit.ts:51-56` |

---

## E. WINDOWS FINDINGS

### E.1 File Associations

Declared in `tauri.conf.json:36-44` for md, txt, pdf, html, docx, images. Second launch handled by `on_second_instance` (`app_lifecycle.rs:7-17`) — extracts path from `argv`, grants via PathBroker, emits `"open-file"`.

**Gap:** `argv.into_iter().skip(1).find(|a| !a.starts_with('-'))` would fail if a non-file arg appears after flags.

### E.2 Drag and Drop

`lib.rs:55-64`: Handles `DragDropEvent::Drop`, takes **first path only**. Multi-file drop silently ignored for subsequent files.

### E.3 High DPI

| Component | DPR-Aware? | Location |
|-----------|-----------|----------|
| PDF canvas | Yes — `canvas.width = viewport.width * dpr` | `PdfViewer.tsx:142-147` |
| PDF thumbnails | Yes — DPR-aware canvas | `PdfThumbnails.tsx:35-38` |
| Image viewer `<img>` | Yes — renders at natural pixels (1:1 mapping) | `ImageViewerStage.tsx:116` |
| Image Fabric overlay | **No** — canvas at natural dimensions, not DPR-scaled → **blurry text on high-DPI** | `FabricTextOverlay.tsx:42-48` |
| Image export canvas | **No** — `document.createElement("canvas")` without DPR scaling | `nativeImageEdit.ts:87` |

### E.4 Windows Dark Mode

`prefersDark()` uses `window.matchMedia("(prefers-color-scheme: dark)")` (`settings.tsx:49-54`). `auto` theme option listens for changes (`settings.tsx:116-124`). WebView2 profile directory set at `lib.rs:14-31`.

### E.5 Accessibility

| Feature | Present? | Location |
|---------|----------|----------|
| `aria-label` on buttons | Yes | `HtmlDocumentChrome.tsx:88-102`, `ImageViewerToolbar.tsx:97-98` |
| `role="img"` on image viewer | Yes | `ImageViewerStage.tsx:69` |
| `aria-pressed` on toggle buttons | Yes | `ui.tsx:139-141` |
| `<label>` on sliders | Yes | `ImageViewerToolbarPanels.tsx:164` |
| `title` attributes on buttons | Yes | Throughout |
| `tabIndex={0}` on scroll areas | Yes | `PdfViewerBody.tsx:46` |
| Keyboard nav (arrow keys, Enter, Escape) | Yes | Command palette, find bar, DOCX menus |
| `prefers-reduced-motion` support | **No** | Absent from all components and CSS |
| Screen reader support | **Minimal** | No `aria-live` regions, no skip-nav, no landmark roles |
| Focus trap in dialogs | **No** | Focus not trapped in modal dialogs |

---

## F. SEARCH AUDIT

### F.1 Per-Provider Accuracy

| Provider | Highlight Method | Accuracy | Known Limitation |
|----------|-----------------|----------|------------------|
| Text source | Backdrop `<mark>` behind textarea | Exact | Scroll-to-active uses approximate line math |
| Rich text | CSS Custom Highlight API | Exact | No fallback if API unavailable |
| Markdown preview | CSS Custom Highlight API | Exact | None |
| HTML preview (safe) | DOM walk + CSS Custom Highlight API | Exact | None |
| HTML preview (interactive) | Bridge postMessage → in-frame find engine | Exact | 1500ms timeout → silently reports "no matches" if hung |
| PDF | `<mark>` in text-layer spans | **Approximate** | Matches counted by `getTextContent()` join but highlights per `<span>` — cross-boundary queries counted but not highlighted |
| DOCX | ProseMirror `Decoration.inline` | Exact | Matches never span paragraph boundaries |

### F.2 Search Pipeline Correctness

- `findLiteralMatches` (`searchUtils.ts:14-33`): `indexOf` loop — correct for literal matching. Whole-word boundary uses Unicode-aware `\p{L}\p{N}` regex.
- `replaceAll` in all providers processes **last-to-first** to preserve offsets — verified in `useTextSearch.ts:88-91`, `useRichTextSearch.ts:77-88`, `docxFind.ts:115-122`.
- DOCX replace preserves marks from resolved position (`docxFind.ts:105-108`).
- Rich text replace **destroys formatting** across inline boundaries (`useRichTextSearch.ts:62-73`) — `range.deleteContents()` + `insertNode(text)`.

### F.3 Search Performance

| Finding | Severity | Location |
|---------|----------|----------|
| PDF: sequential text extraction from ALL pages blocks UI | **High** | `usePdfSearch.ts:56-62` |
| `toLocaleLowerCase()` 3-10× slower than `toLowerCase()` | **Medium** | `searchUtils.ts:29-30` |
| `getComputedStyle` on every DOM element during text node walk | **Medium** | `searchUtils.ts:44-46` |
| Markdown: full DOM walk for highlight on every `matches`/`activeIndex` change | **Low** | `MarkdownView.tsx:96-107` |

---

## G. SETTINGS & PERSISTENCE AUDIT

### G.1 localStorage Settings

**Load** (`settings.tsx:40-46`): `JSON.parse` with try/catch → corrupted JSON returns `DEFAULTS`. Missing keys handled by spread: `{ ...DEFAULTS, ...partial }`. Forward-compatible for additive changes.

**Save** (`settings.tsx:109-112`): `localStorage.setItem` in `useEffect`. **`QuotaExceededError` not caught** — would propagate as unhandled error.

**Type safety gap:** If a key's type changes between versions (e.g., `fontSizePx: number` → `string`), old value used as-is. No schema migration for type changes.

### G.2 SQLite Database

**Open** (`lib.rs:47-52`): Falls back to in-memory if on-disk DB fails. **No UI notification** that persistence is degraded.

**Schema** (`persistence.rs:16`): `include_str!("../migrations/0001_init.sql")` with `CREATE TABLE IF NOT EXISTS`. Migration 0002 uses bare `ALTER TABLE` with `let _ =` to ignore "duplicate column" error (`persistence.rs:29-30`).

**Concurrency** (`persistence.rs:79`): Single `Mutex<Connection>` serializes all operations. **No WAL mode** — readers and writers can't operate concurrently under the default DELETE journal mode.

### G.3 Settings Defaults

| Setting | Default | Location |
|---------|---------|----------|
| Theme | `"ink-copper"` (`DEFAULT_DARK`) | `settings.tsx:25` |
| Font family | `"source-serif"` | `settings.tsx:28` |
| Font size | `16` px | `settings.tsx:29` |
| Line height | `1.7` | `settings.tsx:30` |
| Contrast | `"normal"` | `settings.tsx:31` |
| Word wrap | `true` | `settings.tsx:32` |
| Spellcheck | `true` | `settings.tsx:33` |
| Diagnostics | `true` | `settings.tsx:34` |

---

## H. CRITICAL ISSUES

### H.1 Data Loss Risks

| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 1 | **High** | DOCX save uses `std::fs::write` — no atomic write-then-rename. Crash mid-write corrupts file | `documents.rs:166` |
| 2 | **High** | DOCX save overwrites original in-place with no backup | `documents.rs:166` |
| 3 | **Medium** | `injectReplyRangeMarkers` mutates document in-place — corrupted model if save fails after mutation | `useFileIO.ts:59-61` |
| 4 | **Medium** | Image reset wipes all edits with no confirmation or undo | `ImageViewer.tsx:124-130` |

### H.2 Security Issues

| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 5 | **Medium** | TOCTOU race between `revoke_path` and `grant_stream_token` — stream token can survive revocation | `path_broker.rs:142-192` |
| 6 | **Low** | `<meta http-equiv="refresh">` not blocked in interactive mode — can navigate iframe externally | Not stripped |
| 7 | **Low** | `window.open()` not intercepted inside sandboxed iframe | Bridge script |
| 8 | **Low** | `blob:` in `script-src` CSP is redundant (already has `'unsafe-inline'`) | `htmlInteractive.ts:130` |
| 9 | **Low** | `FORBID_ATTR` incomplete — only `onerror`, `onload`, `onclick` (mitigated by CSP) | `HtmlViewer.tsx:113` |
| 10 | **Low** | `postMessage` target `"*"` — minor hygiene issue | `htmlBridgeScript.ts:53,67,138` |

### H.3 Memory Risks

| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 11 | **Medium** | No per-page PDF canvas size cap — huge page can OOM | `PdfViewer.tsx:142-147` |
| 12 | **Medium** | No frontend guard on image export canvas area — 8× resize can allocate ~28 GB | `nativeImageEdit.ts:51-56` |
| 13 | **Medium** | PDF search text cache never cleared (10-50 MB for 500 pages) | `usePdfSearch.ts:22` |
| 14 | **Medium** | Image data URL held in React state (~27 MB for 20 MB image) | `bridge.ts:54` |

### H.4 Correctness Issues

| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 15 | **Medium** | PDF search: cross-boundary queries counted but not highlighted | `usePdfSearch.ts:42-44` |
| 16 | **Medium** | Rich text replace destroys inline formatting across boundaries | `useRichTextSearch.ts:62-73` |
| 17 | **Medium** | Markdown: relative links fail silently | `renderNodes.tsx:75-90` |
| 18 | **Medium** | GFM task list checkboxes not rendered | `renderNodes.tsx:110-111` |
| 19 | **Medium** | GFM table column alignment ignored | `renderNodes.tsx:120-124` |
| 20 | **Medium** | Animated GIF/WebP export captures only first frame | `nativeImageEdit.ts:93` |

### H.5 Windows-Specific Issues

| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 21 | **Medium** | Fabric text overlay canvas not DPR-scaled — blurry text on high-DPI | `FabricTextOverlay.tsx:42-48` |
| 22 | **Low** | Drag-and-drop opens only first file — multi-file drop silently ignored | `lib.rs:55-64` |
| 23 | **Low** | `std::env::set_var` unsafe in multi-threaded context — Rust 2024 edition error | `lib.rs:29` |

### H.6 Resilience Issues

| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 24 | **Medium** | `localStorage.setItem` `QuotaExceededError` not caught in settings save | `settings.tsx:109-112` |
| 25 | **Medium** | SQLite DB fallback to in-memory — no UI notification of degraded persistence | `lib.rs:47-52` |
| 26 | **Low** | Corrupted settings JSON → silent reset to defaults, no user notification | `settings.tsx:40-46` |
| 27 | **Low** | `ALTER TABLE` migration error silently swallowed (could mask DB corruption) | `persistence.rs:29-30` |
| 28 | **Low** | No WAL mode — SQLite readers/writers can't operate concurrently | `persistence.rs` |

---

## I. RECOMMENDED FIXES

### Critical (data loss / security)

1. **Atomic DOCX save** — Write to temp file → `rename()` over original. On Windows, `std::fs::rename` is atomic if on the same volume. This prevents corruption on crash mid-write.

2. **DOCX save backup** — Before overwriting, copy original to `file.docx.bak`. Delete backup after successful write. Provides recovery for serialization bugs.

3. **Frontend canvas size guard** — In `exportNativeImageEdit`, check `width * height` against a cap (e.g., 50 MP = 200 MB). Reject with error if exceeded.

4. **PDF canvas size guard** — In `PdfViewer.tsx`, check `canvas.width * canvas.height` against a cap (e.g., 16 MP). Scale down viewport if exceeded.

### High (performance)

5. **Debounce `setEdits`** — Keep `editsRef.current` synchronous, debounce `setEdits` by 150ms. Change `titleFor` to read from ref. Eliminates keystroke re-render cascade.

6. **Use `useRef` for dirty sets** — Mirror `editsRef` pattern for `docxDirty`/`imageDirty`. Eliminates dirty-toggle re-render cascade.

7. **Cache canonical paths for library** — Store in SQLite. Skip `normalize_existing_file` on list.

8. **Debounce markdown re-parse** — 150ms debounce on `parseToTree(source)` in `MarkdownView.tsx`.

### Medium (correctness)

9. **Resolve relative markdown links** — `new URL(node.url, documentBaseUrl).href` before `openExternal`.

10. **Render GFM task list checkboxes** — Check `node.checked` in `renderNodes.tsx:110-111`.

11. **Apply table column alignment** — Use `node.align` array in `renderNodes.tsx:120-124`.

12. **Block `<meta refresh>` in interactive mode** — Strip in `buildInteractivePreviewHtml`.

### Low (polish)

13. **Add `prefers-reduced-motion` support** — `@media (prefers-reduced-motion: reduce)` guards in `index.css`.

14. **Catch `localStorage.setItem` errors** — Wrap in try/catch in `settings.tsx:111`.

15. **Enable SQLite WAL mode** — `PRAGMA journal_mode=WAL` after opening the database.

16. **Notify user of DB fallback** — Surface a warning when using in-memory persistence.
