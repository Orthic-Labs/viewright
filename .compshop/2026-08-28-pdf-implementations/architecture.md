# ViewRight PDF editor — target architecture

Date: 2026-08-28  
Input: [90-atom reconciled CompShop matrix](./consolidated.md)

## Decision

Build one native PDF subsystem around **MuPDF**, then adopt **ONLYOFFICE's page-reconstruction editing model** for existing content.

- MuPDF becomes sole parser, renderer, font/CMap authority, annotation/form engine, redaction engine, & writer.
- Rust owns document session, command history, revision, save, recovery, & native file replacement.
- Editable page scene follows ONLYOFFICE's proven workflow: scan page into editable text, image, path, form, & annotation objects; edit those objects; serialize reconstructed page.
- React renders controls & selection overlays from engine state. It does not independently interpret or save PDF objects.
- `pdf.js` remains temporary viewing fallback during migration, then leaves PDF runtime.
- `lopdf` `Tj`/`TJ` mutator remains temporary compatibility lane, then retires.

This combines strongest source-visible engine with strongest inspected existing-page editing pattern. It avoids current split authority where pdf.js decides rendered glyph geometry while lopdf independently guesses matching, encoding, fonts, & save behavior.

## Why this wins

| Driver | Selected shape |
|---|---|
| Existing text across fragmented operators, wrapped lines, subset fonts | Page reconstruction edits semantic text objects instead of matching isolated `Tj`/`TJ` strings. |
| Font family, font size, reflow, color, alignment | Editable text-frame model carries typography & layout constraints. |
| Reliable Save / Save As | One native session serializes all edits through one writer. |
| Forms, annotations, redaction, signatures, page operations | MuPDF already exposes broad native primitives. |
| Undo/redo & dirty state | One command journal owns every PDF mutation. |
| Fidelity | Unchanged pages remain byte-preserving where possible; reconstructed pages pass reopen, extraction, & render-diff checks before replacement. |
| Maintainability | One engine contract replaces pdf.js annotation storage + lopdf text-edit split. |

ONLYOFFICE remains best inspected end-user implementation, but its decisive `scanPage` conversion depends on native engine code absent from SDKJS. Porting visible JavaScript alone would not reproduce its PDF editor. MuPDF supplies missing source-visible engine foundation.

## Component model

```mermaid
flowchart LR
    UI[React PDF workspace] --> API[Typed Tauri PDF API]
    API --> S[PdfEditSession — Rust]
    S --> J[Command journal + revisions]
    S --> M[MuPDF engine adapter]
    M --> R[Render / text / font / object scan]
    M --> W[Annotations / forms / pages / save]
    R --> B[Page reconstruction builder]
    B --> G[Editable PageScene]
    G --> J
    J --> W
    W --> V[Reopen + validation]
    V --> F[Atomic file replacement]
```

Only one authoritative state transition exists:

`original bytes -> engine session -> command journal -> validated output bytes -> native replacement`

## Core domain model

```text
PdfEditSession
  id
  sourcePath
  sourceFingerprint
  revision
  savedRevision
  permissions
  pages[]
  journal

PageState
  original | recognized
  mediaBox / cropBox / rotation
  sceneRevision
  PageScene?

PageScene
  ordered nodes[]
  resources
  sourceMap

SceneNode
  TextFrame | Image | Path | Form | Annotation | OpaqueGroup
  id / zOrder / bounds / transform / clip / opacity
  sourceRefs[]
  dirty

TextFrame
  paragraphs[] / runs[]
  fontRef / size / color / spacing / alignment
  autoFit / overflowPolicy / writingMode
```

`OpaqueGroup` preserves content reconstruction cannot safely express. It remains immutable until engine gains support. Editor must never silently flatten or drop it.

## Page reconstruction

First existing-content edit on page runs:

1. MuPDF loads page display list, structured text, font resources, images, paths, clips, transparency, annotations, & forms.
2. Reconstruction builder groups glyphs into runs, lines, paragraphs, & text frames using font identity, baseline, spacing, geometry, writing mode, & z-order.
3. Builder maps images & vector objects into ordered scene nodes.
4. Unsupported content becomes `OpaqueGroup`, retaining source references & exact appearance.
5. User command targets stable scene-node ID, never displayed string occurrence.
6. Text engine lays out changed frame using original constraints; overflow is explicit: expand, shrink-to-fit, clip, or user-resolve.
7. Save clears only recognized page content & serializes ordered scene, matching ONLYOFFICE's proven reconstruction approach.

No byte-string search participates after recognition. Search remains navigation; scene IDs own edits.

## Engine boundary

Rust exposes versioned commands, not raw MuPDF pointers:

```rust
open_pdf(path, credential?) -> SessionInfo
render_pdf_page(session, page, viewport, revision) -> RenderFrame
recognize_pdf_page(session, page) -> PageSceneSnapshot
apply_pdf_commands(session, base_revision, commands[]) -> ApplyResult
undo_pdf(session) -> RevisionResult
redo_pdf(session) -> RevisionResult
save_pdf(session, target, options) -> SaveReceipt
close_pdf(session)
```

Commands include:

- text replace, insert, delete, style, alignment, frame geometry
- image insert, replace, crop, move, resize
- annotation create/update/delete
- form value & property updates
- page insert/delete/move/rotate/import/export
- mark/apply redaction

Every mutation requires `base_revision`; stale UI commands fail instead of overwriting newer state.

## Save contract

`Save` writes selected document path. `Save As` always opens file destination. Print never substitutes for save.

1. Reject stale source fingerprint unless user explicitly resolves external change.
2. Serialize one engine snapshot to sibling temporary file.
3. Flush file & parent directory metadata.
4. Reopen output with fresh MuPDF context.
5. Validate page count, boxes, encryption, permissions, object graph, edited text, forms/annotations, & command expectations.
6. Render dirty pages before & after at fixed DPI; compare unchanged regions & enforce explicit changed-region masks.
7. Replace destination through platform-native operation:
   - macOS: same-volume atomic rename with recovery backup.
   - Windows: `ReplaceFileW` or equivalent replace primitive; never remove destination before rename.
8. Mark `savedRevision` only after replacement & re-open succeed.

Failure leaves original file intact & returns concrete recovery artifact path.

## UI contract

PDF workspace needs one object-selection mode plus contextual controls:

- existing text: font family, size, weight, style, decoration, color, alignment, line spacing, frame size
- added text: same typography controls; no lesser feature path
- image/object: crop, replace, order, opacity, geometry
- annotations/forms: type-specific properties
- pages: add, remove, reorder, rotate, import, export
- global: Save, Save As, undo, redo, find, zoom, print

UI consumes engine capabilities per selected node. Missing capability is disabled with reason, never presented then dropped at save.

## License & distribution decision

### Signing

AGPL is not Apple or Azure signing blocker by itself.

- Apple says notarization is not App Review; automated service checks malicious content & code-signing issues, not source-license compliance. [Apple notarization](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)
- Azure Artifact Signing manages signer identity, certificates, HSM-backed keys, timestamps, trust, & digest signing. It does not perform source-license clearance. [Microsoft Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/overview)

Signed, notarized, stapled macOS builds & Azure-signed Windows builds can therefore succeed while distribution still violates AGPL.

### Actual consequence

If protected ONLYOFFICE or MuPDF implementation is copied, translated, or modified without complying:

1. AGPL permission terminates automatically for noncompliant propagation or modification, subject to its cure provisions.
2. Distribution must stop until compliance or separate commercial permission exists.
3. Compliance can require notices, AGPL licensing for covered work, & Corresponding Source including build/install material.
4. Rights holder can pursue copyright claim; US remedies can include injunction, damages/profits or statutory damages, & discretionary costs/fees.
5. Apple places third-party IP responsibility on developer & may stop downloads after infringement claim or reasonable belief. [Apple Developer Program License Agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/)

Sources: [AGPL v3 sections 5, 6, 8, 13](https://www.gnu.org/licenses/agpl-3.0.en.html), [17 USC §§502–505](https://uscode.house.gov/view.xhtml?edition=2023&req=granuleid%3AUSC-2023-title17-chapter5).

### Rewriting threshold

No defensible “rewrite just enough” percentage exists. Renaming symbols, reorganizing files, or translating JavaScript/C++ into Rust can remain derivative. FSF's license guidance treats programming-language translation as modification, & U.S. Copyright Office gives C++→C# translation as derivative-work example. [GNU FAQ](https://www.gnu.org/licenses/gpl-faq.en.html#TranslateCode), [Copyright Office Compendium](https://www.copyright.gov/comp3/docs/compendium.pdf).

For this architecture, choose one lane before implementation:

| Lane | Source use | Distribution result | Fit |
|---|---|---|---|
| **AGPL product** | Reuse & modify MuPDF / ONLYOFFICE AGPL code directly | Publish compliant Corresponding Source, notices, & covered license | Fastest route if ViewRight may ship as AGPL |
| **Commercial licenses** | Use licensed MuPDF / ONLYOFFICE components under negotiated terms | ViewRight may remain proprietary within contract | Fastest proprietary route |
| **Independent implementation** | Study behavior, PDF standard, black-box fixtures; do not translate protected implementation | ViewRight may remain proprietary | Slowest, strongest control |
| **Cosmetic Rust rewrite** | Translate implementation then alter names/structure | Same derivative-work risk, plus porting cost | Rejected |

ONLYOFFICE itself says proprietary integration without source disclosure requires commercial license; Artifex directs embedded-product users toward commercial MuPDF license. [ONLYOFFICE licensing FAQ](https://helpcenter.onlyoffice.com/docs/faq/docs-community.aspx), [MuPDF releases](https://mupdf.com/releases).

## Selected implementation lane

Given stated acceptance of AGPL, shortest coherent lane is:

1. License covered ViewRight distribution under AGPL v3.
2. Vendor pinned MuPDF source & selected ONLYOFFICE editing-model code with complete provenance.
3. Preserve notices, modification dates, source offer, reproducible build scripts, & installer inputs.
4. Publish exact Corresponding Source for every distributed Mac & Windows build.
5. Keep source release hash bound to signed installer release.

This permits real reuse. Rewriting should happen only for architecture, performance, or maintainability—not to disguise origin.

## Migration

### Phase 0 — contracts & corpus

- Freeze engine API, scene schema, command schema, & save receipt.
- Build corpus covering fragmented text, subset/CID/Type3 fonts, RTL/CJK, rotations, transparency, forms, signatures, annotations, redaction, damaged xrefs, encryption, & 500+ page files.
- Record source/output render baselines & edit scenarios.

### Phase 1 — MuPDF session foundation

- Add pinned native engine, Tauri adapter, session lifecycle, render, extraction, page geometry, permissions, & validated save.
- Keep current pdf.js viewer visible while comparing output in hidden QA.

### Phase 2 — annotations, forms, pages, history

- Move overlays, forms, page operations, dirty state, undo/redo, & save into native session.
- Wire explicit Save / Save As.

### Phase 3 — page reconstruction

- Implement display-list-to-`PageScene` conversion.
- Adapt ONLYOFFICE text-frame, object-selection, typography, & history patterns.
- Ship existing text editing only after font family, size, reflow, wrapped/fragmented text, duplicate text, save/reopen, & installed-app cases pass.

### Phase 4 — one-engine cutover

- Replace pdf.js main rendering with MuPDF frames.
- Remove pdf.js editor storage & lopdf text mutator.
- Retain no second PDF save authority.

## Acceptance gates

- Every edit survives Save, close, reopen, app restart, & external viewer reopen.
- Font family, font size, text color, alignment, wrapping, duplicate text, & fragmented operators pass corpus.
- Print is distinct from Save / Save As.
- Unchanged pages render identically within deterministic renderer tolerance.
- Changed-page diffs stay inside declared edit regions except expected reflow.
- Forms, annotations, page operations, undo/redo, redaction, encryption, & signatures preserve explicit contracts.
- Original survives every induced crash/failure point on macOS & Windows.
- Installed signed builds emit zero warnings, errors, rejections, or panics through full edit/save/reopen run.
- Distributed installer, exact source bundle, notices, build scripts, & release manifest share one version & hash record.

## Rejected architectures

- **Keep pdf.js + expand lopdf matching:** direct-run editing cannot become reliable reflowing object editing without recreating page reconstruction & font engine around split authorities.
- **Port ONLYOFFICE SDKJS to Rust:** visible SDKJS excludes decisive native page scanner; language port adds risk without supplying missing engine.
- **MuPDF only, no scene model:** excellent primitives, but no turnkey existing-object editor or layout workflow.
- **Run AGPL engine as token sidecar to claim separation:** process boundary adds deployment, crash, IPC, version, & state costs; it does not automatically remove derivative or combined-work questions.
- **Rasterize edited pages:** destroys text, accessibility, search, links, forms, signatures, & fidelity.

## Final shape

**MuPDF engine + ONLYOFFICE-style reconstructed PageScene + Rust revisioned session + React projection + validated native save.**

This is minimum architecture capable of delivering mature PDF editing without repeating current half-editor failure mode.
