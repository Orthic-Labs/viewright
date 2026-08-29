# PDF Editor — Dispatch Plan

Updated: 2026-08-29
Status: execution sequencing for [PDF Editor — Current Implementation Contract](PDF-EDITOR-NOW.md)

The contract document defines *what* is built. This document defines *who builds it, in what
order*. Every lane brief below binds to contract sections; a lane agent reads the contract, not
this file alone.

## Rules

1. **Dispatches are strictly sequential.** Dispatch B starts only after Dispatch A's gate passes.
2. **Lanes within a dispatch are fully parallel.** Lanes are file-disjoint by construction, so all
   agents work in the primary checkout — no branches, no worktrees.
3. **One agent owns each file end to end.** The owning lane makes every planned change to its
   files — creation, rewrite, and removal of dead exports — in one pass. No file appears in two
   lanes. Test files belong to the lane that owns their module.
4. **Registry files & deletions belong to the integration owner (Legion).** `src-tauri/src/commands.rs`
   and `src-tauri/src/lib.rs` are pure wiring registries: Legion adds module declarations at each
   dispatch merge and performs command registration and file deletions at the Dispatch D merge.
   This keeps them single-owner without serializing every Rust lane behind them.
5. **One integration owner.** The orchestrating agent — "Legion" throughout this document; a
   dedicated orchestrator session assumes every Legion duty named here — merges lane output, runs
   the dispatch gate, and makes one commit per dispatch. Worker output is untrusted until verified
   in the primary checkout.
6. **Defects route back to the owning lane's scope.** A bug found in a later dispatch is fixed
   under the same file ownership (the owning agent re-dispatched, or Legion ambient for small
   mechanical repairs) — never by a different lane quietly editing the file.
7. **Gate honesty.** Gates A–C run `cargo test` plus focused vitest suites for changed modules.
   The **full** `pnpm typecheck` / `pnpm verify` first goes green at the Dispatch D gate: component
   prop contracts intentionally change in B before PdfViewer consumes them in D. This is declared,
   bounded staleness — not a false clean.
8. **Lane agents never execute.** Sub-agents author code & test files only: no cargo, pnpm, node,
   build, or verification command runs inside a lane. All execution — dispatch gates, cargo work
   (through RightKit per `docs/rules/rightkit.md`), pnpm suites, dev-run smoke — is reserved for
   the orchestrator, which runs it after merging lane output.

## Frozen cross-lane seams

Parallel lanes compile together only because shared contracts are frozen in Dispatch A:

- **Rust:** `pdf_model.rs` (A1) owns every shared type — wire structs (§5.1), `PdfEditError`
  (§11), `Matrix`/`TextState`/`PositionedGlyph` (§5.2), digest helpers, `PdfFontResolver` trait
  (§7.2) — plus the frozen composer entry signature Dispatch C codes against:

  ~~~rust
  pub fn compose_candidate(
      source: &[u8],
      commands: &[PdfEditCommand],
      fonts: &dyn PdfFontResolver,
  ) -> Result<ComposedCandidate, PdfEditError>;
  ~~~

- **TypeScript:** `pdfEditModel.ts` (A2) owns every shared frontend type — graph/session/command
  wire types (§6), `PdfSavePlan` (§10.3), and *typed bridge function signatures* (e.g.
  `type InspectPdfPage = (path: string, page: number) => Promise<PdfPageGraph>`). Lanes B3–B9
  accept bridge functions by injection against these types; the real implementations arrive with
  `tauriBridge.ts` in D2. This is what lets session, save orchestration, and components build and
  test in B without the bridge existing.

## Dispatch A — Contracts (3 lanes)

| Lane | Files | Brief |
|---|---|---|
| A1 | `src-tauri/src/commands/pdf_model.rs` (new), `src-tauri/Cargo.toml` (+lockfile) | All shared Rust types per §5.1/§5.2/§7.2/§11, digest helpers, frozen `compose_candidate` signature, unit tests. Add pinned deps: fontdb 0.24.0, ttf-parser 0.25.1, subsetter 0.2.6 (§7.1); verify ttf-parser permission API names against docs now & reconcile §7.4 seam names. |
| A2 | `src/documents/pdf/pdfEditModel.ts`, `pdfEditModel.test.ts` | Full replacement per §6: graph/session/command types, digest helpers, `PdfSavePlan`, injected-bridge function types. Old occurrence-locator types deleted in this same pass. |
| A3 | `src/documents/pdf/pdfEditor.ts` (+ new `pdfEditor.test.ts`) | Pin pdf.js `AnnotationEditorUIManager.addCommands`/`undo` runtime contract (§6.2) with a contract test against installed pdfjs-dist; expose the typed surface other lanes import. |

**Gate:** `cargo test` (workspace compiles with `mod pdf_model;` added at merge), focused vitest
for A2/A3. Note: deleting old `pdfEditModel` types breaks `pdfTextEdit.ts` typecheck until D — declared under rule 7.

## Dispatch B — Engines & components (9 lanes)

| Lane | Files | Brief |
|---|---|---|
| B1 | `src-tauri/src/commands/pdf_inspect.rs` (new) | Stateful per-stream content walker, glyph geometry, island grouping, painted-bounds inventory, locators & digests per §5; `inspect_pdf_page` command body; §14.1 inspection fixtures as inline synthesized PDFs (current `pdf_text_edit.rs` test style). |
| B2 | `src-tauri/src/commands/pdf_font.rs` (new) | Catalog, permission checks, subset, Type0/CID/ToUnicode per §7; `list_pdf_fonts`; §14.1 font fixtures. |
| B3 | `src/documents/pdf/usePdfEditSession.ts` (new), `.test.ts` | Mode/tool/selection/draft lifecycle, source command list, digests, checkpoint per §3.2/§6; bridge functions injected. |
| B4 | `src/documents/pdf/PdfInlineTextEditor.tsx`, `.test.tsx` | Page-slot editor per §6.1: contenteditable/input, click-away, Escape, composition, overflow display. Props-driven from A2 types. |
| B5 | `src/documents/pdf/PdfToolbar.tsx`, `PdfToolbar.test.tsx` | Explicit mode/tools + font/size/color controls per §3.1/§3.2. New prop contract from A2 types. |
| B6 | `src/documents/pdf/usePdfEditor.ts` | Additive: expose annotation-manager command bridge & dirty reset per §6.2/§10.3. Keep existing exports intact (PdfViewer still consumes them until D). |
| B7 | `src/documents/pdf/pdfSave.ts` (new), `.test.ts` | Preview-recompose + prepare/render-verify/commit orchestration per §9.4/§10; isolated pdf.js candidate verification; bridge injected, backend mocked in tests. |
| B8 | `src/app/useDocumentSaver.ts`, `useDocumentSaver.test.ts` | Additive `PdfSavePlan` support; checkpoint only after commit (§10.3). |
| B9 | `src/app/useFormatDirtyState.ts` | Additive source-digest + annotation dirty integration (§6). |

**Gate:** `cargo test` (mod lines for B1/B2 added at merge), focused vitest for B3–B9.

## Dispatch C — Composition & save (2 lanes)

| Lane | Files | Brief |
|---|---|---|
| C1 | `src-tauri/src/commands/pdf_compose.rs` (new) | Implements frozen `compose_candidate`: locator/digest validation, layout validation (§8), three sparse strategies (§9.1–9.3), `compose_pdf_preview` command (§9.4, raw `ipc::Response`); composition fixtures from §14.1. |
| C2 | `src-tauri/src/commands/pdf_save.rs` (new) | `prepare_pdf_save` / `commit_pdf_save` per §10: calls frozen `compose_candidate`, structural recheck via lopdf reopen, token lifecycle, atomic write; token/stale/conflict fixtures from §14.1. Raw byte channels per §4. |

**Gate:** full `cargo test` including cross-module composition + save paths.

## Dispatch D — Integration & hard cut (2 lanes + Legion merge duties)

| Lane | Files | Brief |
|---|---|---|
| D1 | `src/documents/pdf/PdfViewer.tsx` | The integrator: source-graph correlation & viewport hit targets (§4/§5.3), editor layer mount, session wiring, candidate preview re-render & post-commit reload (§9.4/§10.3). Drops all imports of the old edit path. |
| D2 | `src/state/tauriBridge.ts`, `tauriBridge.test.ts` | Typed `inspect_pdf_page` / `list_pdf_fonts` / `compose_pdf_preview` / `prepare_pdf_save` / `commit_pdf_save` over raw byte channels; **remove** `editPdfText` & its raw types in the same pass. |

**Legion at merge (rule 4):** register new commands & drop `edit_pdf_text` in `commands.rs`/`lib.rs`;
delete `src-tauri/src/commands/pdf_text_edit.rs`, `src/documents/pdf/usePdfTextEdit.ts` (+`.test.ts`),
`src/documents/pdf/pdfTextEdit.ts` (+`.test.ts`); sweep for dangling imports.

**Gate:** full `pnpm typecheck`, `pnpm test`, `pnpm build`, `cargo test`, `pnpm verify`, plus a
Tauri dev-run smoke of the §14.3 steps 1–7 (no release artifacts).

## Dispatch E — Acceptance & closure (no new file ownership)

1. Full suites: `pnpm verify` + `cargo test` fresh on the merged tree.
2. `pnpm qa:browser` acceptance: §14.3 Deck-fixture scenario end to end, plus §14.3 corpus
   (office export, design-tool export, scanner-with-text-layer, CID font, repeated labels, rotated
   page, mixed annotations, one unsupported file).
3. Docs sync: FEATURES/ARCHITECTURE/state entries for shipped capability (Legion ambient).
4. Oracle completion validation against §15 completion ledger; installed notarized macOS
   acceptance per §15 & repository verification rules before any release claim.

Defects found here route per rule 6. §15 remains the completion authority: "done" requires every
ledger item, not this plan's gates alone.

## File-ownership ledger

Every file this effort touches, with its single owner:

| File | Owner |
|---|---|
| src-tauri/src/commands/pdf_model.rs | A1 |
| src-tauri/Cargo.toml (+ lockfile) | A1 |
| src/documents/pdf/pdfEditModel.ts (+ test) | A2 |
| src/documents/pdf/pdfEditor.ts (+ test) | A3 |
| src-tauri/src/commands/pdf_inspect.rs | B1 |
| src-tauri/src/commands/pdf_font.rs | B2 |
| src/documents/pdf/usePdfEditSession.ts (+ test) | B3 |
| src/documents/pdf/PdfInlineTextEditor.tsx (+ test) | B4 |
| src/documents/pdf/PdfToolbar.tsx (+ test) | B5 |
| src/documents/pdf/usePdfEditor.ts | B6 |
| src/documents/pdf/pdfSave.ts (+ test) | B7 |
| src/app/useDocumentSaver.ts (+ test) | B8 |
| src/app/useFormatDirtyState.ts | B9 |
| src-tauri/src/commands/pdf_compose.rs | C1 |
| src-tauri/src/commands/pdf_save.rs | C2 |
| src/documents/pdf/PdfViewer.tsx | D1 |
| src/state/tauriBridge.ts (+ test) | D2 |
| src-tauri/src/commands.rs, src-tauri/src/lib.rs | Legion (merge wiring) |
| Deletions: pdf_text_edit.rs, usePdfTextEdit.ts/.test.ts, pdfTextEdit.ts/.test.ts | Legion (D merge) |

Unrelated working-tree changes (App.tsx, DocumentRouter, capabilities, docs) are preserved and
outside this plan's scope.
