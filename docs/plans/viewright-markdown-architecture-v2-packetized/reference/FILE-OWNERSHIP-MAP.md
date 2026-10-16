# File ownership map

| Concern | Sole owner |
|---|---|
| Raw/logical source and line endings | `core/MarkdownTextBuffer.ts` |
| Edit validation/inverse generation | `core/markdownTextEdits.ts` |
| Position mapping | `core/MarkdownChangeMap.ts` |
| Shared history | `core/MarkdownHistory.ts` |
| Document authority | `core/MarkdownDocumentCore.ts` |
| Stable node IDs | `core/MarkdownNodeIdFactory.ts` |
| Source map build | `core/buildMarkdownSourceMap.ts` |
| Source map reconciliation | `core/reconcileMarkdownSourceMap.ts` |
| Ordinary Markdown parser | `parseMarkdown.ts` |
| Heading IDs | `headingSlugs.ts` |
| PM projection build | `projection/MarkdownProjection.ts` |
| PM changed-block patch | `projection/pmSourcePatch.ts` |
| PM synchronization | `projection/pmProjectionSync.ts` |
| PM selection mapping | `projection/pmSelectionBridge.ts` |
| CM source adapter | `core/MarkdownSourceAdapter.ts` |
| Pure analysis/issues | `analysis/analyzeMarkdown.ts` |
| Async validators | `analysis/validateMarkdown.ts` |
| Local URL classification | `analysis/markdownUrls.ts` |
| Brokered reference inspection | Rust `markdown_resources.rs` + `analysis/inspectMarkdown.ts` |
| Asset persistence/rollback | Rust asset commands + frontend asset transaction helper |
| Smart paste and HTML clipboard conversion | `assets/smartPaste.ts` |
| Link session index | `references/sessionIndex.ts` |
| YAML preservation | `properties/frontmatterDocument.ts` |
| Outline model and active tracking | `properties/markdownOutline.ts` + `properties/useMarkdownOutline.ts` |
| Protected draft protocol | `blockEditing/blockDraft.ts` |
| Protected-block host and replacement | `blockEditing/ProtectedBlockHost.tsx` + editor components |
| Hybrid Markdown serialization | `projection/pmFromMarkdown.ts`, `projection/pmToMarkdown.ts` (`markdownHybridMarkdown.ts` removed in `e537aaff`) |
| Table editor | `blockEditing/table/MarkdownTableEditor.tsx` |
| Code fence editor | `blockEditing/code/MarkdownRawFenceEditor.tsx` |
| Math editor | `blockEditing/math/MarkdownMathBlockEditor.tsx` |
| Mermaid editor | `blockEditing/mermaid/MarkdownMermaidEditor.tsx` |
| Task toggle | `MarkdownProtectedBlock.tsx` |
| Semantic editors | `blockEditing/semantic/MarkdownSemanticEditors.tsx` |
| Footnote rendering | `footnotes.ts` |
| Semantic detection | existing `detectors/` |
| Safe HTML policy | `safeHtml/MarkdownSafeHtml.tsx` |
| Canonical rendering | `MarkdownDocumentBody` + existing renderer/components |
| Export waiting | `export/MarkdownRenderTracker.tsx` |
| Export DOM transform | `export/exportSnapshotDom.ts` |
| Standalone HTML shell | `export/markdownStandaloneHtml.ts` |
| Snapshot text export | `export/exportMarkdown.ts` |
| App HTML/plain-text export | `exportMarkdown.ts` |
| Frontend filesystem bridge | `state/tauriBridge.ts` |
| Persistence/save/recovery mirror | existing `useDocumentTabs.editsRef` |

When code appears in another owner, refactor it to call this owner. Do not maintain two implementations.

---
