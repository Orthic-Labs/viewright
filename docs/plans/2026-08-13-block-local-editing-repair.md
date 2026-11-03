# Markdown + HTML block-local editing repair

Status: approved corrective implementation plan; mostly shipped in `fded0677` (2026-08-13). Decisions of 2026-10-11 below override the text they name.
Updated: 2026-10-11

## Decisions of 2026-10-11 (RightKit lead, for Adrian)

Assessed against the source on 2026-10-11. What shipped differs from this plan in three places; each is now decided.

1. HTML Interactive double-click. Shipped: the preview switches to Safe, then the block editor opens (`src/documents/html/HtmlDocument.tsx`, the Interactive entry path). The plan asked for inline editing with no mode switch. Decision: accept as shipped. Editing under Safe means no page scripts run under an open edit. The plan's "Interactive opens inline" items in "HTML repair" are replaced by this. Still to do: make the switch visible to the user instead of silent.
2. Ambiguous or runtime-only HTML targets. Shipped: a toast only. Decision: add an "Edit in Source" action, so the user has somewhere to go. Still to do.
3. Mounted tabs. Shipped: up to 8 live tabs, weighted most-recent (`src/app/tabMountPolicy.ts`, `LIVE_TAB_LIMIT`). The plan said active plus one. Decision: keep 8. Measured 2026-10-11 and recorded beside the constant: about 0.24 MB of JS heap per live plain-text tab and 0.03 MB per shelled one (hidden Chrome, after a forced collection). Heavy formats and native WebView memory are not yet measured.

Done 2026-10-16: the draft intent set has an `autosave` member; it leaves open drafts untouched (`src/app/blockDrafts.ts`).

Also decided on 2026-10-11: when an HTML file changes on disk while a block draft with typed text is open, the draft is kept and marked stale, as Markdown does; typed text is never discarded silently (shipped in `1ae05c5c`).

Decided (#263): `MarkdownImageNodeView.tsx:222` calling `core.applyCommand` IS the shared command layer; no separate module is needed, because `core.applyCommand` is the single revision-checked entry (`expectedRevision`, `origin`, `isolateHistory`) that every Markdown edit path writes through. Item closed; remove it from the open list below.

Open from the assessment and not yet decided or done: `MarkdownImageNodeView.tsx` calls `applyCommand` directly instead of the shared command layer; the stale "writes back on every change" comment in `table/MarkdownTableEditor.tsx`; event-count and remount counters from "Performance contract"; mixed Markdown and HTML 20 to 50 tab stress coverage; packaged Safe and Interactive proof.

## Purpose

This file replaces prior incremental Markdown + HTML editing plans. Git history preserves those
versions; this file is sole authority for remaining work.

ViewRight stays view-first:

- Markdown prose remains inline-editable.
- Mermaid, tables, code, math, + other protected blocks edit in place.
- Markdown has one working toolbar, including image + link actions.
- HTML rendered preview remains visible. Double-clicking eligible content in Safe or Interactive
  opens an editor over that block.
- Done applies once + returns to rendered content. Cancel/Escape exits without change.
- Click, selection, typing, toolbar use, + Cancel never refresh whole document.
- HTML Done may refresh preview once so committed source becomes rendered truth.

## What current implementation got right

Keep these foundations:

- Markdown source is canonical through `MarkdownDocumentCore`.
- ProseMirror owns rendered Markdown editing; CodeMirror owns full-source editing.
- Markdown already supports inline prose, source mapping, images/assets, links, structural tables,
  history, + protected-block renderers.
- `MarkdownSplitPane` keeps rendered editor mounted during normal view changes.
- Markdown already has performance instrumentation + fixtures worth extending.
- HTML source remains canonical through existing page sessions.
- HTML Safe + Interactive previews, CSP/sandbox rules, source parsing, sanitization,
  ProseMirror parsing/serialization, raw islands, assets, + table controls remain reusable.
- Existing HTML page dirty state, subpage handling, external-change detection, autosave, close,
  close-all, setup replacement, + quit flows remain persistence authority.
- HTML double-click bridge already provides useful entry events; those events remain untrusted hints.

## What current implementation got wrong

### Markdown

- Two global toolbars exist: `MarkdownWorkspacePanel` plus `MarkdownEditor` both render controls.
- Protected editors write canonical Markdown on every keystroke.
- Their Done button only closes local UI; it does not define commit boundary.
- Cancel/Escape cannot reliably restore original source after typing.
- Mermaid is outside shared protected-block routing.
- Some protected/raw blocks still send double-click to Source mode.
- Existing tests explicitly assert wrong Source-mode transition.
- Duplicate ownership causes focus loss, silent actions, + avoidable render work.

### HTML

- Double-click replaces preview with full-document `HtmlVisualEditor` mode.
- Full-document mode has no clear Done/Cancel exit.
- Every ProseMirror transaction writes canonical HTML.
- One wrapper double-click path drops exact clicked target.
- Current source-range matching is heuristic, so duplicate blocks may target wrong source.
- Autosave/save increments iframe apply nonce, causing reloads even when rendered revision is already
  current.
- `visual` remains persisted as document view mode despite no longer matching product intent.

These are ownership + lifecycle failures, not missing polish. Do not preserve them behind flags.

## Product decisions

- Keep current editor stack. Add no editor engine.
- Keep source text canonical for both formats.
- Use local block drafts. Canonical source changes only on Done or explicit immediate Markdown
  commands outside a block draft.
- Keep one active block draft per document page.
- Keep current rendered preview mounted behind each HTML block editor.
- Use one source patch + one history entry per Done.
- Use one preview update per committed HTML revision, not per disk save.
- Permit block-local HTML editing in Safe + Interactive for source-backed eligible blocks.
- In Interactive, stamp source identity before authored scripts run, accept only trusted user
  double-clicks, + treat runtime payload as an untrusted locator that parent must revalidate.
- Treat every iframe message as an edit-entry hint. It never mutates source or disk.
- Validate exact current source identity again on HTML open + Done.
- Do not add private MessagePort protocols, leases, acknowledgements, retries, transaction
  coordinators, or direct runtime-DOM mutation.

## Upstream fit

| Project | License | Use |
| --- | --- | --- |
| [Marko](https://github.com/SeanPedersen/Marko) | BSD-3-Clause | Adapt narrow cursor-aware decoration, inline-table, + interaction-suppression patterns; retain notices for copied code. |
| [MarkText](https://github.com/marktext/marktext) / Muya | MIT | Reference block UX, selection restoration, image/link/table tools, Mermaid, + history; port only isolated compatible behavior. |
| [Marco](https://github.com/Ranrar/Marco) | MIT | Reference stale-render cancellation + render scheduling; no engine adoption. |
| [MacDown](https://github.com/MacDownApp/macdown) | MIT | Reference shortcuts + split-preview behavior only; native stack does not fit. |
| [Remarkable](https://github.com/jamiemcg/Remarkable) | MIT | Reference simple image/link/table dialogs only; GTK/Python stack does not fit. |
| [Abricotine](https://github.com/brrd/abricotine) | GPL-3.0 | Observe behavior only; copy no code. |
| [ghostwriter](https://github.com/kde/ghostwriter) | GPL-3.0-or-later | Observe behavior only; copy no code. |
| [Froala](https://github.com/froala/wysiwyg-editor) | Commercial | Behavior reference only; copy no implementation. |

Current architecture already has required parsers, editors, commands, + render surfaces. Upstreams
inform interaction details; none should replace ViewRight's stack.

## Shared block-draft contract

Add `src/app/blockDrafts.ts` as one small document-scoped registry + state machine shared by Markdown
+ HTML integrations. `src/app/useDocuments.ts` owns its live instance + injects commands into document
surfaces and lifecycle routes. It stores only:

- document + page identity;
- block kind;
- original document revision;
- exact source range + checksum where applicable;
- original text + current draft text;
- active selection bookmark;
- clean, modified, committing, or stale status.

It does not own document persistence, render scheduling, or full history. Its only lifecycle API is:

- `begin`, `update`, `markStale`, + `discard` for editor surfaces;
- `hasModifiedDraft` for dirty/quit decisions;
- `resolve(path, intent)` returning `done`, `discarded`, `cancelled`, or `failed`;
- `snapshotModified` for close-all, quit, + setup-replacement queues.

`intent` distinguishes manual save, view change, close, quit, setup replacement, + autosave. Autosave
never resolves or commits a block draft.

### Entry

1. Double-click or explicit Edit resolves one eligible block.
2. Existing active draft in same document is resolved first.
3. Draft starts from current canonical source.
4. Rendered document remains mounted.
5. Focus moves into scoped editor at clicked block.

### Editing

- Typing changes local draft only.
- Local editor undo/redo operates inside draft.
- Toolbar commands target active draft when one exists; otherwise they target active Markdown
  selection.
- Selection + focus bookmarks survive toolbar pointer interaction.
- Disabled commands show reason; no enabled command silently does nothing.

### Done

1. Confirm document revision + source identity still match entry state.
2. Parse/validate draft for block kind.
3. Replace only resolved source range.
4. Record exactly one document-history entry.
5. Close scoped editor + restore nearby selection.
6. Markdown projection updates through its normal incremental core path.
7. HTML preview snapshot advances once + iframe reloads at most once.

Validation failure leaves draft open with useful error. Revision/range/checksum mismatch marks draft
stale; it never overwrites newer source.

If Done fails during Save, close, close-all, quit, or setup replacement, persistence/teardown stops +
document remains open with draft error visible.

### Cancel

Cancel button or Escape:

- discards draft;
- closes scoped editor;
- restores rendered block + nearby selection;
- writes no canonical source, history, disk, or preview state;
- triggers no document parse, projection rebuild, or iframe reload.

### Persistence + navigation

| Event | Draft behavior |
| --- | --- |
| Switch tab/page, then return | Preserve draft + focus bookmark; do not commit. |
| Open Source/fullscreen with clean draft | Close draft. |
| Open Source/fullscreen with modified draft | Offer Done, Discard, or Stay. |
| Ctrl/Cmd+S inside valid draft | Done once, then run existing save once. |
| Autosave | Save canonical dirty content only; never commit draft. |
| Close/close-all/quit/setup replacement | Include modified draft in unsaved-work resolution. Save means Done then persist; Don't Save discards; Cancel stays. |
| External file/source change | Keep draft text, mark stale, block Done, + offer copy/open Source/discard. |
| Editor unmount after approved discard | Remove listeners, observers, async work, + draft state; allow no late commit. |

### Lifecycle ownership

Every direct route must call same registry before changing state:

| Owner | Required integration |
| --- | --- |
| `src/app/useViewState.ts` | Replace direct Source/fullscreen change with async `requestViewChange`; resolve modified draft first. |
| `src/app/App.tsx` | Route menu, toolbar, keyboard, bottom-bar, + document callbacks through gated view/save handlers. |
| `src/app/chrome.tsx` | Extend quit dialog to Save All, Quit without saving, + Cancel; reuse draft-aware close dialogs. |
| `src/app/useDocumentSaver.ts` | Manual save resolves target draft before canonical write; failed/cancelled resolution stops write. |
| `src/app/useHtmlSession.ts` | Save Current/All resolves matching page drafts; autosave persists canonical page state only. |
| `src/app/useDocumentWatcher.ts` | Treat modified draft as unsaved in `requestClose`; process close-all queue sequentially until complete or cancelled. |
| `src/app/useDocumentRuntimeEffects.ts` | OS quit checks modified drafts; Save All resolves + saves each document/page before quit. |
| `src/app/useDocuments.ts` | Own registry, browser close guard, autosave exclusion, setup-replacement queue, external-change stale marking, + teardown. |

Close All is one operation: snapshot ordered affected paths, resolve/save or discard each in sequence,
then close all. User must not invoke Close All repeatedly. Quit/Save All follows same sequence + quits
only after every Done + disk write succeeds. Setup replacement uses same queue before recovery handoff.

Existing `src/app/documentDrafts.ts` continues to own persisted whole-document recovery buffers; it
must not be overloaded with transient block-editor state.

## Markdown repair

### One toolbar owner

`MarkdownWorkspacePanel` or one named successor owns exactly one global toolbar.

Remove nested global controls from `MarkdownEditor`. Contextual block controls may remain beside a
selected block, but they must call same command layer + must not repeat global Insert/Image/Link UI.

Required working actions:

- headings, bold, italic, strike, inline code;
- ordered/unordered/task lists, quote;
- link create/edit/remove;
- image choose/paste/drop with alt/title support;
- table insert + row/column/alignment operations;
- fenced code, math, + Mermaid insertion;
- undo/redo where exposed.

Every action has one owner, one focus policy, one disabled-state policy, + focused tests.

### Protected blocks

Route these through one protected-block host + draft contract:

- fenced code;
- Mermaid;
- display math;
- raw, unsupported, or fidelity-sensitive table forms that cannot use structural GFM editing;
- supported semantic blocks such as FAQ, stepper, comparison, + rich table;
- raw/protected fallback blocks where an in-place source editor is safe.

Keep supported GFM tables in existing inline ProseMirror table editing + contextual structural
controls. Do not route them through protected draft editor. Add Mermaid to common block-kind routing.
Delete Source-mode double-click behavior for eligible protected blocks. Unsupported/ambiguous blocks
may offer explicit “Edit in Source”; they must not pretend to be locally editable.

Each editor receives draft text + local change callback. Remove direct `core.applyCommand` calls
from keystroke handlers. Done alone calls core source-range command.

### Projection + history

- Ordinary prose behavior remains unchanged.
- Draft typing does not enter `MarkdownDocumentCore`.
- Done enters core once + creates one undo step.
- Core undo after Done restores exact pre-edit block.
- Unaffected node identities + selection remain stable where source mapping permits.
- Image/link/table commands use existing asset + structural command paths instead of parallel
  insertion logic.

## HTML repair

Block-local editing works in Safe + Interactive. Interactive authored scripts can forge DOM state or
public bridge messages, so source identity is stamped before scripts execute, entry requires a real
user double-click, + parent treats every payload as an untrusted locator. Parent parses current
canonical source + opens only when path, fingerprint, range, + checksum resolve exactly. No runtime
DOM or bridge payload becomes edit authority.

### Remove full-document Visual mode

- Remove `visual` from supported `ViewMode` choices.
- Remove `forceVisual`, full-mode routing, + Visual-mode commands.
- Normalize persisted legacy `visual` state to Preview/Interactive without data change.
- Dismantle `HtmlVisualEditor` as a full-page surface. Extract only reusable schema, toolbar,
  parsing, serialization, raw-island, image, link, + table pieces into scoped block editor.

### Resolve exact clicked block in rendered preview

Double-click message may contain:

- page identity;
- structural DOM child-index path;
- tag/id/class/text fingerprint;
- clicked geometry for overlay placement.

Parent accepts target hints only from current iframe + session after user double-click, parses
current canonical source, + resolves exactly one eligible source node. Open editor only when
structural identity maps uniquely to current source range + checksum.

Resolve nearest supported ancestor rather than arbitrary text node. Initial eligible targets are
paragraphs, headings, list items, blockquotes, pre/code blocks, figures/captions, + tables/cells.
Conservative `div`, `section`, or `article` editing is allowed only when existing parser can round-trip
its complete child structure. Script, style, template, iframe, canvas, SVG, form controls, media, +
unknown custom elements remain Source-only.

Duplicate text, runtime-created DOM, script-mutated DOM, cross-page mismatch, unsupported elements,
or ambiguous mapping must not guess. Show “Edit in Source” instead.

No iframe message can change source, disk, history, or preview generation. Interactive messages may
request editor entry only; parent source resolution + app-owned Done controls every mutation.

### Scoped editor

- Keep current rendered iframe mounted + visible.
- Position app-owned editor over clicked block using reported geometry.
- Resize/reposition via existing viewport/iframe geometry plus one observer while open.
- Edit only selected block's source representation.
- Never execute scripts inside editor.
- Preserve supported inline markup, links, images, tables, + raw islands through existing
  parse/serialize/sanitize rules.
- Preserve target's opening/closing tags + attributes unless user explicitly edits supported
  attribute controls; normal text editing replaces only target inner range.
- Done/Cancel remain visible + keyboard accessible.
- Clicking elsewhere does not silently commit.

### HTML commit, render, + save

Done performs one validated source splice against current page session, then records one inverse
patch for page-scoped undo. Clear/rebase that small block-commit history when source is replaced by
external change or explicit full-source replacement.

Replace save-owned iframe apply nonce with rendered-revision ownership:

- block Done advances rendered revision once;
- iframe reloads once for that committed revision;
- scripts may restart once as consequence of that reload;
- saving same already-rendered revision writes disk but does not reload preview;
- Source Apply/Save advances rendered revision once only when source differs from rendered revision;
- autosave never reloads an already-rendered revision;
- stale async renders cannot replace newer revision.

Full Safe-preview reload on Done is intended correctness boundary, so no cross-frame commit
acknowledgement protocol is needed. Interactive runtime DOM is never patched.

## Performance contract

Instrument source writes, parse/projection rebuilds, history entries, preview-generation changes,
iframe loads, + disk writes in tests.

| Interaction | Source writes | History | Projection/iframe refresh | Disk writes |
| --- | ---: | ---: | ---: | ---: |
| Click/select/caret/toolbar open | 0 | 0 | 0 | 0 |
| Draft typing or local undo | 0 | 0 | 0 | 0 |
| Cancel/Escape | 0 | 0 | 0 | 0 |
| Markdown Done | 1 | 1 | At most 1 incremental projection update | 0 |
| HTML Done | 1 | 1 | Exactly 1 rendered-revision update; at most 1 iframe load | 0 |
| Save already-rendered HTML revision | 0 additional | 0 | 0 | 1 |
| Ctrl/Cmd+S from valid draft | 1 | 1 | Same Done limit | 1 |

Use existing large-document fixtures. Keep existing measured budgets where stable; add event-count
assertions above instead of invented timing thresholds. Cache parsing/decoration work by source
revision + affected range. Pointer movement must not rebuild document projection.

## Mounted-tab resource contract

Keep active tab + one most-recent inactive tab fully live. Older inactive tabs retain only
lightweight restoration state; destroy their heavy ProseMirror surfaces, HTML iframes, Mermaid
instances, observers, + format-owned async work.

Never evict a tab with any active block draft, unsaved editor-owned state, or pending save. Protected
tabs may temporarily exceed warm limit. After activation, restore an evicted tab lazily outside tab
click render, preserving scroll, selection, draft, view mode, page path, + rendered revision.

Use bounded revision-keyed LRU caches for parsed Markdown projections, HTML source maps, + generated
`srcDoc`. Cancel or ignore stale parsing, iframe generation, asset loading, + observer callbacks when
tab deactivates or is evicted. Cache results may accelerate restoration but never own canonical source.

Expose test counters for mounted ProseMirror instances, live iframes, observers, cache entries, +
remounts. Add deterministic 20–50 mixed Markdown/HTML tab stress coverage proving:

- live heavy surfaces plateau at warm limit plus explicitly protected tabs;
- tab activation stays outside synchronous heavy mount work;
- evicted tabs restore correct lightweight state;
- stale work cannot publish after deactivation or eviction;
- caches stay within declared entry limits across repeated switching.

## Implementation sequence

### 1. Freeze wrong behavior with replacement tests

- Replace Markdown tests expecting protected-block double-click to open Source.
- Replace HTML tests expecting full Visual-mode transition.
- Add lifecycle + event-count tests before changing ownership, including every direct app route in
  Lifecycle ownership table.

### 2. Establish shared draft boundary + command ownership

- Add `src/app/blockDrafts.ts` registry + wire it through `useDocuments`.
- Integrate existing close/save/autosave/external-change flows.
- Consolidate Markdown toolbar ownership + focus bookmarks.
- Expose counters needed by focused tests.

### 3. Complete Markdown block-local editing

- Route code/math/Mermaid/semantic/fallback blocks through draft host.
- Keep supported GFM tables inline; use draft host only for unsupported/fidelity-sensitive tables.
- Convert keystroke source mutations to local draft changes.
- Wire Done/Cancel/stale handling + one-step core history.
- Wire image/link/table/Mermaid actions through single command layer.

### 4. Replace HTML Visual mode

- Remove persisted/user-facing Visual mode.
- Add exact-target entry to Safe + Interactive with source-stamped identity + parent validation.
- Strengthen target payload + unique current-source resolution.
- Add block overlay using extracted editor pieces.
- Implement one-splice Done + zero-change Cancel.

### 5. Repair HTML render ownership

- Separate disk save from preview generation.
- Advance preview only for new rendered source revision.
- Add page-scoped inverse patch for HTML block Done.
- Cancel stale async work on page/document teardown.

### 6. Bound mounted-tab resources

- Add warm-tab policy + protected-tab retention at document-router ownership boundary.
- Defer cold-tab remount until after activation paint.
- Preserve lightweight restoration state outside evicted component trees.
- Bound Markdown projection, HTML source-map, + generated-`srcDoc` caches.
- Instrument actual editor/iframe/observer lifecycles + add mixed-tab stress coverage.

### 7. Prove complete lifecycle

- Run focused Markdown + HTML tests.
- Run browser QA for actual double-click/edit/Done/Cancel/keyboard behavior.
- Run performance fixtures + event-count assertions.
- Run `pnpm typecheck` + `pnpm test`. Run `pnpm build` + broad `pnpm verify` only after explicit
  production-build approval.
- Test packaged Safe + Interactive HTML because iframe/script behavior differs from unit DOM.

## Expected implementation surfaces

Likely modifications, subject to current ownership:

- `src/documents/markdown/MarkdownEditor.tsx`
- `src/documents/markdown/MarkdownSplitPane.tsx`
- `src/documents/markdown/MarkdownProtectedBlock.tsx`
- `src/documents/markdown/properties/MarkdownWorkspacePanel.tsx`
- `src/documents/markdown/blockEditing/**`
- `src/documents/markdown/core/**`
- `src/documents/markdown/perf/**`
- `src/documents/html/HtmlDocument.tsx`
- `src/documents/html/HtmlDocumentView.tsx`
- `src/documents/html/HtmlViewer.tsx`
- `src/documents/html/HtmlVisualEditor.tsx` (remove full-page role; extract or delete)
- `src/documents/html/HtmlDocumentEdit.tsx`
- `src/documents/html/HtmlDocumentBridge.tsx`
- `src/documents/html/htmlBridgeScript.ts`
- `src/documents/html/htmlInteractiveProtocol.ts`
- `src/documents/html/htmlBrowserQa.mjs`
- `src/documents/html/sourceMap.ts`
- `src/app/blockDrafts.ts` (new transient block-draft registry)
- `src/app/useDocuments.ts`
- `src/app/useViewState.ts`
- `src/app/useDocumentSaver.ts`
- `src/app/useDocumentWatcher.ts`
- `src/app/useDocumentRuntimeEffects.ts`
- `src/app/chrome.tsx`
- `src/app/App.tsx`
- `src/app/useHtmlSession.ts`
- `src/app/DocumentRouterTable.tsx`
- `src/app/sidebar/SidebarRow.tsx`
- `src/app/Sidebar.test.tsx`
- mounted-tab policy, restoration-state, resource-counter, + stress-test modules
- `src/documents/types.ts`
- document close/quit/save integration owning current unsaved-work prompts
- focused Markdown/HTML/browser/performance tests

Do not modify unrelated formats, licensing, pricing, brand, or release surfaces.

## Acceptance proof

### Markdown

- Exactly one global toolbar appears.
- Link, image, table, code, math, + Mermaid actions visibly work at saved selection.
- Double-clicking code/math/Mermaid or protected fallback table opens editor at that block; rendered
  document stays put.
- Supported GFM tables remain inline-editable with working structural controls.
- Typing then Cancel/Escape leaves source byte-identical + creates no history entry.
- Done changes only target range + creates one undo step.
- Core undo restores exact pre-Done block.
- Tab switch preserves draft; Source/close/quit flows resolve modified draft correctly.
- Click, selection, toolbar, draft typing, + Cancel produce zero projection refreshes.

### HTML

- No full-page Visual mode remains in UI or persisted behavior.
- Current rendered preview remains visible during block edit.
- Double-click edits exact clicked eligible block, including when duplicate text exists.
- Ambiguous/runtime-only content refuses local edit + offers Source.
- Interactive double-click opens exact eligible source-backed block inline without mode switch.
- Typing then Cancel/Escape leaves source, history, disk, + iframe untouched.
- Done produces one source patch, one history step, + one preview refresh.
- Save/autosave of same rendered revision produces no second iframe refresh.
- Undo restores exact pre-Done source + refreshes preview once.
- Packaged Safe + Interactive builds pass exact-target, CSP/sandbox, Cancel/Done, + lifecycle tests.
  Interactive runtime-created, forged, stale, or ambiguous targets remain Source-only.

### Full lifecycle

- Draft survives tab switch.
- Source/fullscreen transition resolves modified draft.
- Ctrl/Cmd+S commits then persists once.
- Autosave never commits draft.
- Close, close-all, quit, + setup replacement cannot silently lose modified draft.
- Close-all + quit Save All resolve every affected document/page in one sequential operation.
- External/source revision conflict cannot overwrite newer content.
- Unmount cancels observers + async work without late commit.
- Active + most-recent tabs remain live; older unprotected tabs release heavy resources.
- Tabs with active drafts, unsaved editor state, or pending saves remain live.
- Cold-tab activation defers remount + restores scroll, selection, page, view, draft, + rendered
  revision state.
- Mixed-tab stress counters plateau at configured bounds without stale-work publication.
- Expanded sidebar keeps star + close visible for active tab; inactive-tab actions stay hidden until
  row hover or keyboard focus.

## Definition of done

Work is complete only when current wrong assertions are removed, behaviors above pass in browser +
packaged runtime, performance counters meet table, broad repository verification passes, + docs/state
reflect shipped behavior. A plan review or unit-only pass is not completion.
