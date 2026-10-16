# ViewRight: source-faithful document understanding and retrieval
14 October 2026 · Proposed consumer architecture  
Baseline: `eec08ad9fd3dcc954f4c6d0c775c7f2286f7bb26` on main  
Repository path: `docs/pulse-agent-model-adoption-2026-10-14.md`
Publication branch: `docs/pulse-agent-model-adoption-2026-10-14`

## Decision
Keep ViewRight a view-first document application. Consume shared extraction/retrieval capabilities without embedding a second parser orchestration agent or replacing editable source documents with model-generated text. Add source-linked presentation and explicit escalation for complex documents; evaluate folder-wide search only as a separately scoped feature.

No implementation or model qualification is claimed here. Current source is the baseline; candidate capabilities are externally documented; every extension below is proposed.

## Existing source boundaries
- [ARCHITECTURE](https://github.com/bogusyogi/viewright/blob/eec08ad9fd3dcc954f4c6d0c775c7f2286f7bb26/docs/ARCHITECTURE.md) documents brokered file access, format-specific panes and explicit OCR separate from original-byte preservation.
- [ocr_backend.rs](https://github.com/bogusyogi/viewright/blob/eec08ad9fd3dcc954f4c6d0c775c7f2286f7bb26/src-tauri/src/ocr_backend.rs) already delegates decode/pixel guards/native recognition to rightkit-ocr. macOS uses an isolated worker; ViewRight owns command/UI policy.
- [commands/ocr.rs](https://github.com/bogusyogi/viewright/blob/eec08ad9fd3dcc954f4c6d0c775c7f2286f7bb26/src-tauri/src/commands/ocr.rs) bounds raw encoded page IPC to 32 MiB, uses bounded waits, one recognizer in flight, a shared capability probe and isolated canary interpretation. Preserve these protections.
- Search providers serve the active pane; cross-document search is limited to mounted open tabs. Regex/filesystem-wide search are not built. A proposed document collection index must not be described as existing ViewRight search.
- [lib.rs](https://github.com/bogusyogi/viewright/blob/eec08ad9fd3dcc954f4c6d0c775c7f2286f7bb26/src-tauri/src/lib.rs) embeds rightkit-control for explicitly enabled QA launches. This is not the production CLI. Do not expose QA pasteboard or debug controls to Pulse.
- state.md owns current app evidence; docs/README defines canonical documentation. Existing format editing/rendering acceptance remains binding.

## Candidate use, narrowly
1. Unlimited-OCR: first GPU complex-page challenger, hosted behind shared parsing contracts. It has MIT source/weights, but its name does not establish unlimited input/output. Use page batches, maximum output, bounded runtime and checkpointed results.
2. Youtu-Parsing-Omni: possible later multimodal/layout provider after license/region clearance; its custom terms include an EU limitation. Do not make it a worldwide default.
3. Indra: lightweight CPU clean-print option only after license compatibility clearance. Apache source does not license the weights; the weights include a competitor restriction independent of revenue/funding thresholds.
4. DigUp: adopt explicit folder selection, stable locators, versioned indexes and low-idle-cost lifecycle patterns inside existing shared owners. Do not import its app or create a new watcher/index service.
5. WonderSearch: optional hosted retrieval challenger after privacy/tenant/deletion checks, initially public/synthetic documents. It is a service, not a verified offline engine.
6. Interfaze: reference for text/geometry reconciliation; any specialist provider belongs behind a constrained shared worker. Its full 80-GB-GPU-class bundle is not ViewRight background infrastructure.

Sources: [Unlimited-OCR](https://github.com/baidu/Unlimited-OCR), [weights](https://huggingface.co/baidu/Unlimited-OCR), [Youtu](https://huggingface.co/tencent/Youtu-Parsing-Omni), [Indra license](https://huggingface.co/datalab-to/indra-ocr/blob/d7c839c/LICENSE), [DigUp](https://github.com/ARahim3/DigUp), [WonderSearch](https://wondersearch.ai/), [Interfaze](https://github.com/InterfazeAI/interfaze-1-lite)

## Proposed consumer flow
Open a broker-authorized source → retain its content revision → use trusted text layer when available → offer explicit OCR/complex-layout analysis when needed → submit the authorized artifact through a proposed production typed app contract, reusing shared mechanisms and never QA/dev-control → receive versioned structured results → render source-linked evidence.

RightKit owns reusable schema/provider/provenance mechanisms; ScrapeRight owns acquisition/extraction jobs when invoked; Pulse owns multi-device task routing and approvals. A page-analysis result is not a new command authority. Local daemon and network transport remain separate responsibility boundaries even where current RightKit consolidates them in one crate.

Proposed result semantics:
- Original source identity and hash, extraction revision and parser/model identity
- Page/region/time locators where supported; text blocks and reading order
- Tables/formulas as structured values where supported, never fabricated confidence
- Complete/partial/failed/cancelled state with warnings and omitted ranges
- Native-text/native-OCR/model interpretation distinction
- Local versus remote execution provenance

These describe required semantics, not existing exported type names. Map them to the shared contract chosen by RightKit rather than creating a ViewRight-only protocol.

The UI should show partial coverage and backend degradation, allow page navigation from a hit, and reject highlights when the source revision no longer matches. Human correction creates a user-owned overlay/result revision; it never silently rewrites the original PDF/DOCX. PDF saves, editing trees and rendering remain format-owned.

## Optional folder search seam
A folder-wide feature requires explicit roots and privacy scope. Reuse rightkit-fsindex/rightkit-search mechanisms rather than scanning the entire home folder. Keep current tab Find responsive and independent.

Search hits must carry source revision, stable page/line locator, freshness and match-channel semantics. Lexical exact matches and semantic matches should remain distinguishable. Model/index version changes require a compatible migration or rebuild; never compare incompatible embedding spaces. Delete/revoke must remove future retrieval visibility, including queued work. Cloud-only files and ungranted external volumes should not be downloaded or indexed implicitly.

A hosted provider must not become silent fallback when offline local search misses. Document content upload, account terms and cost need their own authorized workflow.

## Acceptance and rollback
Before any promotion, evaluate native text, scanned pages, multicolumn reading order, tables, rotated/degraded scans, multilingual scripts, blank pages, malformed/oversized inputs and long PDFs. Score exact critical fields, hallucinated text, page coverage, reading order, table cells, geometry alignment and source navigation, not one aggregate OCR score.

Test cancellation after dispatch, worker crash, partial page completion, stale source changes, model missing, incompatible schema, network loss and repeated requests. UI must remain responsive and must distinguish empty content from unavailable/failed recognition. Preserve current isolated macOS canary behavior and encoded/pixel limits.

Retrieval acceptance includes exact-identifier success, judged recall/nDCG, correct locators, no deleted/stale/unauthorized hits, bounded index size and incremental freshness. Measure cold/warm latency, peak memory, battery and idle resource usage on actual Mac/Windows. GPU provider availability on a server is not proof of laptop support.

Rollout: frozen native baseline → bounded public/consented fixtures → shadow extraction with no source writes → opt-in page/collection canary → promotion only for document classes with demonstrated benefit. Keep native path and original documents usable throughout rollback. A remote worker outage must not break ordinary viewing/editing.

## Deliverable boundary
This note proposes a narrow consumer integration. It does not implement a production CLI, parser or search index and does not change pricing, license enforcement or file permissions. Keep the proposed status explicit and link it from docs/README under pending work; current ARCHITECTURE/state.md should continue to state the shipped baseline until implementation and installed qualification exist.


## Dependency manifest checkpoint
[src-tauri/Cargo.toml](https://github.com/bogusyogi/viewright/blob/eec08ad9fd3dcc954f4c6d0c775c7f2286f7bb26/src-tauri/Cargo.toml) pins rightkit-ocr =0.2.1 with native features, rightkit-fs =0.3.4 and rightkit-shell =0.3.0. rightkit-control =0.3.0 is optional behind qa-native/dev-control features; the manifest calls this DEV-only. Snapshot overrides are present. A production document capability therefore needs a real shared app contract, not activation of dev-control.

## Related architecture plans

- [rightkit](https://github.com/Orthic-Labs/rightkit/blob/docs/pulse-agent-model-adoption-2026-10-14/docs/pulse-agent-model-adoption-2026-10-14.md)
- [pulse](https://github.com/Orthic-Labs/pulse/blob/docs/pulse-agent-model-adoption-2026-10-14/docs/pulse-agent-model-adoption-2026-10-14.md)
