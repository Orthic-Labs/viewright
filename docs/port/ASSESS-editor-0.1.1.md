# Assessment: @rightkit editor packages 0.1.1 (2026-11-03, read-only)

Method: the five 0.1.1 tarballs (shasums match) read under scratchpad `pkgs011/`; nothing installed or built; dist is compiled JS, so behaviour parity is unproven. Compared with 0.1.0 notes in `ASKS-viewright.md`.

## Cross-cutting findings
- **Pins fixed.** prosemirror-view 1.42.8 and transform 1.12.4 now match package.json. Remaining exact pins also match: model 1.25.12, commands 1.7.2, history 1.5.1, keymap 1.2.3, tables 1.8.5, parse5 8.0.1, pdfjs-dist 6.4.299. Range pins (`^`) are fine. Core needs `@codemirror/view ^6.43.14` (app 6.43.15, ok).
- **Eigenpal.** docx-editor demands `@eigenpal/docx-editor-core` and `-react` exactly 1.9.0 (app: core/i18n 1.9.0, react still `file:./vendor/...`). The package does not ship `@eigenpal/docx-editor-i18n`; the app keeps its own i18n pin.
- **Exports maps hide most modules.** READMEs say every module is importable by subpath, but `exports` lists only: core 59 of 97 modules, docx 7 of 15, html 33 of 56, markdown 28 of 135, workspace 3 (`.`, styles.css, package.json). Deep imports of unlisted paths fail with ERR_PACKAGE_PATH_NOT_EXPORTED; those names must come from the root barrel, and names that collide are unreachable (workspace: `app/useDocuments`, `HtmlDocumentProps`, `sourceEditorTypes`, `sourceFormatting`). `docs/port/migrate-document-core.mjs` rewrites to subpaths and would break on these.
- **Host-facing renames the app must absorb:** `parseViewRightError` to `parseHostError`; `viewrightIsPreferred` to `hostIsPreferred`; QA build switch is `VITE_RIGHTKIT_BROWSER_QA=1`; call `setHostAppName("ViewRight")` before render; workspace needs `configureLegal({ manifest, contract })` at startup (the `@rightkit-host` alias is test-only, which settles the earlier alias question).
- **Core diagnostics:** `configureDiagnostics` (promised for 0.1.1) is absent; `state/diagnostics` still has no host config hook, so the app keeps its own copy (see core).
- **Rust:** `rightkit-document-workspace` crate is not in these tarballs. crates.io lists 0.1.3 (created 2026-11-03); whether it declares `pub mod markdown_index` was not verified (the fetch was blocked).

## @rightkit/document-core 0.1.1
1. Changed: bridge/diagnostics/platform declared the single host copy; renames above; accent "blue" name from `hostAppName()`.
2. Would delete (via root barrel or listed subpaths): `src/state/{tauriBridge,bridgeEvents,errors,motion,recentUrls}`, `src/platform*`, `src/settings/{settings,themes,fonts,sections/*}`, `src/app/{chrome,blockDrafts,BlockDraftContext,deferredMount,documentPrinting,dropCoordination,nativePrintPreview,resourceCensus,shortcutChords,useEditText,useCloseFindOnSurfaceChange}`, shared `src/documents/*` primitives (toolbarPrimitives, PreviewChrome, DocumentToolbarShell/Find, searchUtils, usePreviewFind, splitResizeMath, scopedSelectAll, `pdf/*` listed subpaths).
3. Pins: `@rightkit/*` ranges (license ^0.3.0, logs ^0.1.6, pdf-ui ^0.2.0, platform-ui ^0.4.0, react-shell ^0.7.2, settings-ui ^0.7.0, tauri-shell ^0.1.3, theme ^0.3.1) are met by the app's exact pins; `@tauri-apps/api ^2.12.2` met by 2.12.4; react peer `>=18 <21` met.
4. Blockers: (a) settings lack `markdownReadingWidthPx`, `markdownFontSizePx`, `markdownLineHeight` (1 mention of "markdown" in core settings vs 10 in the app), so the `src/settings/markdownReading.ts` contract (#353) has no home; (b) 42 modules are not subpath-exported (`settings/settingsBackend`, `state/browserQa*`, `pdf/usePdfEditor`, `pdf/pdfBench`, `documents/documentFormats` and others), so these stay in the app or come via the root barrel; (c) `configureDiagnostics` missing; (d) 68-of-106 behaviour diff (ASKS ask 2) not addressed by the changelog. Verdict: pin but blocked.

## @rightkit/markdown-editor 0.1.1 (includes MDX preview)
1. Changed: `markdownReading.css` shipped and imported by `styles.css`, but it reads only `--doc-font/size/leading/fg/measure`. There is no `--md-measure`, `--md-size` or `--md-leading` consumer: #353 per-Markdown width/size/line-spacing overrides are NOT delivered. The cache is a 24 MiB LRU keyed by source with 4 bytes per UTF-16 unit, but it never caches a document over budget (the app's `ByteBoundedLru` always keeps the current revision and sizes by `doc.nodeSize`); a huge document is re-projected on each mount, which weakens #305.
2. Would delete: `src/documents/markdown/**` except `MarkdownSplitPane.tsx` (lives in document-workspace), `projection/byteBoundedLru.ts`; `src/documents/mdx/{MdxPreviewFrame,mdxCompiler,mdxBridgeScript,mdxProtocol,mdxResolver,mdxTheme,useMdxPreviewFind}` (runtime script comes from document-core `documents/mdx/mdxRuntimeScript`). Names: `MarkdownEditor`, `MarkdownCoreProvider`, `MarkdownProtectedBlock`, `MdxPreviewFrame`, `mdxCompiler`, `analyzeMarkdown`, `markdownDocumentActivity`, `markdownTools`, `exportMarkdown` (root barrel for the 111 unlisted modules). The package adds `qaCoreObservation`.
3. Pins: exact prosemirror set above; `mermaid ^12.1.0` (app 12.2.0), `katex ^0.19.0` (0.19.1), `@rightkit/doc-render ^0.2.1` (0.2.1) all met; `remark-parse`, `remark-rehype`, `remark-smartypants` not declared (app deps may become unused).
4. Blockers: `--md-*` consumers and settings fields (#353); cache keeps-current-revision semantics (#305); needs core 0.1.1 settings. Verdict: pin but blocked.

## @rightkit/html-editor 0.1.1
1. Changed: only the view pin (1.42.8) and one comment; no behaviour.
2. Would delete: `src/documents/html/**` except the 4 shell files `HtmlDocument`, `HtmlDocumentLayout`, `HtmlDocumentProps`, `HtmlDocumentSource` (shipped in document-workspace). Names: `HtmlDocumentView`, `HtmlDocumentEdit`, `HtmlDocumentBridge`, `HtmlDocumentChrome`, `HtmlDocumentToolbars`, `HtmlSafeBlockEditor`, `HtmlViewer` (root), `htmlBridgeScript` (root only), all `useHtml*` hooks and `useSiteRootGrant`.
3. Pins: view 1.42.8, model 1.25.12, commands/history/keymap exact, parse5 8.0.1 equal the app; `dompurify ^3.4.17` met. No conflict.
4. Blockers: none in source terms; 25 modules (`htmlBridgeScript`, `htmlMutationEngine`, `HtmlViewer` ...) are reachable only through the root barrel; the 4 shell files need document-workspace; `htmlBridgeScript` and find-with-regex parity still unverified. Verdict: pin now with document-core, and delete `src/documents/html/**` minus the 4 shell files after the barrel imports compile.

## @rightkit/docx-editor 0.1.1
1. Changed: pins (view 1.42.8, transform 1.12.4); `DocxPane` no longer imports the stylesheet (import `@rightkit/docx-editor/styles.css` once); `HostDocxToolbar` confirmed equal to `ViewRightDocxToolbar` (ASKS ask 5 answered). The patch is still only a 79-line file in `patches/`; registering it is "still pending", so against stock eigenpal react 1.9.0 `renderToolbar` is ignored and the built-in toolbar shows.
2. Would delete: `src/documents/docx/*` except `docxSectionRepair.ts`; `vendor/docx-editor` once the patch is applied (pnpm `patchedDependencies` entry for `@eigenpal/docx-editor-react@1.9.0`, app-side, patch path `node_modules/@rightkit/docx-editor/patches/...`). Names: `DocxPane`, `HostDocxToolbar`, `blankDocx`, `docxBudget`, `docxFallback`, `docxFind`, `docxPrint`, `docxToMarkdown`, `eigenpalReact`, `eigenpalTheme`, `menuApi`, `toolbarIcons`, `useDocxCommandBridge`. Only 4 are subpath-exported; the rest only from the root.
3. Pins: eigenpal core/react 1.9.0 exact (react is `file:` in the app, so switch to registry 1.9.0 plus patch); prosemirror pins match; tables `^1.8.5`, dropcursor `^1.8.4` met.
4. Blockers: `docxSectionRepair` (#265, `repairDocxSectionGeometry`) is absent and called at `DocxPane.tsx:261,297`; adopting the package silently drops that fix. Patch must be applied app-side (untested). Verdict: pin but blocked.

## @rightkit/document-workspace 0.1.1
1. Changed: README host contract (configureLegal, setHostAppName, patch requirement, QA env var); view pin 1.42.8; deps now `^0.1.1` of core and all three editors. No code change.
2. Would delete: `src/app/**` shell (App, AppShell, tabs, sidebar, hooks), `src/documents/{DocumentRouter,ImageDocument,capabilities,FileTypeIcon,html shell 4,markdown/MarkdownSplitPane,mdx/MdxSplitPane,txt/*,web/LivePreviewPane}`, `src/settings/{SettingsPanel,AppearanceMenu,sections/*}`, `src/state/{explorer,legal,library,updateLicense}`, styles. Root barrel only (3 export entries).
3. Pins: `prosemirror-view` 1.42.8 and state `^1.4.4` match; `@rightkit/{app-update ^0.4.2, legal ^0.6.3, legal-ui ^0.4.1, onboarding ^0.6.3, media-ui ^0.3.4}` all met; `tailwindcss ^4.3.3`, codemirror ranges met.
4. Blockers: every blocker of core, markdown and docx above (it imports them all, so it moves last); the settings panel will not show the #353 controls; Tailwind content glob for `node_modules/@rightkit/document-workspace/dist/**/*.js`; the app-only `markdownReading.ts` and `docxSectionRepair` have no package home. Verdict: pin but blocked.

## Verdict table
| Package | Call |
|---|---|
| document-core | pin but blocked (settings md fields, configureDiagnostics, exports, behaviour diff) |
| docx-editor | pin but blocked (docxSectionRepair, patch unregistered) |
| markdown-editor | pin but blocked (#353 `--md-*`, #305 oversize caching) |
| html-editor | pin now, delete html/** minus 4 shell files |
| document-workspace | pin but blocked (depends on the four above) |
