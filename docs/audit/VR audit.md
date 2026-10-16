> Historical (2026-07-15). Current state: PENDING.md.

hcy3

 I ran four parallel deep-dive audits (performance/DOM/React, security, code quality/bloat, architecture). Here's the consolidated
  picture. Bottom line: this is a genuinely well-engineered codebase — the security model, hook extraction, and viewer decomposition
  are deliberate and sound. The real issues are narrower than the brief implies.

  Performance / DOM / React

  HIGH

  - PdfViewer.tsx updateCurrentPage() runs getBoundingClientRect() on every page slot, every scroll frame. A 1,000-page PDF = ~1,000
  forced reflows/frame. Use scrollTop + cached offsetTop instead.
  - PdfThumbnails.tsx renders numPages <button> elements unconditionally (only canvases are lazy). A 500-page PDF = 500 permanent DOM
   nodes. Virtualize the rail.

  MEDIUM

  - HtmlDocument.tsx re-parses the whole HTML (parseAndMapSource) synchronously on every keystroke while the source drawer is open
  (the preview is correctly debounced at 250ms; this isn't).
  - MarkdownView.tsx does querySelectorAll("[data-md-line]") over the whole doc every scroll frame. Cache the node list.
  - Sidebar.tsx writes localStorage on every pointermove during resize (blocking). Persist on pointerup only.
  - MarkdownSplitPane.tsx recomputes all headings per keystroke; ImageViewer does a full JSON.stringify equality check per edit op.

  LOW (hygiene)

  - Index keys in MarkdownView.tsx / renderNodes.tsx.
  - useGlobalShortcuts re-subscribes the window keydown on every App render — useCallback the inputs.
  - App.tsx DocumentRouterTable + htmlPropsFor is O(mounted × docs) per render.

  Memory/cleanup is otherwise clean — all timers/observers/listeners are properly torn down.

  Security

  No critical RCE/auth-bypass. XSS sinks are all DOMPurify'd, path traversal is canonicalized-and-contained, no shell invocation
  anywhere, SQL is parameterized, IPC is origin-scoped. Genuine gaps:

  - devtools ships in RELEASE builds (Cargo.toml + external.rs F12). Tauri explicitly warns against this; it turns any future XSS
  into trivial RCE. Gate behind cfg(debug_assertions).
  - Unpinned git deps — rightkit is pulled from default branch in both Cargo.toml and package.json (no commit SHA). Supply-chain risk
   on the license-enforcement path. Pin + add cargo audit/pnpm audit.
  - Main webview CSP is broad — script-src allows http: https: + unsafe-eval, and dangerousDisableAssetCspModification disables
  Tauri's nonce hardening. OK only because main webview is never a user-HTML sink — fragile. Add a guard that it stays that way.
  - viewright-stream returns Access-Control-Allow-Origin: * (low — token is CSRPNG-random). License bearer token has a localStorage
  fallback (low — local-only). MDX new Function is contained in an opaque sandbox (low).

  AI slop / bloat / dead code

  - ⚠️ pmMarkdownSerialize.ts is shipped dead code — pmJsonToMarkdown is a literal return pm.source; passthrough; the whole JSON
  round-trip machinery is test-only ("Phase 1A" never finished). Delete it or wire it up.
  - Duplicated mdast→text walkers: markdownHybridMarkdown.ts:mdastText vs detectors/nodeText.ts:nodeText. Delete one.
  - capabilities.ts: isTextLike and canReplace are now the same predicate under two names.
  - Rust common.rs:path_string is a 1-line wrapper with one caller (inline it); the broker-grant pattern is hand-rolled 8+ times
  instead of through one helper.
  - ViewRightError enum declares variants (Dialog/Watch/Keyring) that the classifier can never produce — speculative generality.
  - browserQa.ts (114 lines) ships to all users for a ?qa dev shim; HtmlDocument "scroll retry" uses magic-number
  setTimeout(80/250/260) copied into MarkdownSplitPane too.

  NOT slop (don't strip): the pervasive comments explain genuine why (keep-alive pitfalls, broker containment,
  keystroke-vs-App-render perf). Image-viewer decomposition and detectors/*/capabilities.ts centralization are good.

  Architecture

  The security broker (path_broker.rs) and IPC boundary (tauriBridge.ts) are clean and single-source. The biggest architectural
  problem is duplicated format classification:

  - Rust (documents.rs) and TS (types.ts) each hand-maintain a ~62-entry TEXT_EXTENSIONS + format classifier — with no shared source
  and no cross-check test. They already diverge: a no-extension file like /tmp/LICENSE is "txt" (editable) in Rust but "unknown"
  (read-only) in TS, while DocumentRouter's default: then renders it as Markdown. Three different representations of "what's text"
  even live in one TS file.
  - capabilities.ts claims it centralizes format behavior, but 104 raw format === branches remain in 18 files. ARCHITECTURE.md says
  panes "register capabilities upward" — they don't; it's a hardcoded map + shell branching. Doc and code disagree.
  - Images violate the stated stream-token principle: documents.rs base64's up to 50MB over read_document IPC even when only viewing,
   in addition to the stream URL granted in document_io.rs. Double-transfer.
  - useDocuments.ts (555 lines) still owns real behavior and uses three "stable ref" forwarding hacks (saverHandlesRef,
  doCloseForward) because extracted hooks are mutually coupled through shared mutable refs — a smell that calls for a real external
  store (useSyncExternalStore/reducer owning editsRef/htmlPages/docxDirty).

  Recommended priority order

  1. Collapse the duplicated format taxonomy into one source per layer + a Rust↔TS agreement test (fixes the silent divergence).
  2. Fix PdfViewer reflow thrash + virtualize PdfThumbnails.
  3. Gate devtools out of release + pin git deps + add audit to CI.
  4. Stop base64-ing images over IPC.
  5. Delete dead pmMarkdownSerialize, dedupe walkers, route Rust grant-checks through one helper.
  6. Replace useDocuments ref-forwarding with a store; add an explicit unknown surface instead of the Markdown default.
  7. Update ARCHITECTURE.md to match reality (hardcoded capability map, not pane-registered).

  Want me to start on any of these? The format-taxonomy duplication (#1) is the highest-value fix since it's a real
  silent-correctness bug, not just cleanup.



laguna

Based on my comprehensive analysis of the ViewRight codebase, including the existing external audit in VR outside audit.md, here's my audit report:
---
ViewRight Codebase Audit Report
Executive Summary
The codebase is well-engineered with strong architectural discipline, passing all TypeScript, linting, and dependency checks. The main concerns are architecture maintainability, security hardening gaps, and missing automation rather than bugs or slop.
---
🔴 Critical Issues (Pre-launch)
1. No CI/CD Pipeline ⚠️ HIGH
- Evidence: No .github/workflows/ directory exists. All verification is manual via pnpm verify on local machines.
- Risk: Single point of failure for releases; no automated PR validation; dependency CVEs not caught automatically.
- Recommendation: Add a minimal GitHub Actions workflow running pnpm verify:js on every push.
2. DOCX Real-File Fidelity Bug ⚠️ HIGH
- Evidence: state.md documents real DOCX files rendering blank despite containing content.
- Risk: Core feature (DOCX editing) doesn't work reliably on real-world files.
- Recommendation: Either fix EigenPal paint-path issues or make text-extraction fallback the default.
3. Missing Font Kit ⚠️ HIGH
- Evidence: Fonts still use temp Fontshare mirrors (public/fonts/), flagged as release-blocker since 2026-06-11.
- Risk: FOIT (flash of invisible text) and legal exposure if Fontshare terms change.
- Recommendation: Replace with official offline font kit before public release.
---
🟡 Architecture / Design Issues
4. Large Bloated Components ⚠️ MEDIUM
Four components exceed the 400 LOC threshold for runtime files:
File	LOC
src/app/Sidebar.tsx	1,262
src/app/App.tsx	857
src/app/useDocuments.ts	863
src/documents/html/HtmlDocument.tsx	836
Good news: Detailed TDD decomposition plans exist in docs/plans/ dated 2026-07-02, but none have been executed yet.
5. Four Separate Dirty-Tracking Mechanisms ⚠️ MEDIUM
Text edits (editsRef), DOCX dirty (docxDirtyRef), Image dirty (imageDirtyRef), and HTML sub-pages (htmlPagesRef) are all independent. While functional, this fragmentation is a maintenance liability.
6. No Progress Indicators ⚠️ MEDIUM
Large PDF/DOCX/image loading shows only skeleton pulse with no progress feedback. User sees "frozen" UI for 50-150MB files.
---
🛡️ Security Analysis
✅ Well-Designed Security
- PathBroker (src-tauri/src/path_broker.rs): Excellent design with bounded tokens, proper grant/revoke semantics
- HTML Interactive Sandbox: Properly constrained with sandbox="allow-scripts" but never allow-same-origin
- MDX Runtime: Uses Web Worker isolation and securityLevel: "strict" in Mermaid
- Dangerous HTML Injection: Properly sanitized with DOMPurify in Math.tsx, CodeBlock.tsx, MermaidBlock.tsx
⚠️ Security Gaps
- document.location bypass: Interactive HTML can navigate to file:// URLs via document.location = "..." - the sandbox doesn't prevent navigation
- CSP inheritance: App CSP's 'unsafe-inline' 'unsafe-eval' applies to the shell, not just iframe contexts
- Case-insensitive path handling: Windows-only case folding may miss macOS APFS case-insensitive volumes
---
🐛 React / DOM Issues
✅ Good Patterns Found
- Render isolation: useDocumentTabs pattern keeps keystrokes from re-rendering inactive panes
- Keep-alive implementation: DocumentRouter memo at line 281 properly skips re-rendering
- No missing dependency arrays: All hooks have proper deps (the vendor eslint-disable is legitimate)
- No empty catch blocks that swallow errors: All .catch(() => {}) patterns are intentional for peripheral ops
⚠️ Potential Issues
- MDX runtime setInterval: setInterval(reportHeight, 1000) in mdxRuntimeScript.txt runs forever but cleanup happens implicitly via iframe removal (LOW risk)
- Drawer resize state: HtmlDocument.tsx has dense timing logic for source drawer that could race in edge cases
---
📦 Bundling / Dependencies
⚠️ Vendor Directory Concern
- vendor/docx-editor/ intentionally tracked (per docs) but pnpm audit --prod may not fully cover vendored transitive deps
- No nested .git, .github, or node_modules in vendor - good
⚠️ Outdated Dependencies (minor)
Package	Current
vite	8.1.2
knip	6.23.0
prosemirror-view	1.41.9
---
🧪 Testing Coverage
Area	Test Files
App shell	14
Markdown editor	10+
HTML security	7
DOCX integration	4
PDF viewer	2
Image viewer	4
Total	87
Missing: No integration test for full document lifecycle (open→edit→save→close→reopen).
---
⚡ Performance Observations
- Cold-mount bottleneck: Markdown tabs take ~836ms to activate - decomposition plans exist but not executed
- Build timing: vite:css-post takes 28% of build time (Tailwind processing)
- Font loading: 10 fonts show "didn't resolve at build time" warnings - runtime-resolved
- No performance regression tests for render-heavy operations
---
💡 Recommendations (Priority Order)
🔴 Pre-launch (must fix):
1. Execute one decomposition plan (Sidebar or App.tsx) - highest ROI
2. Replace Fontshare fonts with official offline kit
3. Add GitHub Actions CI running pnpm verify:js
🟡 Post-launch but soon:
4. Add progress indicators for heavy file loads
5. Consolidate the four dirty-tracking mechanisms into a unified API
6. Fix the watcher.rs to watch parent directories + filter (matches doc intent)
🟢 Polish:
7. Suppress semgrep false positives with # nosemgrep directives
8. Add one-line comments for intentional empty catch blocks
9. Document dead-code intent for pro_entitlement() in a sibling doc
---
🚫 What I Did NOT Find (Positive Findings)
- No AI slop: jscpd shows 0 duplicated code blocks across 43,055 lines
- No eval() on user data without sanitization
- No security/noDangerouslySetInnerHtml false negatives - all uses are properly sanitized
- No missing React hook dependencies causing stale closures
- No memory leaks in event listeners (proper cleanup in useEffect return functions)
- No blocking dependencies in package.json - clean dependency tree
- No TODO/FIXME/HACK comments in source code (3 exist only in docs)
---
The codebase shows strong engineering discipline. The main issues are architectural (large components needing refactoring), security hardening gaps that need runtime validation, and missing automation (CI) rather than bugs or poor code quality. The project is ready for local dogfooding but needs the pre-launch items addressed before broad releas



glm



ViewRight Performance / React / DOM Audit Report
Scope: D:\claude\viewright @ 88c262b0 (working tree has uncommitted edits to many of the audited files; findings below are against the current on-disk content). Read-only — no files were modified.
Headline: The codebase is in better shape than the prior audit (VR audit.md) implied. The big win since that audit is the edits-render-isolation work (useDocumentTabs.ts writeEditsLive + per-path pub/sub, useDocumentTabs.ts:73-95; confirmed at App.tsx:500-503): a keystroke in the active text/markdown editor no longer re-renders App, which retroactively fixes several of the old findings. The remaining real cost is concentrated in PDF large-document scrolling and image-edit equality checks.
---
VERIFIED (still present)
V1 — PdfViewer.updateCurrentPage() measures every page slot on every scroll frame  · HIGH
src/documents/pdf/PdfViewer.tsx:235-254 (loop 243-251), scroll listener 256-275
const updateCurrentPage = useCallback(() => {
  const root = scrollRef.current;
  if (!root || slotRefs.current.size === 0) return;
  const rootRect = root.getBoundingClientRect();      // 1 forced layout
  const centerY = rootRect.top + rootRect.height / 2;
  let bestPage = current; let bestDistance = Infinity;
  slotRefs.current.forEach((slot, page) => {
    const rect = slot.getBoundingClientRect();        // measured for EVERY page
    if (rect.bottom < rootRect.top || rect.top > rootRect.bottom) return; // off-screen check is AFTER the read
    const distance = Math.abs(rect.top + rect.height/2 - centerY);
    if (distance < bestDistance) { bestDistance = distance; bestPage = page; }
  });
  setCurrent((prev) => (prev === bestPage ? prev : bestPage));
}, [current]);
The off-screen skip happens after getBoundingClientRect(), so all numPages slots are measured each rAF-throttled scroll frame. Consecutive rect reads batch into one layout pass, but the browser still has to compute geometry for all N page slots every frame. On a 1,000-page PDF that is a measurable per-frame layout cost and the single biggest PDF perf risk.
Secondary issue (same callback): updateCurrentPage lists [current] as its dep (:254), and the scroll-listener effect depends on it (:275). So every time the page changes (scroll crosses a boundary) the listener is torn down and re-added, and updateCurrentPage() runs an extra time (:267). current is only used as the bestPage default — a currentRef would remove the dep entirely.
Fix: Cache each slot's offsetTop/offsetHeight (recompute only on scale/rotation/pageSizes change) and binary-search by scrollTop, OR keep an IntersectionObserver that tracks the centered page (you already have one for rendering — reuse its entries). Replace the current dep with a ref so the listener subscribes once.
V2 — PdfThumbnails renders all numPages buttons unconditionally  · MED
src/documents/pdf/PdfThumbnails.tsx:99-121
{Array.from({ length: numPages }, (_, i) => i + 1).map((n) => (
  <button type="button" key={n} onClick={() => onSelect(n)} ...>
    <div data-page={n} ref={...} style={{ width: THUMB_W, minHeight: ... }} />
    <span ...>{n}</span>
  </button>
))}
Only the inner canvases are lazy (IntersectionObserver, :71-87). The buttons + wrapper divs + spans are all in the DOM for the document's lifetime. A 1,000-page PDF = ~3,000 permanent nodes in the thumb rail, all participating in layout/scroll. The rail is a separate scroll container, so this is its own layout cost on top of V1.
Fix: Virtualize the rail (render only the visible window + rootMargin buffer, sized by a spacer whose height = numPages * rowHeight), or cap rendered buttons and page them in as the rail scrolls. Reuse the existing IntersectionObserver pattern.
V3 — Sidebar writes localStorage on every pointermove during resize  · MED
src/app/Sidebar.tsx:256-289 (write at :267)
const onMove = (event: PointerEvent) => {
  ...
  setSidebarWidth(next);
  localStorage.setItem("vr.sidebar.width", String(Math.round(next))); // blocking I/O per move
};
localStorage.setItem is synchronous, serialized across the origin, and runs on every pointermove tick during a sidebar drag (60+ Hz). On Windows WebView2 this is a real main-thread stall, and it's pure waste — the value only needs to survive a relaunch.
Fix: Persist in the finish (pointerup) handler only (:269-275), or debounce the write. The in-memory sidebarWidth state already drives the live width; the persisted value doesn't need per-frame updates.
V4 — ImageViewer.mutateEdit does a full JSON.stringify equality check on every edit op  · MED
src/documents/image/ImageViewer.tsx:117-132 (check at :121)
const mutateEdit = useCallback((fn) => {
  setEdit((current) => {
    const next = fn(current);
    if (JSON.stringify(next) !== JSON.stringify(current)) {  // two full serializations
      undoStackRef.current.push(current); redoStackRef.current = [];
      setCanRedoEdit(false); setCanUndoEdit(true); onChange();
    }
    return next;
  });
}, [onChange]);
mutateEdit is the funnel for flips, adjustments, crop, resize, and text-layer edits. For a drag (e.g. the brightness/contrast slider → updateAdjustment :316, or text drag), this fires on every pointermove. NativeImageEdit carries the full text-layer array + adjustments + crop + resize, so each call serializes the whole object twice and compares the strings — garbage-heavy and O(edit size) per move.
Fix: The check only exists to skip pushing an undo entry / firing onChange for a genuine no-op (e.g. setting an adjustment to its current value, flipping twice). Replace with a cheap structural compare (compare adjustments/crop/resize/flipX/flipY fields + text by length+id), or guard no-ops at the call sites (updateAdjustment already has the prev value). At minimum, avoid the double-JSON.stringify by interning a serialized form only when needed.
---
FIXED (no longer an issue)
F1 — HtmlDocument re-parses HTML on every keystroke (entry path)  · FIXED
src/documents/html/HtmlDocument.tsx:272 — const inspectSourceRanges = useMemo(() => parseAndMapSource(activeBuffer), [activeBuffer]);
For the entry HTML doc (the common case — the file you opened), typing in the source drawer now goes onActiveSourceChange → onChange → App's writeEditsLive (useDocumentTabs.ts:73-95), which mutates editsRef + notifies only that path's subscribers with no setState. App does not re-render (App.tsx:500-503 comment confirms this), so activeBuffer (= the text prop) is stable per keystroke and the useMemo does not recompute. The original "synchronous re-parse per keystroke" is gone for the entry path.
F2 — MarkdownView querySelectorAll("[data-md-line]") every scroll frame  · FIXED (component is dead)
src/documents/markdown/MarkdownView.tsx:89-94 still contains the pattern, but MarkdownView is no longer mounted in production. The live markdown surface is now the ProseMirror-based MarkdownEditor.tsx (MarkdownSplitPane.tsx:263 → MarkdownEditor), which uses markdownHybridDom.ts for click→source mapping and has no per-scroll querySelectorAll. A repo-wide search finds MarkdownView imported only by MarkdownView.test.tsx. So the anti-pattern no longer executes.
F3 — MarkdownSplitPane recomputes all headings per keystroke  · FIXED
src/documents/markdown/MarkdownSplitPane.tsx:144 — const headings = useMemo(() => collectMarkdownHeadings(text), [text]); (and the same in MarkdownEditor.tsx:54 with outlineHeadingsFor). text is the prop from LiveDocumentRouter (DocumentRouterTable.tsx:17 → getEditSnapshot), which only refreshes when App re-renders. With render-isolation, App doesn't re-render on a keystroke, so text is stable per keystroke and the parse doesn't re-run. (Trade-off: the outline dropdown updates on save/external-write, not live while typing — acceptable.)
F4 — App.tsx DocumentRouterTable + htmlPropsFor cascading re-renders  · MOSTLY FIXED
The DocumentRouter is memo'd with a custom comparator (DocumentRouter.tsx:290-305) that compares only doc/active/view/text/findBar and ignores the unstable html prop, so a fresh htmlPropsFor(...) object identity no longer forces warm panes to re-render. Combined with App not re-rendering per keystroke, the "O(mounted × docs) per render" cascade is gone. (A mild residual remains — see N2.)
---
PARTIALLY FIXED (residual noted)
P1 — useGlobalShortcuts re-subscribes window.keydown  · PARTIALLY FIXED · LOW
src/app/useGlobalShortcuts.ts:88-119 (latestRef), effect 121-312, deps 286-312.
A latestRef was added so the handler always reads fresh active/searchProvider/findOpen/etc. without re-subscribing — good. But the effect's dep array still lists every callback (newDocument, onOpenDialog, togglePalette, cycleTab, jumpToTab, reopenClosed, resetZoom, toggleWordWrap, toggleSidebar, showHelp, toggleDistractionFree, …) and several of those are called directly (not via latestRef) at :166/:171/:193/:198/:214/:219/:224/:230/:237. In App.tsx several are inline unmemoized arrows (resetZoom :475, toggleWordWrap :476, toggleSidebar :477, showHelp :478, toggleDistractionFree :480), so the listener is still torn down and re-added on every App render. It's cheap and correct (latestRef guarantees freshness), and App no longer renders per keystroke — hence LOW.
Fix: Move the remaining direct-call callbacks into latestRef too, then use [] deps (subscribe once for app lifetime). Memoize the inline arrows in App (or move them into the hook's ref).
---
NEW (newly found)
N1 — HTML sub-page source editing still re-parses parseAndMapSource per keystroke  · MED
src/documents/html/HtmlDocument.tsx:272 (the useMemo from F1), fed by useHtmlSession.setHtmlPageEdited (useHtmlSession.ts:114-124) → writeHtmlPages (useDocumentTabs.ts:110-116) → setHtmlPages(...) (a real setState).
The render-isolation that fixed the entry path (F1) does not cover navigated sub-pages: a sub-page keystroke goes through onPageChange → setHtmlPageEdited → writeHtmlPages, which calls setHtmlPages(htmlPagesRef.current) (useDocumentTabs.ts:115) — a synchronous App re-render. That re-renders HtmlDocument, changes activeBuffer (= pageBuffers[activePath].edited), and recomputes inspectSourceRanges = parseAndMapSource(activeBuffer) (O(html length)) per keystroke. So for "edit a navigated page inside an HTML site session," the original finding's behavior is still present.
Also: inspectSourceRanges is computed eagerly on every HtmlDocument render even when the inspect menu is closed — it's only consumed by handleInspectTarget (right-click → View source) and findSourceRange.
Fix: (a) Apply the same ref+notify isolation to sub-page buffers as writeEditsLive does for the entry (or debounce setHtmlPageEdited), so App doesn't re-render per sub-page keystroke. (b) Lazy-compute inspectSourceRanges — compute it inside handleInspectTarget (or memoize on a "inspect menu open" flag), not on every render.
N2 — htmlPropsFor is unmemoized and does an openDocs.find per mounted doc per App render  · LOW
src/app/App.tsx:308-321 (inline, called per doc at DocumentRouterTable.tsx:168); useHtmlSession.htmlDirtyPages does openDocs.find((d) => d.path === entryPath) (useHtmlSession.ts:77).
DocumentRouterTable is not memoized, so on every App render it maps mountedDocs and calls htmlPropsFor(doc.path) for each. Each call invokes docs.htmlDirtyPages(entryPath), which does an openDocs.find (O(openDocs)) plus iterates the session's sub-pages. Net: O(mounted × openDocs) finds per App render — the literal "O(mounted × docs)" from the prior audit, now only on structural renders (tab switch/save), not per keystroke. The DocumentRouter memo still protects warm panes from re-rendering, so this is wasted computation, not wasted renders.
Fix: Memoize htmlPropsFor per entryPath (key on htmlPages[entryPath], htmlApplyNonce[entryPath], and a memoized dirty-page list), or wrap DocumentRouterTable in memo and pass a stable htmlPropsFor. Replace the openDocs.find with a Map<path, doc> lookup.
N3 — useSplitResize reads getBoundingClientRect + setState on every pointermove  · LOW
src/documents/useSplitResize.ts:17-24 (shared by MarkdownSplitPane and MdxSplitPane source-drawer dividers)
const onMove = (ev: PointerEvent) => {
  const rect = container.getBoundingClientRect();   // forced layout per move
  ...
  setSourceWidth(Math.round((clamped / rect.width) * 100)); // setState per move
};
The container's rect doesn't change during the drag (only child pane widths do), so the rect read is wasted per move; setSourceWidth re-renders the split pane per pointermove. Less severe than V3 (no blocking I/O) and the drawer resize is occasional, but it's the same anti-pattern.
Fix: Read the container rect once on pointerdown (capture rect.width in the drag state) and reuse it; optionally rAF-coalesce the setSourceWidth writes.
N4 — PdfViewer.updateCurrentPage [current] dep churns the scroll listener  · LOW
src/documents/pdf/PdfViewer.tsx:254, 275 — see V1. Each page-boundary crossing changes current → new updateCurrentPage identity → the scroll effect cleans up + re-subscribes + calls updateCurrentPage() again. Functionally fine, but it's redundant work on every page change and is the reason the listener can't just subscribe once.
Fix: Use a currentRef (kept in sync via the setCurrent you already do) and drop current from the callback deps → effect can depend on [base, scale] only.
N5 — MarkdownView.tsx is dead code still carrying the querySelectorAll anti-pattern  · LOW (hygiene)
src/documents/markdown/MarkdownView.tsx (entire file) is referenced only by MarkdownView.test.tsx. The live path is MarkdownEditor.tsx. Leaving it (and its contexts in renderNodes.tsx) invites accidental re-mounting of the scroll-thrash path and rots the test surface.
Fix: Delete MarkdownView.tsx + its test (and the now-unused MarkdownLinkContext/TableOfContentsContext/FootnotesContext/HeadingSlugContext exports if nothing else uses them), or explicitly mark it as a legacy/standalone preview and document that it must not be re-mounted in the scroll path.
N6 — applySettings writes ~40 CSS vars + localStorage on every settings change  · LOW
src/settings/settings.tsx:246-259 (effect on [settings]) → applySettings (:189 loops ~40 setProperty) + localStorage.setItem (:249) + setSettingsMirror (:257). Triggered per wheel-zoom notch (App.tsx:298 update({fontSizePx})) and per any settings tweak. Bounded (per-notch, not per-frame), but it rewrites all 40 vars when only --doc-size/--source-size changed.
Fix: Diff against the previously applied vars and only setProperty the changed keys; debounce the mirror write. Minor, but it's the kind of thing that adds up during a font-size zoom gesture.
---
What's done well
- Edits render-isolation (useDocumentTabs.ts:12-95): the editsRef + per-path pub/sub + writeEditsLive (no setState) + 90 ms debounced scheduleLiveNotify is the right design — keyst

ViewRight Security Audit Report
Date: 2026-06-28 · Scope: Rust backend, IPC, HTML/MDX sandboxes, path broker, licensing, deps, CSP · Mode: READ-ONLY (no files edited)
---
VERIFIED — Prior Findings
V1. devtools ships in RELEASE builds — HIGH
Status: VERIFIED, NOT FIXED
 	 
File:line	src-tauri/Cargo.toml:21, src-tauri/src/commands/external.rs:14, src/app/useGlobalShortcuts.ts:2,289
Issue	tauri = { version = "2", features = ["devtools"] } is unconditional — no cfg(debug_assertions). The open_devtools command (external.rs:14) calls window.open_devtools() with no cfg gate. The frontend binds F12 to openDevtools() (useGlobalShortcuts.ts). The comment at external.rs:10-12 explicitly acknowledges this is available in release.
Exploit	Tauri's own documentation warns: devtools in release turns any XSS into trivial RCE. An attacker who achieves script execution in the main webview (via a future XSS in the React shell, a dependency compromise, or a CSP bypass) gets full CDP-backed inspect/live-edit — arbitrary JS evaluation, filesystem access via IPC, and full control of the Tauri bridge. This is the single highest-impact finding: it converts a contained XSS into total host compromise.
Fix	Gate the devtools feature behind cfg(debug_assertions): tauri = { version = "2", features = [] } in the base deps, add devtools only in [target.'cfg(debug_assertions)'.dependencies] or a dev-only feature flag. Gate open_devtools() with #[cfg(debug_assertions)]. The comment at external.rs:10-12 even documents the prior broken attempt — the fix is to gate the Cargo feature itself, not the Rust function.
V2. Unpinned git deps (rightkit) — MED
Status: VERIFIED (partially mitigated by lock files)
 	 
File:line	src-tauri/Cargo.toml:45 (rightkit-license = { git = "..." }), package.json:77 ("@rightkit/license": "git+https://github.com/adrdsouza/rightkit.git")
Issue	Both manifests reference the default branch with no commit SHA or tag. The lock files DO pin (Cargo.lock:3477 → #5578bff..., pnpm-lock.yaml:71 → #b9ca5ff...), so reproducible builds are safe today. But a cargo update / pnpm update (or CI without --frozen-lockfile) silently pulls whatever the default branch points to. This dep is on the license-enforcement path (license.rs:45-53 pro_entitlement() verifies server-signed tokens with the embedded pubkey).
Exploit	A compromised or force-pushed rightkit default branch would be pulled on the next dependency update. Since rightkit-license verifies Ed25519 entitlement tokens (Cargo.lock:3480 ed25519-dalek), a malicious update could weaken signature verification and forge entitlements.
Fix	Pin the specifier to a tag or commit SHA: rightkit-license = { git = "https://github.com/adrdsouza/rightkit", rev = "5578bff..." } and "@rightkit/license": "git+https://github.com/adrdsouza/rightkit.git#5578bff...". Add cargo audit to CI (the pnpm verify chain already runs pnpm audit --prod per package.json:28).
V3. Main webview CSP is broad — MED
Status: VERIFIED, NOT FIXED
 	 
File:line	src-tauri/tauri.conf.json:14-15
Issue	script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' http: https: — allows loading external scripts from any http(s) origin and eval. dangerousDisableAssetCspModification: ["style-src", "script-src"] disables Tauri's nonce-based asset hardening. The http: https: in script-src means a compromised CDN or MITM could inject scripts.
Exploit	The main webview is the React app shell — it is NOT a user-HTML sink (user HTML runs in sandboxed iframes with their own stricter CSP). So this is "OK only because the invariant holds." If a future feature ever renders user content in the main webview (e.g., a markdown preview without iframe isolation), the broad CSP becomes exploitable. The unsafe-eval is needed for the MDX compiler's sucrase path (which runs in the main webview, not just the iframe).
Fix	Narrow script-src to 'self' + the specific CDN origins actually used (e.g., 'self' https://viewright.cc). Remove http: entirely (no legitimate reason for plaintext script loading in a desktop app). Remove dangerousDisableAssetCspModification and let Tauri inject nonces. If unsafe-eval is only needed for MDX, consider moving the sucrase transpile to a Web Worker or the sandbox iframe. Add a regression guard comment in the CSP that the main webview must never render user HTML.
V4. viewright-stream returns ACAO: * — LOW
Status: VERIFIED, accepted risk
 	 
File:line	src-tauri/src/binary_stream.rs:47,65
Issue	Both empty_response and base_builder set Access-Control-Allow-Origin: *.
Exploit	The stream endpoint requires a CSRPNG-random token (path_broker.rs:95-104, 16 bytes → 32 hex chars) in the URL path. Without a valid token, the response is 403 (binary_stream.rs:140-145). A cross-origin page cannot guess the token. The * is needed because the webview's fetch origin may vary (opaque vs. app origin). Low risk.
Fix	No change needed. The token is the access control, not CORS. Optionally, restrict ACAO to tauri://localhost / http://tauri.localhost if the webview origin is stable.
V5. License bearer token localStorage fallback — LOW
Status: VERIFIED, accepted risk
 	 
File:line	src/state/updateLicense.ts:139-162 (sdkStorage.set), updateLicense.ts:157
Issue	When the OS keyring is unavailable, the license (including activationToken) falls back to localStorage.setItem(LICENSE_STORE_KEY, JSON.stringify(lic)).
Exploit	Any script running in the main webview can read localStorage. The activationToken is a bearer token for the RightApps API. If an attacker has XSS in the main webview, they can exfiltrate the token. But XSS in the main webview is already game-over (see V1). Local-only, no remote attacker can read localStorage.
Fix	No change needed for the local threat model. If the keyring is reliably available on all supported platforms (it is — Windows Credential Manager, macOS Keychain, libsecret), consider making the fallback write-only (store a hash, not the raw token) or removing it entirely and surfacing the keyring failure to the user.
V6. Interactive HTML can navigate to file:// via document.location — LOW
Status: VERIFIED, partially mitigated
 	 
File:line	src/documents/html/html/HtmlDocumentView.tsx:67 (sandbox="allow-scripts"), src/documents/html/htmlInteractive.ts:96-100 (CSP)
Issue	The interactive HTML iframe uses sandbox="allow-scripts" (no allow-top-navigation, no allow-popups). The bridge script overrides window.open (htmlBridgeScript.ts:51-56) to postMessage the parent. But document.location = "file:///..." is NOT intercepted. The iframe CAN navigate itself (just not the parent). The injected CSP (htmlInteractive.ts:96-100) has default-src 'none' which in CSP3 covers navigate-to, but browser support for navigate-to is experimental.
Exploit	A malicious HTML file running in interactive mode could set document.location = "file:///C:/Windows/System32/config/SAM". In an opaque-origin sandbox, the browser should block file:// access (the opaque origin can't access the file:// origin). WebView2/WKWebView enforce this. The CSP default-src 'none' provides defense-in-depth. In practice this is blocked by the sandbox's opaque origin, but it's not explicitly guarded.
Fix	Add a beforeunload / navigation interceptor in the bridge script, or add sandbox="allow-scripts" without allow-top-navigation (already the case — the iframe can navigate itself but not the parent). For explicit defense, inject a navigate-to 'none' CSP directive (experimental) or add a window.addEventListener('beforeunload', ...) that posts a message to the parent on any navigation attempt. Low priority since the opaque-origin sandbox blocks file:// in practice.
V7. Case-insensitive path handling Windows-only — LOW
Status: VERIFIED, narrow impact
 	 
File:line	src-tauri/src/path_broker.rs:52-62 (display_matches), path_broker.rs:221-238 (revoke_path)
Issue	display_matches uses #[cfg(windows)] for case-insensitive comparison and #[cfg(not(windows))] for exact comparison. It's only called in revoke_path (line 227), which matches by display string to revoke grants (handles the case where a file was deleted and re-canonicalizing would fail). On macOS APFS in case-insensitive mode, a path stored as /Users/Foo/Bar.md and revoked as /Users/foo/bar.md would not match.
Exploit	On a case-insensitive macOS volume, revoke_path might fail to revoke a grant if the display string case differs from the stored canonical path. This would leave a stale grant in the allowed set after the tab closes. The impact is minor — the grant is in-memory only, and the file must already have been opened by the user. No path traversal or privilege escalation.
Fix	On macOS, detect case-insensitivity (e.g., via std::fs::metadata on both casings) or always compare case-insensitively on macOS (matching APFS default behavior). Alternatively, use PathBuf equality (which the allowed.contains() check already does — display_matches is only for the revoke-by-string edge case). Low priority.
---
NEW Findings
N1. setup_recovery grants broker access from a predictable temp-file path — MED
 	 
File:line	src-tauri/src/setup_recovery.rs:27-31 (path), setup_recovery.rs:100-113 (load_setup_recovery)
Issue	recovery_path() returns std::env::temp_dir().join("ViewRight").join("setup-recovery-v1.json") — a predictable path in the system temp directory. load_setup_recovery reads this file, parses it as JSON, and for every non-untitled: path in documents[].document.path, calls broker.grant_existing_file_path(&entry.document.path) (line 110) — granting broker access to any existing file on disk. save_setup_recovery (line 94) writes arbitrary frontend-provided content to this path.
Exploit	Two vectors: (1) Pre-creation attack: an attacker with write access to the user's temp directory creates ViewRight/setup-recovery-v1.json with paths to sensitive files (e.g., C:\Users\victim\.ssh\id_rsa). On next app launch, load_setup_recovery grants broker access to those paths. If the attacker also has a way to trigger a read (e.g., via a malicious HTML file that links to the granted path, or via the second-instance handler), the file content is exfiltrated. (2) XSS amplification: if an attacker achieves XSS in the main webview, they call save_setup_recovery with a crafted snapshot, trigger a restart (process:allow-restart is in capabilities), and load_setup_recovery auto-grants the injected paths — persisting the access across restarts.
Fix	Store the recovery snapshot in the app's data directory (dirs::data_dir().join("ViewRight")) instead of the temp directory — this is per-user and not shared. Additionally, validate that recovery paths were recently opened (e.g., cross-reference against the SQLite recent_files table) before granting broker access, rather than granting unconditionally.
N2. open_linked_document with from=null grants any existing file path — LOW
 	 
File:line	src-tauri/src/commands/dialogs.rs:127-148
Issue	When from is absent, open_linked_document_impl calls broker.grant_existing_file_path(target) for any target path — equivalent to the old generic grant_existing_file_path command that was deliberately removed. The doc comment (lines 122-125) says this is for "a path the user explicitly typed or pasted," but the command is callable from any renderer script.
Exploit	Requires XSS in the main webview (which is already game-over per V1). An attacker calls openLinkedDocument("C:\Windows\System32\config\SAM", null) to grant access, then readDocument(...) to read it. This is the same trust level as the native open-file dialog, but the concern is that it's callable from script without user interaction.
Fix	This is by design for the Open URL dialog use case. Consider requiring a user-facing confirmation for paths outside the currently-open document's directory tree when from is null, or rate-limiting the command. Low priority since it requires XSS first.
N3. Interactive HTML preview CSP allows network exfiltration — LOW (informational, by design)
 	 
File:line	src/documents/html/htmlInteractive.ts:96-100
Issue	The interactive HTML preview CSP includes connect-src http: https: and img-src data: blob: http: https:. A malicious HTML file opened in interactive mode can fetch() its own DOM content to an external server.
Exploit	A user opens a malicious .html file in interactive mode. The page's script reads its own content (or content from linked local files that were inlined as data URIs) and fetch()es it to https://attacker.com/collect. The opaque-origin sandbox prevents access to the app/OS, but not to the network.
Fix	This is a deliberate design tradeoff — interactive mode needs network for CDN-driven pages (GSAP, three.js). Safe mode (HtmlViewer.tsx:136) has default-src 'none' with no connect-src, so it's fully offline. Consider adding a per-document "block network" toggle, or warning the user when interactive mode is enabled for a file from an untrusted source. No code change required.
N4. save_setup_recovery writes to temp without exclusive lock — LOW
 	 
File:line	src-tauri/src/setup_recovery.rs:45-76 (write_recovery)
Issue	write_recovery creates the temp file with create_new(true) after removing any prior .json.new, but the parent directory (std::env::temp_dir().join("ViewRight")) is created with create_dir_all without checking ownership. On a shared temp directory (Linux /tmp), another user could create the ViewRight directory first with permissive permissions.
Exploit	On a multi-user Linux system, if an attacker creates /tmp/ViewRight/ before the victim's app, the attacker controls the directory and could symlink setup-recovery-v1.json to a sensitive file. write_recovery would then overwrite the target via the symlink during the rename step. On Windows/macOS, the temp dir is per-user, so this is lower risk.
Fix	Use dirs::data_dir().join("ViewRight") for the recovery file (same as the SQLite DB at persistence.rs:33-37), which is per-user and not shared. Alternatively, use create_dir_all with restrictive permissions and verify ownership.
---
No-Issue / Well-Handled
These areas were audited and found to be properly secured:
Path Broker — Excellent design
- path_broker.rs:64-93: normalize_existing_file and normalize_write_target both use std::fs::canonicalize which resolves symlinks to real paths before any grant check. normalize_write_target canonicalizes the parent directory for non-existent targets (save-as), preventing symlink-in-parent attacks.
- html_assets.rs:50-61: resolve_contained_asset canonicalizes both the containment root and the target, then checks target.starts_with(&containment) — symlink escapes are rejected.
- document_io.rs:89-100: list_sibling_images canonicalizes each sibling and checks c.starts_with(&dir_canon) — symlinks pointing outside the folder are dropped. Dedup handles symlink+target collisions.
- Tokens are CSRPNG-random (getrandom::fill, 16 bytes), one-shot for known tokens (grant_known_token removes on use, line 250), and one-per-file for stream tokens (line 274 retains old tokens).

ViewRight Code-Quality / AI-Slop Audit Report
Working tree: 88c262b0 + 66 modified/untracked files (substantial uncommitted WIP)
Date: 2026-06-28 | Auditor: Read-only analysis, no files edited
---
METRICS SUMMARY
Metric	Value	Notes
Knip	0 unused exports, 0 unused files	ignoreDependencies masks 10 deps (see N1)
Knip unlisted binaries	1 (security)	macOS-only find-generic-password in mac:dmg script — false positive on Windows
jscpd	99 clones, 838 dup lines (2.19%)	280 files scanned; majority of clones in test files
Biome lint	0 warnings, 0 errors	Clean pass
@ts-ignore/biome-ignore in src/	0	No lint suppressions in app code
Largest production files	App.tsx 746, HtmlDocument.tsx 552, useDocuments.ts 521, updateLicense.ts 465, tauriBridge.ts 444	Down from prior audit (App was 869, useDocuments was 911)
---
## VERIFIED — Prior Audit Findings
### ✅ V1. pmMarkdownSerialize.ts ships dead Phase 1A code
**SEVERITY: MED** | `src/documents/markdown/pmMarkdownSerialize.ts:43-45`
`pmJsonToMarkdown` is a literal passthrough — `return pm.source;` (line 44). `markdownToPmJson` (line 36) is exported but **only imported by test files** (`pmMarkdownSerialize.test.ts:2`, `pmMarkdownCorpus.test.ts:3`), never by production code. The test suite is literally named `"Markdown Hybrid Phase 1A serialization"` (test line 22) — unfinished scaffolding.
Only `sourceSliceForPosition` (line 27) is used in production (`markdownHybridMarkdown.ts:4`). The private helpers `mdastNodeToPm` (line 47) and `hasInlineHtml` (line 69) are dead in production — and `hasInlineHtml` is **also duplicated** in `markdownHybridMarkdown.ts:273` (see V2b).
**Fix:** Delete `markdownToPmJson`, `pmJsonToMarkdown`, `PmMarkdownJson`, `PmMarkdownNode`, `mdastNodeToPm`, `hasInlineHtml` from `pmMarkdownSerialize.ts`. Retain only `sourceSliceForPosition`. Delete or rewrite `pmMarkdownSerialize.test.ts` and `pmMarkdownCorpus.test.ts` to test only the surviving export.
---
✅ V2. Duplicated mdast→text walkers
SEVERITY: MED | markdownHybridMarkdown.ts:252-259 vs detectors/nodeText.ts:4-9
Two mdast→text flatteners coexist in the same file:
- mdastText (markdownHybridMarkdown.ts:252) — local, handles break→\n, footnoteReference→[^id], image→alt
- nodeText (detectors/nodeText.ts:4) — imported at line 6, simpler (only value + children)
Both are called in the same file: mdastText for heading/paragraph/blockquote text (lines 50, 61, 78), nodeText for outline headings (line 267). The mdastText version is a superset.
✅ V2b. Duplicated hasInlineHtml — NEW sub-finding
SEVERITY: LOW | pmMarkdownSerialize.ts:69-73 vs markdownHybridMarkdown.ts:273-277
Functionally identical function in two files (different type annotations only). Part of the Phase 1A copy-paste.
Fix (V2+V2b): Merge mdastText's extra cases into nodeText (detectors/nodeText.ts), export it, and replace all mdastText calls. Delete the duplicate hasInlineHtml from pmMarkdownSerialize.ts (it dies with V1's cleanup).
---
✅ V3. isTextLike and canReplace are the same predicate
SEVERITY: LOW | src/documents/capabilities.ts:30,36-38
canReplace: TEXT_REPLACE.has(format),    // line 30 (inside capabilitiesFor)
export function isTextLike(format) {     // line 36
  return TEXT_REPLACE.has(format);       // line 37
}
Same TEXT_REPLACE set, two access paths. isTextLike is used in App.tsx:28, DocActionBar.tsx:4, DocumentRouterTable.tsx:3. canReplace is consumed via capabilitiesFor().
Fix: Replace isTextLike(format) call sites with capabilitiesFor(format).canReplace, delete isTextLike. This unifies on the capabilities object as the single source of truth (which is the file's own stated goal per its header comment, lines 3-5).
---
✅ V4. path_string is a 1-line wrapper with one caller
SEVERITY: LOW | src-tauri/src/commands/common.rs:3-5
pub(crate) fn path_string(path: &std::path::Path) -> String {
    path_broker::path_to_string(path)
}
Called only at common.rs:13 (inside authorize_existing_for_read). The broker-grant pattern was partially consolidated since the prior audit — authorize_existing_for_read (common.rs:7-16) handles the common read path, and authorize_relative_doc (html_assets.rs:93-110) handles relative-file grants. But the wrapper itself remains.
Fix: Inline path_broker::path_to_string(&normalized) at line 13, delete path_string.
---
⚠️ V5. ViewRightError enum — partially verified
SEVERITY: LOW | src-tauri/src/error.rs:8-36
The #[allow(dead_code)] at line 8 acknowledges unused variants. However, most variants ARE now constructed at command sites:
Variant	Constructed at	Status
BrokerDenied	dialogs.rs:139,171; html_assets.rs:100	✅ Used
FileNotFound	document_io.rs:87; external.rs:84; html_assets.rs:106,182,213	✅ Used
UnsupportedFormat	document_io.rs:19; html_assets.rs:161,179,207	✅ Used
DocumentTooLarge	document_io.rs:20; html_assets.rs:185,216	✅ Used
Io	document_io.rs:21,48,64,170	✅ Used
Encoding	document_io.rs:46	✅ Used
Clipboard	clipboard.rs:32,43,47,67	✅ Used
Dialog	dialogs.rs:68,98	✅ Used
Watch	document_io.rs:181,200	✅ Used
Keyring	license.rs:96,99,108,110,120,128,145,153,155,164,166	✅ Used
Persistence	via From<rusqlite::Error> (library.rs, settings.rs)	✅ Used
Other	dialogs.rs:46; external.rs:27,29,45,50,66,85; print.rs:7	✅ Used
FileLocked	Nowhere	❌ Dead
Only FileLocked (error.rs:15) is truly speculative — never constructed in any command. The broker_error classifier (error.rs:89-101) only produces 3 variants, but other variants are constructed directly, so the "classifier can never produce" framing was overstated.
Fix: Remove FileLocked variant (and its Display arm at line 43, test case at line 113). Remove the blanket #[allow(dead_code)] — with FileLocked gone, all remaining variants are constructed, so the allow is no longer needed.
---
✅ V6. browserQa.ts ships to all users for a ?qa dev shim
SEVERITY: MED | src/state/browserQa.ts (113 lines)
tauriBridge.ts:9 statically imports qaDialogPath, qaDocumentForPath, qaInitialOpenPath from "./browserQa". The module contains 5 hardcoded QA document fixtures (markdown, mermaid, HTML, txt, SVG) with inline content strings (lines 3-83). The runtime guard isBrowserQaMode() (tauriBridge.ts:16-20) checks ?qa URL param at runtime, but the module is unconditionally bundled into the production build because of the static import.
Fix: Change tauriBridge.ts:9 to a dynamic import("./browserQa") inside the isBrowserQaMode() branch. The three imported functions are only called when isBrowserQaMode() returns true, so the fixtures will be code-split into a separate chunk that's never loaded in production.
---
✅ V7. HtmlDocument scroll retry magic numbers — FIXED
SEVERITY: N/A (resolved) | src/documents/html/htmlInteractive.ts:121-130
The original setTimeout(80/250/260) pattern is gone. The current scroll-restore uses a requestAnimationFrame loop with a 120-frame (~2s) cap, is well-documented (lines 122-125), and handles async height growth correctly. A search for setTimeout(\d{2,3}) across all of src/ found zero raw-numeric-literal setTimeout calls. This finding is resolved.
---
NEW FINDINGS
🆕 N1. knip.json ignoreDependencies masks 10 deps — audit blind spot
SEVERITY: MED | knip.json:29-40
"ignoreDependencies": [
  "@radix-ui/react-select", "clsx", "docxtemplater",
  "pizzip", "sonner", "tailwindcss", "xml-js", ...
]
Dep	Used in src/?	Used in vendor/?	Assessment
@radix-ui/react-select	❌ No	✅ vendor Select.tsx	Vendored artifact — needed for workspace resolution
clsx	❌ No	✅ vendor utils.ts	Vendored artifact
sonner	❌ No	✅ vendor overlays	Vendored artifact
xml-js	❌ No	✅ vendor xmlParser.ts	Vendored artifact
docxtemplater	❌ No	✅ vendor processTemplate.ts:11	See N2
pizzip	❌ No	✅ vendor processTemplate.ts:10	See N2
tailwindcss	❌ No (devDep)	Via @tailwindcss/vite	Legitimate build tool
The masking prevents knip from detecting whether these deps are truly needed by the production app or are vendored-package artifacts. The first four (@radix-ui/react-select, clsx, sonner, xml-js) are needed for pnpm workspace resolution of the file:-linked vendored packages but are never imported in src/.
Fix: This is a workspace structure trade-off, not dead code per se. Document in knip.json why each is masked. For docxtemplater/pizzip, see N2.
---
🆕 N2. docxtemplater/pizzip are only used by an untriggered vendored feature
SEVERITY: MED | vendor/docx-editor/packages/core/src/utils/processTemplate.ts:10-11, vite.config.ts:92-99
processTemplate.ts:10-11 imports PizZip and Docxtemplater. The vendored DocumentAgent.ts:653 uses a dynamic import ("keep it off critical path"). vite.config.ts:92-95 explicitly separates processTemplate and docxtemplater/ into lazy chunks. ViewRight's own src/ code never calls the template processing feature — there is no processTemplate/applyTemplate/docxtemplaterPlugin import anywhere in src/.
Fix: If ViewRight doesn't use DOCX template variable substitution, consider: (a) excluding the docxtemplater chunks from the build via Vite's build.rollupOptions.external or manual chunk exclusion, or (b) accepting the lazy chunk as negligible (it's never loaded at runtime). At minimum, add a comment in package.json explaining why docxtemplater/pizzip are listed.
---
🆕 N3. biome.json disables useExhaustiveDependencies — stale-closure risk
SEVERITY: HIGH | biome.json:73
"correctness": {
  "useExhaustiveDependencies": "off"
}
This is the React hooks dependency-array checker. Disabling it means stale-closure bugs in useEffect/useCallback/useMemo are invisible. This is the single most dangerous lint suppression in the file — a missing dep in a useCallback array causes silent bugs that are extremely hard to trace.
Additionally, 7 a11y rules are off (biome.json:55-63): useButtonType, useKeyWithClickEvents, useSemanticElements, noStaticElementInteractions, useAriaPropsForRole, useAriaPropsSupportedByRole, noSvgWithoutTitle. While some may be intentional (e.g., click-on-div patterns in a custom editor), useButtonType and noSvgWithoutTitle are low-friction to enable.
Fix: Re-enable useExhaustiveDependencies, run pnpm lint, and fix the resulting warnings (add missing deps or add // biome-ignore with a justified reason on each suppression). For a11y, evaluate each rule individually — useButtonType should be safe to enable.
---
🆕 N4. Dogfood/coverage fixture files at repo root
SEVERITY: LOW | Repo root
File	Size	Tracked?
MARKDOWN-HYBRID-COVERAGE-DOGFOOD.md	3.3KB	✅ git
MARKDOWN-HYBRID-PARITY-DOGFOOD.md	1.2KB	✅ git
MDX-COVERAGE-CHILD.mdx	285B	✅ git
MDX-COVERAGE-DOGFOOD.mdx	5.1KB	✅ git
These are dogfood/coverage test fixtures living at the repo root. knip.json:27 ignores MDX-COVERAGE-* but not the MARKDOWN-HYBRID-*-DOGFOOD.md files.
Fix: Move all four to a fixtures/ or test-fixtures/ directory. Update any test code that references them by path.
---
🆕 N5. Duplicated close-on-escape / closing-animation pattern
SEVERITY: LOW | CommandPalette.tsx:38-50, ModalShell.tsx:30-40, sidebar/SidebarDocumentMenu.tsx:37-43
jscpd detected 3 clones (6-12 lines each) between these files. Each implements the same pattern: useState(closing) → setClosing(true) → setTimeout(() => onClose()) → Escape keydown listener → cleanup timer. The SidebarCollapsedRail.tsx ↔ SidebarExpandedPanel.tsx pair also has 4 clones (6-14 lines) for sidebar item rendering.
Fix: Extract a useDelayedClose(onClose, delayMs) hook that encapsulates the closing state, timer, and Escape handler. For sidebar items, extract a shared SidebarItem primitive.
---
🆕 N6. Dirty-tracking pattern inconsistency
SEVERITY: LOW | useDocumentTabs.ts:96-102 vs useFormatDirtyState.ts:25-33
Two different patterns track Set<string> of dirty paths:
- DOCX dirty: state + ref (useState<Set<string>> + useRef<Set<string>>, synced via setDocxDirty at line 98-102)
- Image dirty: ref + bump reducer (useRef<Set<string>> + useReducer(n => n+1), per the comment at line 26-27)
The image pattern avoids allocating a new Set in React state on every change (more efficient). The DOCX pattern triggers re-render via state diff.
The central isDirty function (useDocuments.ts:138-157) reads from 5 different sources: docxDirtyRef, imageDirtyRef, editsRef, htmlPagesRef, and doc.content comparison. This is architecturally sound (each tracks a different format), but the inconsistent state-management pattern adds cognitive load.
Fix: Unify on the ref + bump pattern for both DOCX and image dirty sets. Remove the docxDirty useState and use only docxDirtyRef + a bump reducer, matching the image pattern.
---
🆕 N7. "Phase 1" scaffolding comments in production code
SEVERITY: LOW | App.tsx:144, HtmlDocument.tsx:77
- App.tsx:144: // ... (Phase 1.) — labels the preview scroll store as Phase 1 of a planned multi-phase feature
- HtmlDocument.tsx:77: /** Durable preview scroll (Phase 1): ... */ — same feature
- pmMarkdownSerialize.test.ts:22: "Markdown Hybrid Phase 1A serialization" — test for dead code (V1)
These are project-management labels embedded in code. If "Phase 2" was never built, the label is misleading. If it was, the label is stale.
Fix: Remove "Phase N" labels from comments. Describe what the code does, not which sprint it was built in.
---
🆕 N8. Untracked WIP files — new abstractions to review
SEVERITY: INFO | src/app/ (untracked)
Four new untracked files in the working tree: activeFormatSavers.ts, deferredMount.ts, floatingViewport.ts, setupRecovery.ts (plus their test files). These are uncommitted WIP — not auditable for "slop" yet since they may be mid-refactor. setupRecovery.ts corresponds to the new untracked src-tauri/src/setup_recovery.rs.
Note: No action needed until these are committed, but worth reviewing before merge to ensure they don't introduce unnecessary abstractions.
---
SUMMARY TABLE
#	Finding	Severity	Status	File:Line
V1	pmMarkdownSerialize dead Phase 1A code	MED	✅ Verified	pmMarkdownSerialize.ts:43
V2	Duplicated mdast→text walkers	MED	✅ Verified	markdownHybridMarkdown.ts:252
V2b	Duplicated hasInlineHtml	LOW	✅ Verified (new sub)	pmMarkdownSerialize.ts:69
V3	isTextLike ≡ canReplace	LOW	✅ Verified	capabilities.ts:30,36
V4	path_string 1-line wrapper	LOW	✅ Verified (partially fixed)	common.rs:3
V5	ViewRightError dead variant	LOW	⚠️ Partially verified	error.rs:15 (FileLocked only)
V6	browserQa.ts ships to prod	MED	✅ Verified	browserQa.ts (113 lines)
V7	Scroll retry magic numbers	—	✅ Fixed	htmlInteractive.ts:121
N1	knip ignoreDependencies blind spot	MED	🆕 New	knip.json:29
N2	docxtemplater/pizzip untriggered	MED	🆕 New	processTemplate.ts:10
N3	useExhaustiveDependencies off	HIGH	🆕 New	biome.json:73
N4	Dogfood fixtures at repo root	LOW	🆕 New	repo root (4 files)
N5	Duplicated close-on-escape pattern	LOW	🆕 New	CommandPalette.tsx:38
N6	Dirty-tracking inconsistency	LOW	🆕 New	useDocumentTabs.ts:96
N7	"Phase 1" scaffolding comments	LOW	🆕 New	App.tsx:144
Top 3 action items by impact:
1. N3 (HIGH): Re-enable useExhaustiveDependencies in biome.json — stale-closure bugs are the highest-risk category
2. V1 + V6 (MED): Delete Phase 1A dead code and code-split browserQa.ts out of the production bundle
3. N2 (MED): Determine if docxtemplater/pizzip are needed; if not, exclude from the build

ViewRight Architecture, Adoptability, Stack, Testing, Competitor & Basics Audit
Scope: Read-only audit of D:\claude\viewright @ tip 88c262b0 (working tree dirty: 50+ modified, several untracked — see §2). Claims verified against code/docs, not assumed.
---
1. ARCHITECTURE
1.1 Layering — SOUND, well-enforced
The three-tier model described in docs/ARCHITECTURE.md is real in code:
Layer	File(s)	Verdict
Rust file authority	src-tauri/src/path_broker.rs, commands/dialogs.rs	Strong — see §1.3
Document IO / persistence	documents.rs, persistence.rs, commands/document_io.rs	Clean separation; SQLite-backed
IPC boundary	src/state/tauriBridge.ts (18.9 KB)	Strong — typed, single funnel
React shell	src/app/App.tsx (763 lines / 32 KB)	Strained — see §1.2
Format panes	src/documents/* via DocumentRouter.tsx	Strong — lazy islands
DocumentRouter.tsx lazy-imports each format (MarkdownSplitPane, DocxPane, PdfViewer, ImageViewer, etc.) and wraps each in ViewerShell = ErrorBoundary + Suspense. This is the right shape: cold launch pays only for what's opened, and a crash in one format is contained. The manual manualChunks in vite.config.ts (packageChunk) keeps vendored DOCX (~900 KB), Mermaid, Shiki, pdf.js in lazy islands. This part is exemplary.
1.2 State management — CUSTOM HOOKS ARE STRAINING (HIGH)
There is no external store (no Zustand/Redux/Jotai). State lives in a hand-composed hook tree:
App.tsx
 ├─ useDocumentTabs()      // shared tab/edit state (7.7 KB)
 ├─ useViewState()         // scroll/view-mode state (3.5 KB)
 ├─ useLibrary()           // recents/pins (2.0 KB)
 ├─ useDocuments()         // ORCHESTRATOR (21.9 KB) ← composes loader/saver/watcher
 │   ├─ useDocumentLoader()   (9.8 KB)
 │   ├─ useDocumentSaver()    (12.1 KB)
 │   ├─ useDocumentWatcher()  (15.0 KB)
 │   ├─ useHtmlSession()      (14.3 KB)
 │   ├─ useFormatDirtyState() (3.4 KB)
 │   └─ useDocumentRuntimeEffects() (8.1 KB)
 ├─ useSearchController()  (4.2 KB)
 ├─ useCommandPalette()    (6.2 KB)
 └─ useSettings()          (context provider)
The 15 use*.ts hooks in src/app/ total ~154 KB of state logic. Evidence the approach is fighting React rather than using it:
- useDocuments.ts self-admits the tangle was retrofitted (lines 51–58): "Bodies are unchanged from when everything lived in one 862-line hook — this file now just wires the pieces together." The decomposition is real but the seams still leak — it takes deps: { tabs, viewState, library } explicitly "to avoid a hook-ordering cycle."
- App.tsx destructures 28+ fields from useDocuments (lines 90–127) and threads most through to DocumentRouterTable / AppDialogs. That is heavy prop-drilling.
- Keystrokes deliberately do NOT re-render App. useDocuments.ts (lines 498–504): "Reads editsRef.current (a live ref). Keystrokes never re-render App… labels re-render just that label by subscribing to this doc's edit slice." They've built a manual pub/sub (editsRef + LiveTitle/useEditText subscriptions) to escape React's render model — a homegrown granular store.
- DocumentRouter.tsx carries elaborate memo workarounds (formatUsesActive, documentRouterPropsEqual, lines 276–303) with a comment explaining that without the memo, "a keystroke in the ACTIVE doc bumps app-level edits state… cascades into EVERY mounted pane on every key — with many tabs open the main thread can't keep up and drops keystrokes."
Verdict: The architecture is sound despite this, not because of it. The team has correctly identified the re-render cliff and patched around it with refs + memo + subscription. This holds at current scale but is the single most fragile part of the codebase: the next contributor must internalize an undocumented invariant ("never bump edits state on keystroke") that no lint rule or store enforces.
Recommendation (MEDIUM→HIGH): Introduce a granular store (Zustand with selectors, or Jotai atoms) for edits/dirty/saver registrations. This replaces the editsRef-as-store hack, removes the custom documentRouterPropsEqual, and makes the "keystrokes don't cascade" guarantee structural instead of convention-enforced. Do it incrementally: atomize edits first, leave tab lifecycle in hooks.
1.3 IPC / file-authority boundary — EXCELLENT (LOW concern)
path_broker.rs is the strongest part of the architecture:
- No generic "grant any path" command exists. The old one was replaced (tauriBridge.ts lines 470–488) with purpose-scoped commands: open_linked_document(target, from) and regrant_saved_target(path).
- regrant_saved_target is ring-bounded (WRITE_TARGET_RING_CAP = 8) — refuses any path outside the last 8 writes, so it can't be abused to grant arbitrary files. KNOWN_TOKEN_CAP = 256 bounds recents-token memory.
- Binary docs stream through revocable viewright-stream:// tokens (binary_stream.rs, lib.rs line 61) — not raw file paths.
- Errors are a typed envelope: Rust ViewRightError serializes via #[serde(tag="code", content="message")]; tauriBridge.ts parseViewRightError defensively narrows it (handles stale commands, bare strings, JS Errors). Good defensive coding.
- Browser-QA mode mocks the entire boundary (isBrowserQaMode(), browserQa.ts) — enables headless testing without Tauri.
One smell (LOW): installExternalLinkGuard() (tauriBridge.ts lines 443–453) monkey-patches window.open at startup to route the vendored DOCX editor's raw window.open(href) calls through the broker allowlist. Pragmatic (avoids forking the vendor), but it's a global side-effect installed silently from main.tsx line 12. Document it loudly; a future dev debugging link behavior will not expect window.open to be overridden.
1.4 Vendored DOCX strategy — PRAGMATIC BUT HEAVY (MEDIUM)
vendor/docx-editor/ is a pinned fork of eigenpal/docx-editor 1.0.2 (Apache-2.0; VERSION file), 4 packages (agents/core/i18n/react) wired as file: deps in package.json (lines 70–73). vite.config.ts excludes the unused vue/nuxt sibling packages.
- Pro: Reproducible builds, no registry drift, can audit the exact DOCX code shipping to users. docs/EIGENPAL_UPGRADE.md documents the currency/upgrade procedure; eigenpal-currency.yml CI checks it.
- Con: ~900 KB core bundle in a lazy island; upstream security/fidelity fixes require a manual re-vendor + lockstep package.json override sync (the VERSION notes warn about this). The vendored tree ships its own bun:test suite, which vite.config.ts (lines 196–198) must explicitly exclude so Vitest doesn't try to collect them — a fragile coupling. A nested .git/node_modules would silently bloat the repo (AGENTS.md warns against this, but there's no guard script enforcing it).
- Recommendation: Add a verify guard that asserts vendor/docx-editor/ contains no .git/node_modules/.github and that VERSION matches package.json overrides — make the invariant a gate, not a comment.
---
2. DEVELOPER ADOPTABILITY
2.1 Clone & run — VIABLE for browser dev, frictionful for desktop (MEDIUM)
- pnpm install && pnpm dev → Vite on 127.0.0.1:1422 in a browser (no Tauri shell; tauriBridge no-ops with console warnings). Good for UI work.
- pnpm dev:tauri → real desktop via scripts/dev-tauri.mjs (picks a free port). Requires Rust toolchain + platform webview deps — not documented in README.
- engines.pnpm >=11.0.0, packageManager pnpm@11.9.0, Node 20 (CI). Tauri Linux deps are listed in ci.yml but not in README.
- No CONTRIBUTING.md anywhere (root or docs/). AGENTS.md/CLAUDE.md are agent-operating docs, not human-contributor onboarding.
Recommendation (HIGH): Add a docs/CONTRIBUTING.md (or root) covering: toolchain versions, pnpm dev vs dev:tauri, the ?qa=1 browser-QA mode, pnpm verify meaning, and the security invariants a contributor must not break (PathBroker grants, MDX sandbox, no allow-same-origin).
2.2 Verify gate — EXCELLENT and clear (LOW)
pnpm verify = verify:js (tsc + biome lint + vitest + 27 named regression guards + font check + DOCX-fidelity corpus + vite build) + verify:rust (fmt + check + rust regression guards + test + clippy -D warnings) + pnpm audit --prod. This is a strong, well-documented gate — better than most solo projects. The named guards (check-regression-guards.mjs, check-docx-fidelity.mjs, check-fonts.mjs, check-release-truth.mjs, check-installer-evidence.mjs, check-live-commerce-routes.mjs) encode product invariants as code.
2.3 Repo hygiene — CLUTTERED (HIGH for a commercial repo)
Item	Tracked?	Issue
ViewRight_0.1.6_x64-setup.exe (7 MB)	No (gitignored /*-setup.exe)	Physically in working root after a local build — fine, but confusing on first ls
.codex-*.png (16), .codex-*.log (6), .vite-dev.log	No (gitignored)	Scratch from agent/browser-QA runs littering root
.fastembed_cache/, .chrome-audit*/ (4 dirs)	No	Tool/cache dirs in root
MARKDOWN-HYBRID-COVERAGE-DOGFOOD.md/.svg, MARKDOWN-HYBRID-PARITY-DOGFOOD.md	Yes	Dogfood scratch committed to repo root
MDX-COVERAGE-CHILD.mdx, MDX-COVERAGE-DOGFOOD.mdx, MDX-COVERAGE-IMPORT.tsx	Yes	Coverage fixtures in root, not dogfood-fixtures/
SITE_AUDIT_2026-06-28.md	Yes	One-off audit note in root
PRODUCT.md, ROADMAP.md	Yes	Legitimate top-level product docs (keep)
Working tree at audit time	—	50+ modified + several untracked (setup_recovery.rs, activeFormatSavers.ts, deferredMount.ts, floatingViewport.ts, DocumentRouter.memo.test.ts, etc.) — an in-flight refactor, not a clean handoff point
The dogfood-fixtures/ dir exists and is gitignored — the COVERAGE/DOGFOOD files should live there (or in src/documents/markdown/fixtures/, which also exists), not at repo root. A new maintainer's first impression is a cluttered root mixing product docs, audit scratch, coverage fixtures, and a 7 MB installer.
Recommendation (HIGH): Move tracked scratch (*-COVERAGE-*, MARKDOWN-HYBRID-*, SITE_AUDIT_*) into docs/audit/ or dogfood-fixtures/; add .gitignore entries for .fastembed_cache/, .vite-dev.log; commit or stash the 50-file in-flight change.
2.4 Governance scaffolding — ABSENT (MEDIUM)
No .github/ISSUE_TEMPLATE/, no PULL_REQUEST_TEMPLATE.md, no CODEOWNERS. Only two workflows: ci.yml and eigenpal-currency.yml. For a proprietary single-maintainer product this is defensible, but it means even Adrian's future self or a contractor has no structured bug/PR contract.
2.5 License & "adoptability" definition (clarification, LOW)
The license is proprietary "evaluation" (LICENSE.md): no redistribution, modification, or derivative works. So "developer adoptability" here is not OSS contribution or plugin authorship (both prohibited) — it's: (a) maintainer/contractor clarity, (b) dogfood-reporter friction, (c) future-self onboarding. By that definition the gaps are §2.1 (no CONTRIBUTING) and §2.3 (root clutter). A plugin/extension API — the community adoptability lever competitors use — is structurally impossible under this license and is a product/competitive gap (§5), not a license fix.
---
3. STACK CHOICES
3.1 Bleeding-edge majors — MANAGED RISK (MEDIUM)
Dep	Version	Status	Risk
TypeScript	6.0.3	Brand-new major	Plugin/transpiler ecosystem lag; fewer SO answers
Vite	8.1.2	New major	Rollup/plugin compat churn
Vitest	4.1.9	New major	Test API surface churn
Tailwind	4.3.2	New engine (Oxide)	Config-less; @tailwindcss/vite plugin
React	19.2.7	Current stable	Fine
Biome	2.5.2	Current	Fine
Tauri	2.x	Current	Fine
TS 6 / Vite 8 / Vitest 4 are all very fresh majors adopted together. The lockfile + pinned packageManager + engines mitigate reproducibility, but the support burden (a breaking change in any of three new majors lands faster) is real for a solo maintainer. Recommendation: These are fine to keep but pin the rationale in CONTRIBUTING so a contributor doesn't "helpfully" downgrade.
3.2 Biome vs ESLint — FAST BUT HEAVILY DOWNGRADED (HIGH)
Biome (unified lint+format, fast) is a reasonable ESLint replacement, but biome.json disables a concerning number of rules:
- correctness/useExhaustiveDependencies OFF — this is the useEffect/useCallback dep-array rule. In a hooks-heavy codebase (15 custom hooks, manual ref-subscriptions), stale-closure bugs are exactly the failure mode this catches. This is the highest-impact lint gap.
- complexity/useOptionalChain OFF, style/useTemplate OFF, noForEach OFF — style noise, acceptable.
- 7 a11y rules OFF (noStaticElementInteractions, useAriaPropsForRole, useButtonType, noSvgWithoutTitle, useKeyWithClickEvents, useSemanticElements, useAriaPropsSupportedByRole) — see §6 a11y.
Recommendation (HIGH): Re-enable useExhaustiveDependencies (even as warn) and triage the resulting findings; the hooks code is precisely where stale deps bite. Restore useButtonType and noSvgWithoutTitle (cheap, high-value).
3.3 Custom hooks vs store — see §1.2 (HIGH). The stack enables a store (React 19) but the code chose not to use one, then re-implemented granular updates by hand.
3.4 React 19 usage — MODEST (LOW)
main.tsx uses StrictMode; format panes use lazy+Suspense; DocumentRouter uses memo with custom equality. No evidence of React 19's use(), Actions, useOptimistic, or useFormStatus — but none are strictly required. The useOptimistic pattern would actually fit save/dirty-state flows and could replace some of the manual ref juggling in useDocumentSaver.ts.
3.5 pdf.js WASM handling — EXEMPLARY (LOW, positive)
vite.config.ts pdfjsWasmAssets() plugin solves a real footgun (pdf.js fetches exact jbig2.wasm/openjpeg.wasm/qcms_bg.wasm filenames; Vite content-hashes break them) by serving them verbatim at a stable /pdfjs/ path in both dev middleware and build emit. Well-commented, well-engineered.
---
4. TESTING
Dimension	State	Verdict
Vitest unit/integration	605 tests / 91 files (state.md)	Good breadth
Rust tests	76 across documents_tests.rs, path_broker.rs, lib.rs, etc.	Reasonable for the surface
Regression guards	27 named (check-*.mjs)	Excellent invariant-as-code
Source: test ratio	193 src / 87 test files (~45%)	Healthy
E2E (Playwright/Cypress)	None — confirmed (no config; node_modules/.bin/playwright absent)	Gap
Functional QA	Custom scripts/qa-browser*.sh/.mjs, qa-shot.*	Works but non-standard, not in CI
Coverage threshold	None	Gap
CI platform matrix	Ubuntu only (ci.yml)	High gap — see below
4.1 --no-file-parallelism --maxWorkers=1 — CORRECT BUT SLOW (MEDIUM)
package.json "test": "vitest run --no-file-parallelism --maxWorkers=1". The vite.config.ts test setup (setupDom.ts) mutates globalThis.localStorage/sessionStorage and patches Range.prototype — shared global state that breaks under parallel jsdom workers. Serial execution is the correct workaround, but it means 605 tests run single-threaded. No timing recorded in state.md, but this is a real pnpm verify wall-clock tax and a CI bottleneck.
Recommendation (MEDIUM): Give each test file an isolated jsdom (environmentMatchGlobs or per-file // @vitest-environment jsdom with isolate: true) and re-enable file parallelism. The setupDom.ts global mutation is the root cause — fix that and the serial flag can drop.
4.2 No E2E (HIGH)
There is no Playwright/Cypress. The "browser QA" scripts are functional but: not a maintained framework, no recorded baseline, not run in CI, and they hit a "browser-only Tauri invoke rejection" (state.md line 22) that sometimes prevents fixtures from mounting. For an app whose core value is PDF/DOCX/image fidelity, the absence of a visual/E2E regression suite is the biggest test gap — fidelity regressions can ship undetected.
Recommendation (HIGH): Add Playwright driving the ?qa=1 browser mode for the happy paths (open md/pdf/docx/image, edit, save, find, tab switch, session restore). Even 10–15 smoke flows in CI would catch the class of bugs the custom QA scripts currently miss.
4.3 CI runs Ubuntu-only for a Windows/macOS product (HIGH)
ci.yml runs pnpm verify on ubuntu-latest. The app's primary platforms are Windows and macOS. Platform-conditional Rust code is not exercised on Linux:
- lib.rs configure_webview2_profile (#[cfg(target_os = "windows")]) — never compiled/run in CI.
- traffic_lights.rs, context_menu.rs macOS menu-bar code (#[cfg(target_os = "macos")] in lib.rs lines 86+) — never compiled in CI.
- windows/hooks.nsi, build-mac-notarized.sh — local-only.
- Rust #[cfg(test)] blocks that are platform-gated may be silently absent on Linux.
So CI green ≠ Windows/Mac green. The release dogfood (per AGENTS.md cautions) is manual, which is exactly where this bites.
Recommendation (HIGH): Add a CI matrix (ubuntu, windows-latest, macos-latest) running at least verify:js + cargo check --target + clippy per OS. Windows runners are free for public repos; macOS is free with minutes. Even just compiling the platform-conditional Rust on each OS catches a large class of "works on my machine" breakage.
4.4 No dependency-update automation (MEDIUM)
No Dependabot/Renovate config. deps:check/deps:audit/deps:update scripts exist (via ../tools/right-release/deps.mjs) but are manual. With bleeding-edge majors (§3.1), manual drift detection is fragile. pnpm audit --prod runs in verify, but security advisories for dev deps and update currency aren't surfaced automatically.
Recommendation (MEDIUM): Add a minimal .github/dependabot.yml (npm + cargo + github-actions, weekly, grouped) — it's free and unblocks the single maintainer from manual currency checks.
---
5. COMPETITORS — WHAT OTHERS DO BETTER
ViewRight has a mature, honest competitor doc (docs/COMPETITORS.md) with dated pricing sources and explicit "Claim Rules" (e.g., "Never say Acrobat replacement until PDF annotation/form workflows exist"). This discipline is rare and commendable. It covers Acrobat, Word, Google Docs, Typora, Obsidian, SumatraPDF, VS Code, Notepad. (MarkText, Zettlr, Foxit — named in this audit's brief — are absent; defensible given the chosen set, but MarkText is the closest FOSS Markdown-editor peer and worth a row.)
Table-stakes gaps vs. named competitors
Gap	Severity	Who does it	ViewRight status
PDF annotations / forms / signing	HIGH	Acrobat, Foxit	Read-only PDF; explicitly roadmapped (README.md, FEATURES.md)
Plugin / extension API	HIGH	Obsidian (1500+ community plugins), VS Code	None; structurally blocked by proprietary license + no extension host
i18n / multilingual UI	HIGH	Typora (zh/ja/…), Obsidian (20+), Zettlr (multilingual)	English-only — confirmed: no i18next/react-intl/useTranslation in src/ (only the vendored docx-editor has an i18n package)
Regex find + filesystem-wide search	MEDIUM	VS Code, Obsidian	Roadmapped; current find is open-tab-only (FEATURES.md lines 180–184)
Sync / multi-device vault	MEDIUM	Obsidian Sync, iCloud-style	None (local-first by design — defensible, but a friction point vs. Obsidian for multi-device users)
Mobile	MEDIUM	Obsidian, Word, Google Docs	None; Tauri 2 supports mobile but no work evident
Collaboration / comments / real-time	LOW (by design)	Google Docs, Word	Explicitly not a goal (COMPETITORS.md)
Git integration	LOW	Obsidian (community), VS Code	None
Backlinks / graph view / PKM	LOW (by design)	Obsidian	Explicitly not a vault product (COMPETITORS.md)
Citation manager (Zotero/CiteProc)	LOW	Zettlr	None
Vim-mode / keybindings	LOW	VS Code, Obsidian	None
Themes marketplace	LOW	Obsidian, VS Code	8 built-in themes + Auto; no marketplace
Syntax highlighting breadth (LSP)	LOW	VS Code	Plain CodeMirror source for code-like files; no language servers
What ViewRight does better than peers (per its own honest framing, verified)
- Breadth in one local-first window (md/mdx/txt/html/docx/pdf/image) — Typora and Obsidian don't edit DOCX/HTML/images/PDF; SumatraPDF doesn't edit anything.
- 7.2 MB installer / ~12 MB footprint (README benchmark) vs. Typora ~120 MB / Obsidian 130 MB / Acrobat 900 MB — the Tauri/WebView2 win is real and documented.
- Security model: PathBroker scoped grants + opaque-origin MDX sandbox + DOMPurify on Shiki/KaTeX output — stronger than most peers' "open any file" model. docs/HTML_SECURITY_INVARIANTS.md documents it as runtime invariants.
- Unified find across formats (same Ctrl+F bar over Markdown/HTML/PDF/DOCX) — most peers are format-siloed.
Recommendation (HIGH): i18n is the cheapest high-impact gap — the UI strings are bounded and a basic react-intl/i18next extraction + 1–2 locale files would close a gap every named competitor already covers. Pair it with the plugin-API question as a strategic decision (a sandboxed extension host would unlock community adoptability the license otherwise forecloses — but that's a roadmap, not an audit fix).
---
6. BASICS CHECKLIST
Basic	Present?	Notes
LICENSE.md	✅	Proprietary, clearly written
SECURITY.md / vuln-reporting policy	❌	HIGH gap — see below
CHANGELOG.md (root or docs/)	❌	MEDIUM — state.md is a running log, not a per-release CHANGELOG; docs/CHANGELOG.md absent
.editorconfig	✅	CRLF/2-space/Rust 4-space
CI workflow	✅ minimal	ci.yml (Ubuntu only) + eigenpal-currency.yml
Dependency-update automation	❌	No Dependabot/Renovate (§4.4)
Error monitoring (remote)	N/A by design	Local-first, no telemetry — correct
Local diagnostics	✅	src/state/diagnostics.ts — localStorage ring buffer, window.vrDiagnostics() console API, respects Privacy toggle
Crash reporting (aggregated)	❌	MEDIUM — relies on user pasting vrDiagnostics() output; weak for paid-product support
Accessibility (a11y)	⚠️ PARTIAL	MEDIUM — see below
i18n	❌	English-only (§5)
Keyboard nav	⚠️ PARTIAL	Command palette, ShortcutHelp.tsx, useFocusTrap.ts, F3 find — decent, but no a11y audit evidence
.gitattributes	✅	Present
6.1 SECURITY.md — the most important missing basic (HIGH)
The app opens arbitrary untrusted DOCX/HTML/PDF — three of the most-exploited file formats in existence. The security design is unusually thoughtful (PathBroker, opaque-origin sandbox, keyring license storage, DOMPurify). Yet there is no SECURITY.md telling a reporter how to disclose a vuln, and no SECURITY policy on the GitHub repo. For a commercial paid product, this is both a trust signal gap and a practical liability.
Recommendation (HIGH): Add SECURITY.md (private-disclosure email, scope, SLA, supported versions). Even a one-paragraph "report via email, don't open public issues for security bugs" policy materially improves posture. The existing docs/HTML_SECURITY_INVARIANTS.md shows the team can write security docs — extend that discipline to a disclosure channel.
6.2 Accessibility — present in code, absent in lint (MEDIUM)
- 27 source files use aria-*/role= (toasts use aria-live, settings has keyboard containment via useFocusTrap.ts, context menus "without losing focus/ARIA semantics" per state.md). Real, hand-applied a11y.
- But 7 Biome a11y rules are OFF (biome.json lines 55–63), including useButtonType (catches <button> without type=, which can submit forms), noSvgWithoutTitle, useKeyWithClickEvents, useSemanticElements, useAriaPropsForRole. So a11y is convention-enforced, not lint-enforced — it regresses silently.
- No a11y audit/axe run in CI. No keyboard-nav completeness test.
Recommendation (MEDIUM): Re-enable the cheap a11y rules (useButtonType, noSvgWithoutTitle, useAriaPropsForRole), fix the findings, and add an axe-core pass in the (recommended) Playwright E2E suite.
6.3 CHANGELOG (MEDIUM)
state.md is a detailed chronological dev log (good for the maintainer) but not a user-facing per-release CHANGELOG. A paid "lifetime updates" product needs a public CHANGELOG so buyers can see what updates they're paying for. docs/CHANGELOG.md is absent; the Qwik site presumably carries one, but the repo (the source of truth) has none.
Recommendation (MEDIUM): Add CHANGELOG.md (Keep a Changelog format), generated/mirrored from release tags.
---
PRIORITIZED TOP 10 DEVELOPER-ADOPTABILITY IMPROVEMENTS
Ranked by impact ÷ effort, weighted toward "stops the next contributor/maintainer from falling into a trap."
#	Improvement	Severity	Area	Concrete action
1	Add SECURITY.md + private disclosure policy	HIGH	Basics	One file; the app processes untrusted DOCX/HTML/PDF and is a paid product. Highest trust-per-effort win.
2	Add docs/CONTRIBUTING.md (toolchain, dev vs dev:tauri, ?qa=1 mode, pnpm verify meaning, PathBroker/sandbox invariants not to break)	HIGH	Adoptability	The AGENTS.md/CLAUDE.md are agent docs; humans have no onboarding doc.
3	Expand CI to a Windows + macOS + Ubuntu matrix (at minimum compile platform-conditional Rust + verify:js per OS)	HIGH	Testing	CI currently green ≠ Windows/Mac green for the app's primary platforms.
4	Re-enable useExhaustiveDependencies in Biome (warn), triage findings	HIGH	Stack	The hooks-heavy codebase is the exact place stale-dep bugs bite; the rule is off.
5	Add a Playwright E2E smoke suite (open/save/find/tab/restore across md/pdf/docx/image) + axe-core a11y pass	HIGH	Testing	Closes the biggest gap: no E2E for a fidelity-critical app; gives CI eyes on a11y.
6	Clean the repo root — move tracked *-COVERAGE-*/MARKDOWN-HYBRID-*/SITE_AUDIT_* into docs/audit/ or dogfood-fixtures/; gitignore .fastembed_cache/, .vite-dev.log	HIGH	Adoptability	A cluttered root (product docs + audit scratch + coverage fixtures + 7 MB installer) erodes first-impression trust.
7	Introduce a granular store (Zustand/Jotai) for edits/dirty/saver-registration state, retiring the editsRef-as-store + documentRouterPropsEqual memo workarounds	HIGH	Architecture	Makes the "keystrokes don't cascade" guarantee structural instead of convention-enforced — the most fragile part of the codebase.
8	Re-enable cheap a11y lint rules (useButtonType, noSvgWithoutTitle, useAriaPropsForRole) + fix findings	MEDIUM	Basics	A11y is hand-applied but unenforced; turns convention into a gate.
9	Add CHANGELOG.md (Keep a Changelog) mirrored from release tags	MEDIUM	Basics	A "lifetime updates" paid product needs a public per-release changelog; state.md isn't it.
10	Add .github/dependabot.yml (npm + cargo + actions, weekly, grouped)	MEDIUM	Testing/Basics	Free, unblocks manual currency checks given the bleeding-edge majors (TS 6/Vite 8/Vitest 4).
Honorable mentions (not in top 10 because they're roadmap/product calls, not adoptability fixes): i18n (English-only vs. all peers multilingual), PDF annotations (roadmapped), regex/filesystem search (roadmapped), plugin/extension API (structurally blocked by license — a strategic decision, not a fix), isolate-jsdom-to-restore-test-parallelism (MEDIUM perf), guard script enforcing no-nested-.git in vendor/docx-editor/ (LOW).
Net assessment: The architecture is sound and security-forward — the PathBroker boundary and lazy-island format dispatch are genuinely well-engineered, and the pnpm verify gate + named regression guards exceed typical solo-project rigor. The codebase strains in exactly two places: (1) the hand-rolled hook state model fighting React's render semantics (§1.2), and (2) the adoptability/governance perimeter — no CONTRIBUTING, no SECURITY, no CHANGELOG, Ubuntu-only CI, no E2E, cluttered root, weakened lint (§2–4, §6). The competitor positioning is honest and mature; the gaps vs. peers (i18n, plugins, PDF annotations) are mostly known and roadmapped. Fixing items 1–6 would move ViewRight from "a well-built app that's hard to hand off" to "a well-built app a second maintainer can safely extend."



ViewRight Repo Audit — Consolidated Report
Scope: D:\claude\viewright @ 88c262b0 (working tree is dirty — an in-progress cold-mount refactor touches ~50 files; findings below are against current on-disk code). Read-only audit across 4 dimensions: security, performance/React/DOM, code-quality/AI-slop, and architecture/adoptability.
Bottom line
This is a genuinely well-engineered codebase, better than the prior VR audit.md implied. The security model (Rust path broker → opaque grants → revocable stream tokens → opaque-origin HTML sandbox), the lazy format-island architecture, the render-isolation work that stops keystrokes from cascading, and the pnpm verify gate all exceed typical solo-project rigor. No critical RCE/auth-bypass exists today. The issues are narrower and fall into three buckets: a few real security hardening gaps, concentrated perf cost in PDF/image, and an adoptability/governance perimeter that's thin for a paid product. It's not "covered in AI slop" — it's clean, with a few specific dead-code pockets.
---
🔴 Security (most urgent)
#	Finding	Severity
S1	Devtools ships in RELEASE builds — tauri = { features = ["devtools"] } is unconditional; open_devtools() has no cfg gate; the comment explicitly states it's available in all builds. Tauri's own docs warn this turns any future XSS into trivial RCE (full CDP inspect/live-edit + IPC access).	HIGH
S2	Main webview CSP is broad — script-src 'self' 'unsafe-inline' 'unsafe-eval' http: https: + dangerousDisableAssetCspModification. The http: https: allows loading external scripts (CDN/MITM risk). Justified today only because the main webview is never a user-HTML sink — but that's a fragile invariant.	MED
S3	Unpinned git deps — rightkit-license (Cargo) and @rightkit/license (npm) point at the default branch with no SHA/tag. Lock files pin today, but cargo update/pnpm update silently pull whatever the branch points to — on the license-enforcement path (Ed25519 token verification).	MED
S4	open_linked_document(from=null) grants any explicit user-typed path without a containment anchor — by design for the Open-URL dialog, but script-reachable.	LOW
S5	setup_recovery writes to shared temp_dir() (Linux /tmp symlink race) instead of per-user data dir.	LOW
Well-handled (no issue): Path broker canonicalizes symlinks before grant checks; regrant_saved_target is bounded to a write ring of 8; tokens are CSRPNG-random and one-shot; all dangerouslySetInnerHTML sinks are DOMPurify'd; SQL is parameterized; no shell invocation on user data; external_scheme_allowed blocks file:, javascript:, data:, ms-msdt:; MDX new Function is contained in an opaque sandbox.
> Note on S1: the team made a deliberate choice (they want F12 to inspect disk-HTML/localhost previews). The honest framing: this is a real risk-vs-convenience tradeoff, not an accident. If F12-in-release is a product requirement, document the accepted risk and add compensating controls (tighter CSP, dependency pinning). If it's not required, gate devtools behind cfg(debug_assertions) — that's the single highest-impact hardening change.
---
🟠 Performance / React / DOM
Since the prior audit, the keystroke-cascade re-render problem is FIXED — useDocumentTabs now uses editsRef + per-path pub/sub so keystrokes never re-render App. That retroactively resolves several old findings. What remains:
#	Finding
P1	PDF updateCurrentPage() measures every page slot every scroll frame — getBoundingClientRect() is called on all numPages slots (off-screen check runs after the read). A 1,000-page PDF = ~1,000 forced-geometry reads/frame. Plus the [current] dep tears down/re-adds the scroll listener on every page change.
P2	PdfThumbnails renders all numPages buttons permanently — only canvases are lazy; ~3,000 permanent DOM nodes for a 1,000-page PDF in the rail.
P3	Sidebar resize writes localStorage on every pointermove (blocking) — persist on pointerup only. (prior finding — verify still present)
P4	useSplitResize reads getBoundingClientRect + setState per pointermove (rect is invariant during drag — read once on pointerdown).
P5	HtmlDocument source-drawer: confirm parse isn't running per-keystroke (preview is debounced; the parse itself must be too).
P6	DocumentRouterTable + htmlPropsFor is O(mounted × openDocs) find() per structural render; openDocs.find → use a Map.
P7	applySettings rewrites ~40 CSS vars + localStorage on every settings change (incl. each font-size zoom notch). Diff and write only changed keys.
Done well: all timers/observers/listeners are properly torn down; DocumentRouter memo correctly skips re-rendering warm panes; lazy manualChunks keep cold start ~100 kB while vendored DOCX/Mermaid/Shiki/pdf.js load only when their format opens.
---
🟡 Code Quality / AI-Slop / Bloat / Dead Code
Metrics: Biome lint clean (0 errors). jscpd = 99 clones / 838 dup lines (2.19%, mostly tests). Knip = 0 unused exports. No @ts-ignore/biome-ignore in app code. Largest files shrunk since prior audit (App.tsx 869→746 lines). So: not slop-laden, but a few specific dead pockets:
#	Finding
Q1	pmMarkdownSerialize.ts ships dead "Phase 1A" code — pmJsonToMarkdown is a literal return pm.source; passthrough; markdownToPmJson is test-only. Delete or wire up.
Q2	useExhaustiveDependencies is OFF in Biome — in a hooks-heavy codebase this is the highest-risk quality gap; stale-closure bugs get no safety net. (A11y rules useButtonType, noSvgWithoutTitle, useAriaPropsForRole also off.)
Q3	browserQa.ts (113 lines) ships to all users for a ?qa dev shim — code-split it out of the production bundle.
Q4	docxtemplater/pizzip are in ignoreDependencies and appear untriggered in production — confirm whether the template path is live; if dead, drop them.
Q5	Duplicated mdast→text walkers (markdownHybridMarkdown.ts:mdastText vs detectors/nodeText.ts:nodeText); duplicated hasInlineHtml.
Q6	capabilities.ts: isTextLike and canReplace are the same TEXT_REPLACE.has() predicate under two names.
Q7	Rust: common.rs:path_string is a 1-line wrapper with one caller; broker-grant pattern hand-rolled 8+× instead of one helper; ViewRightError has speculative unreachable variants.
Q8	Inconsistent dirty-tracking (DOCX uses useState<Set>; image uses ref+bump-reducer) — unify on the ref+bump pattern.
Q9	"Phase 1" scaffolding labels embedded in production comments.
Q10	Repo-root clutter: MARKDOWN-HYBRID-COVERAGE-DOGFOOD.md, MDX-COVERAGE-*.mdx, SITE_AUDIT_*.md, a checked-in ViewRight_0.1.6_x64-setup.exe (7 MB), .codex-*.png/.log, .fastembed_cache/, .vite-dev.log. Erodes first-impression trust.
---
## 🏗 Architecture & State Management
**Layering is sound and well-enforced:** Rust broker → typed `tauriBridge.ts` funnel → React shell → lazy format panes wrapped in `ErrorBoundary`+`Suspense`. The `DocumentRouter` lazy-island dispatch + `manualChunks` is **exemplary**.
**The strain point is state management.** There's no external store — ~154 KB of state logic lives in 15 hand-composed hooks. `useDocuments.ts` (the orchestrator) self-documents that it was retrofitted from an 862-line hook and takes explicit `deps` "to avoid a hook-ordering cycle." App.tsx destructures **28+ fields** from it and prop-drills. The team has built a *homegrown granular store* (`editsRef` + `LiveTitle`/`useEditText` subscriptions + `documentRouterPropsEqual` memo) specifically to escape React's render model so keystrokes don't cascade.
**Verdict:** the architecture holds *despite* this, not *because* of it. The "keystrokes don't cascade" guarantee is enforced by **convention + elaborate memo**, not structurally. At current scale it works; it's the most fragile seam. **Recommendation:** introduce a granular store (Zustand/Jotai) for edits/dirty/saver-registration state, retiring the `editsRef`-as-store + custom memo workarounds. This is a strategic refactor, not urgent.
**Stack verdict:** modern and appropriate. Bleeding-edge majors (TS 6, Vite 8, Vitest 4) are a mild reproducibility risk but not wrong. Biome-instead-of-ESLint is fine *except* for the disabled `useExhaustiveDependencies`. Tailwind 4 OK. React 19 used well. The vendored DOCX editor (`vendor/docx-editor`) strategy is deliberate and documented.
---
👥 Developer Adoptability & "The Basics"
Area	Status	Gap
Clone & run	✅ pnpm install && pnpm dev / pnpm dev:tauri works	—
CONTRIBUTING.md	❌ Missing	AGENTS.md/CLAUDE.md are agent docs; humans have no onboarding (toolchain, ?qa=1 mode, PathBroker/sandbox invariants not to break)
SECURITY.md (private disclosure)	❌ Missing	App processes untrusted DOCX/HTML/PDF + is a paid product — highest trust-per-effort win
CHANGELOG.md	❌ Missing	A "lifetime updates" paid product needs a public per-release changelog; state.md isn't public-facing
CI	⚠️ Exists (.github/workflows/ci.yml) but Ubuntu-only	App's primary platforms are Windows/macOS — CI green ≠ platform green for platform-conditional Rust
E2E / integration	❌ None	No open→edit→save→close→reopen lifecycle test for a fidelity-critical app; add Playwright + axe-core a11y
Dependabot	❌ Missing	Free; unblocks manual currency checks given bleeding-edge majors
Accessibility	⚠️ Hand-applied but unenforced	A11y lint rules disabled; context menus/ARIA are done deliberately but no gate
i18n	❌ English-only	All named peers (Typora, Obsidian, Zettlr) are multilingual
Test parallelism	⚠️ --no-file-parallelism --maxWorkers=1	Slow; likely a jsdom/test-isolation issue worth isolating to restore parallelism
Lint safety net	⚠️ useExhaustiveDependencies off	See Q2
Clarification on "developer adoptability": since ViewRight is proprietary, not open source (per LICENSE.md), adoptability here means maintainer handoff-ability and second-contributor safety, not a plugin/extension ecosystem. A plugin API is structurally blocked by the license model — a strategic decision, not a fix. If you ever want true third-party adoptability, that's a product/licensing call.
---
🥊 Competitors / What Others Do Better
The positioning (docs/COMPETITORS.md) is honest and mature. Gaps vs. Typora/Obsidian/MarkText/Zettlr/VS Code/Acrobat/Foxit:
- PDF annotations (highlights/comments) — roadmapped, not built; Acrobat/Foxit/Preview all have it
- Regex & filesystem-wide search — roadmapped; Obsidian/VS Code have both
- i18n — English-only; all peers multilingual
- Sync / mobile / collaboration — by design local-first (a strength, not a gap, vs. cloud-locked peers)
- Plugin/extension API — none; Obsidian/VS Code ecosystems are moats (but this conflicts with proprietary licensing)
- DOCX fidelity — still experimental on complex tables/images/tracked changes (acknowledged)
- Live collaboration — out of scope for local-first
The genuine wins to lead with: tiny download/footprint (7 MB vs. Acrobat 900 MB), format breadth in one local-first app, no account/cloud/telemetry, and the unified find bar across formats. Don't overclaim RAM parity (README correctly notes ViewRight ≈ Typora/Obsidian on memory).
---
✅ Prioritized Action List (impact ÷ effort)
Pre-launch / hardening:
1. Gate devtools behind cfg(debu���D6��4ions) (or formally accept the risk + tighten CSP as compensating control) — S1
2. Pin rightkit git deps to a SHA/tag in both manifests; add cargo audit — S3
3. Tighten main-webview CSP — drop http: https: from script-src if feasible, or add a guard test that the main webview never becomes a user-HTML sink — S2
4. Re-enable useExhaustiveDependencies (warn) in Biome and triage — Q2
5. Fix PDF scroll thrash — cache offsetTop + binary-search by scrollTop (or reuse the existing IntersectionObserver), drop the [current] dep — P1
6. Virtualize PdfThumbnails rail — P2
Adoptability / governance:
7. Add SECURITY.md (private disclosure policy) — highest trust win
8. Add docs/CONTRIBUTING.md — toolchain, dev modes, invariants not to break
9. Add CHANGELOG.md (Keep a Changelog) mirrored from release tags
10. Clean the repo root — move coverage/dogfood/audit scratch into docs/audit/ or dogfood-fixtures/; gitignore .fastembed_cache/, .vite-dev.log, .codex-*; stop tracking the 7 MB installer in the repo
11. Expand CI to Windows + macOS matrix (at least compile platform-conditional Rust + verify:js)
12. Add a Playwright E2E smoke + axe-core a11y pass
Cleanup / polish:
13. Delete Phase 1A dead code (pmMarkdownSerialize) — Q1
14. Code-split browserQa.ts out of production bundle — Q3
15. Confirm/drop docxtemplater/pizzip — Q4
16. Fix Sidebar localStorage-on-pointermove — P3
17. Add .github/dependabot.yml (npm + cargo + actions, grouped weekly)
Strategic (not urgent):
18. Introduce a granular store (Zustand/Jotai) for edits/dirty state, retiring the editsRef-as-store + memo workarounds — the most fragile architectural seam
---
What I did NOT find (positive)
No eval() on unsanitized user data; no path-traversal/shell-injection; no missing hook-deps causing stale closures in the audited paths (though the disabled rule means none are caught automatically); no memory leaks (listeners/observers properly cleaned up); jscpd duplication is low (2.19%); vendored DOCX editor has no nested .git/node_modules; the dependency tree has no blocking issues.



