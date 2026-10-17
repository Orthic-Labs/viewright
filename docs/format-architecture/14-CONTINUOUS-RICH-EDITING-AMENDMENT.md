> Historical (2026-08-23). Current state: docs/FEATURES.md.

# ViewRight Continuous Rich Editing Amendment

**Status:** superseding implementation authority for Markdown and HTML editing interaction  
**Date:** 2026-08-22  
**Repository:** `bogusyogi/viewright`  
**Code baseline inspected:** `main` at `1f40e69ee59fe78ba6dbde1587718b4beb4ae438`  
**Scope:** ProseMirror responsibility, spatial continuity, ordinary Markdown code/table editing, protected Markdown fallback, and HTML safe-surface block editing  
**Does not reopen:** canonical source ownership, bounded source mutation, resource isolation, DOCX, TXT, image, PDF, MDX, or Web architecture

---

# 0. Authority and supersession

This document corrects a product-interaction mistake in the existing format architecture.

It becomes the detailed authority for Markdown and HTML **editing placement and interaction**.

It supersedes any conflicting clause in:

```text
03-MARKDOWN-FINAL-SHAPE.md
04-HTML-FINAL-SHAPE.md
09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md
10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md
```

Specifically superseded:

```text
ordinary Markdown code fences use a separate large React form
ordinary Markdown tables open a duplicate whole-table grid editor
a Markdown editor may hide a block and place another editor over it
HTML rich editing uses a fixed parent-window overlay positioned from iframe geometry
source fidelity is a reason to make ordinary semantic blocks non-editable
```

Not superseded:

```text
MarkdownDocumentCore is persisted Markdown authority
HTML source is persisted HTML authority
source maps/ranges identify mutation boundaries
untouched source outside an edited boundary remains exact
BlockDraft provides explicit transactional Done/Cancel where genuinely required
format engines remain isolated and lazy
shared toolbar behavior is shared; format correctness engines remain local
```

`10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md` must be amended before implementation starts:

```text
current ordinary-table overlay status
→ UX FAIL / SUPERSEDED

current ordinary-code protected form status
→ UX FAIL / SUPERSEDED

HTML fixed-overlay status
→ UX FAIL / SUPERSEDED

14-CONTINUOUS-RICH-EDITING-AMENDMENT.md
→ detailed corrective authority
```

`09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md` remains historical evidence for the problems it identified, but its instructions to model ordinary table editing after the separate code-block form are superseded.

---

# 1. Executive decision

ViewRight will use one principle across both formats:

> **One document block has one visible editing surface at its document position.**

The two formats then diverge appropriately.

## Markdown

Markdown is a continuous native editing surface.

```text
click ordinary content
→ edit it directly in the persistent ProseMirror document
→ update MarkdownDocumentCore through bounded source patches
→ no separate mode, duplicate form, or Done/Cancel
```

## HTML

HTML remains source-authoritative and transactionally committed, but the transient editor is spatially continuous.

```text
double-click safe HTML target
→ mount one transient ProseMirror editor in the target's actual iframe flow position
→ local draft updates immediately
→ Done applies one bounded HtmlMutationPlan
→ Cancel restores original target with zero source writes
```

The shared invariant is spatial continuity.

The draft semantics differ because the formats have different fidelity and security constraints.

---

# 2. Why the current design is wrong

## 2.1 Ordinary fenced code is treated like unsupported raw syntax

Current Markdown schema contains:

```text
raw_block
atom: true
contenteditable: false
```

but no native editable fenced-code node.

Ordinary fenced code therefore routes to:

```text
MarkdownCodeBlockEditor
→ title
→ full-width language input
→ large textarea
→ Cancel / Done
```

A small rendered block becomes a much larger form, displaces the user's context, and creates a second state surface.

This is not required by ProseMirror. It is a schema decision.

## 2.2 Ordinary tables have two editors

Supported GFM tables are already real ProseMirror nodes:

```text
table
table_row
table_cell
table_header
```

Cells are already directly editable.

The current whole-table route additionally:

```text
finds the table DOM rectangle
hides the real table
mounts MarkdownTableEditor
positions it separately
maintains tableEditRange/geometry state
```

At the inspected baseline, commit `1f40e69` changed the table editor from viewport-fixed to root-relative absolute positioning so it scrolls with the document. That is an improvement over a fixed viewport overlay, but it remains a duplicate overlay:

```text
real table hidden
+
separate grid editor absolutely positioned
```

It is still not normal document flow and can still overlap unrelated content.

## 2.3 HTML uses coordinate projection instead of document flow

Current HTML editing:

```text
safe iframe reports element geometry
parent translates iframe coordinates
fixed HtmlSafeBlockEditor is mounted in the app window
ResizeObservers and resize/scroll handlers keep it aligned
original target is visually occluded
```

The implementation therefore has to solve:

```text
iframe offset translation
authoring-row layout shifts
scroll synchronization
viewport clamping
overlay opacity
resize timing
detached target geometry
```

Those are self-created problems.

The selected element already has the correct position in the safe iframe. The editor belongs there.

## 2.4 Root error

The architecture confused:

```text
source mutation boundary
```

with:

```text
user-interface boundary
```

The correct rule is:

> A source range limits which bytes may change. It does not require a separate editor surface.

---

## 2.5 Current-state precision from independent verification

The following distinctions are important and must be preserved during implementation.

### Ordinary tables are already native; the duplicate editor is optional/secondary

Do **not** describe the current code as if every ordinary GFM table is only a protected form.

Current reality is:

```text
ordinary supported GFM table
→ native ProseMirror table
→ direct cell editing already exists

PLUS

explicit whole-table edit route
→ hides/occludes native table
→ opens duplicate MarkdownTableEditor grid
```

The migration removes the **second** route for ordinary tables. It does not create table-native editing from scratch.

### Ordinary fenced code is different: native infrastructure does not yet exist

Current reality is:

```text
MDAST code node
→ no native code_fence/code_block node in markdownHybridSchema
→ projection falls through to raw_block
→ raw_block is atomic/non-editable
→ protected routing opens MarkdownCodeBlockEditor
```

Therefore the code-fence migration is not a deletion-only cleanup.

It requires a complete semantic path:

```text
schema node
→ MDAST projection
→ source provenance
→ PM serializer / core patch path
→ NodeView/contentDOM
→ syntax-highlight decorations
→ keymap/paste/selection behavior
→ protected-route cutover
→ source-fidelity tests
```

Treat this as a medium-risk editor-engine extension with bounded scope, not as a cosmetic refactor.

## 2.6 Representability is a per-block decision, not an absolute promise

The phrase “ordinary content must remain editable” needs one precise definition:

```text
ordinary
=
the specific block instance passes the format's tested representability contract
```

Do not infer:

```text
every syntactically valid fence/table/directive
→ must always remain native regardless of fidelity risk
```

Instead:

```text
parse block
→ classify representability

if native semantics + source round-trip are proven
  → native editable PM node

else
  → explicit in-flow protected/raw fallback
```

A difficult edge case may downgrade **that block instance** to fallback without downgrading the entire construct type.

Examples:

```text
ordinary fenced code with recoverable fence/info metadata
→ native code_fence

malformed or unsupported fenced construct whose exact semantics cannot be represented
→ raw/protected fallback

ordinary GFM table
→ native PM table

table with unsupported syntax/shape that fails parseGfmTable representability
→ protected/raw fallback
```

This is the graceful failure boundary.

The architecture prohibition is against using protection as the default for content that is already safely representable—not against having a lossless fallback.


# 3. ProseMirror's correct responsibility

ProseMirror supports the required architecture.

Its role differs by format.

| Concern | Markdown | HTML safe authoring |
|---|---|---|
| EditorView lifetime | One persistent full-document view | At most one transient block-scoped view |
| Visible position | Entire continuous document | Exact selected element's in-flow slot |
| Canonical persisted state | `MarkdownDocumentCore.logicalSource` | Canonical HTML page source + revision |
| Interactive state | ProseMirror document projection | Local BlockDraft + transient PM fragment |
| Ordinary typing | Immediate canonical Markdown patch | Draft-only until Done |
| Undo while active | One Markdown/core undo chain | Local PM undo inside draft |
| Undo after Done | Same Markdown/core history | HTML inverse mutation history |
| NodeViews | Native block chrome and exceptional fallback | Optional frame-local host/controller |
| Unsupported syntax | In-flow protected NodeView | Source mode / unsupported safe target |
| Interactive scripted HTML | Not applicable | Read-only; switch to safe authoring first |

Official ProseMirror behavior that this architecture relies on:

```text
EditorView renders an editable document and emits transactions
NodeViews provide node-specific UI
contentDOM lets ProseMirror continue to own editable child content
NodeViews without contentDOM may own an opaque exceptional surface
prosemirror-tables provides native cell selections and row/column/table commands
EditorView can mount into an existing DOM element
```

The solution is not to replace ProseMirror.

The solution is to assign it the correct nodes and mount location.

---

# 4. Shared spatial-continuity contract

The following rules apply to every document-content editor.

## SC-1 — one visible surface

```text
one logical block
→ one visible representation
```

Never show or maintain:

```text
rendered block
+
separate editor copy
```

for the same ordinary content.

## SC-2 — normal flow

The editor occupies the block's actual document position.

```text
editor height increases
→ content below moves down
```

No document-content editor may use parent-window `fixed` positioning.

No ordinary editor may use absolute positioning that takes it out of document flow.

Internal chrome inside an in-flow block may position decorative elements only when it cannot overlap unrelated document content.

## SC-3 — stable context

Opening an editor must not create arbitrary minimum dimensions.

A two-line code block stays approximately a two-line code block.

Allowed height change:

```text
actual content growth
+
one compact contextual-control row where necessary
```

Not allowed:

```text
large fixed textarea
large title/header
modal-style action footer
minimum height unrelated to content
```

## SC-4 — one interaction/undo owner

Ordinary Markdown blocks may not simultaneously have:

```text
editable PM state
+
separate React draft state
```

HTML may have a transient PM draft because its source commit is explicitly transactional, but there is still only one visible editor.

## SC-5 — selection stays local

Toolbar interaction preserves the active selection.

Changing a code language, heading level, cell alignment, or HTML block tag must preserve the logical caret/selection where possible.

## SC-6 — no hidden interaction underneath

When an exceptional in-flow protected editor replaces a preview, the preview is not independently interactive.

This is achieved by replacement inside the same NodeView/flow slot, not by overlaying a second surface.

---

# 5. Markdown final architecture

```text
Markdown file
      ↓
MarkdownDocumentCore
canonical source + source map + history
      ↕ bounded logical-source patches
one persistent ProseMirror EditorView
      ├─ native paragraphs/headings/lists/quotes
      ├─ native editable code_fence
      ├─ native editable GFM table
      ├─ native links/images
      ├─ in-flow semantic NodeViews where needed
      └─ in-flow raw/protected fallback only when representation is unsafe
```

## 5.1 Markdown node classification

### Native editable

```text
paragraph
heading
blockquote
bullet list
ordered list
list item
description list
ordinary fenced code
ordinary GFM table
table row
table header
table cell
link
image
```

### Semantic in-flow NodeView, classification determined per construct

```text
Mermaid
block math
callout/directive
TOC or generated semantic block
```

A construct is not automatically protected merely because it has special rendering.

Use a native editable node when its source and intermediate state can be safely represented.

Use a transactional NodeView only when live intermediate parsing/rendering is genuinely unsafe or expensive.

### Raw/protected fallback

```text
unparseable malformed block
unsupported custom directive
raw syntax whose semantics cannot be represented losslessly
unsupported embedded language
```

Protected is exceptional.

## 5.2 Native `code_fence` node

Add a non-atomic editable node.

Illustrative schema:

```ts
code_fence: {
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  isolating: true,
  attrs: {
    language: { default: "" },
    meta: { default: "" },

    fenceChar: { default: "`" },
    fenceLength: { default: 3 },
    fenceIndent: { default: "" },
    openingSuffix: { default: "\n" },
    trailingNewline: { default: true },

    sourceFrom: { default: -1 },
    sourceTo: { default: -1 },
    infoFrom: { default: -1 },
    infoTo: { default: -1 },
    contentFrom: { default: -1 },
    contentTo: { default: -1 },
    rawSignature: { default: "" }
  }
}
```

Final names may differ, but the information contract must survive.

### Parse/projection

For each ordinary fenced block:

```text
MDAST position
+
raw logical-source slice
→ derive fence character
→ derive fence length
→ derive indentation
→ derive exact info string/language/meta
→ derive content and trailing-newline state
→ create code_fence node
```

MDAST language/meta alone is insufficient for source spelling fidelity. Fence style must be derived from the raw source slice.

### Rendering

Use a NodeView with `contentDOM`.

```text
┌─────────────────────────────────────────┐
│ ts ▾                                    │ compact chip/header
│ const product = "ViewRight";            │ ProseMirror-owned contentDOM
│ console.log(product);                   │
└─────────────────────────────────────────┘
```

Inactive and active states use the same block.

When active:

```text
caret appears directly in contentDOM
language chip becomes interactive
```

Do not mount CodeMirror or a nested ProseMirror instance for each code block.

### Language control

The language control:

```text
is compact
uses the current shared Dropdown/Item behavior
updates node attrs through a ProseMirror transaction
does not steal selection
does not add a large form row
```

It may remain visible as the existing small header, or appear on focus/hover. It must not materially enlarge the block.

### Syntax highlighting

Use ProseMirror decorations over node text.

Rules:

```text
highlighting is presentation only
highlighting may load lazily
highlighting never blocks typing
highlighting never creates a second editor state
highlighting is scoped to visible/changed code where practical
```

Reuse the existing highlighting stack only if it remains format-local and resource-bounded.

### Source patching

Typing:

```text
code_fence content transaction
→ patch content range when valid
→ preserve opening/closing fences and info string
```

Language/meta change:

```text
node-attr transaction
→ patch exact info-string range
```

Fence safety:

```text
preserve authored fence character and length
unless edited content contains a closing sequence that requires a longer fence
→ widen only as much as necessary
```

Structural fallback:

```text
if exact subrange mapping is stale/unsafe
→ regenerate only the fenced-code block
→ preserve surrounding source exactly
```

### Undo

Ordinary code typing and language changes use the same user-visible Markdown undo chain as paragraphs and tables.

No Done/Cancel.

No second draft history.

## 5.2.1 Code-fence typing fast path

The generic block patch path is not automatically sufficient for large native code fences.

Current generic PM→core patching may:

```text
serialize the entire changed block
→ compare raw before/after
→ scan common prefix/suffix
→ emit a narrowed patch
```

For a very large code fence, that is O(block-size) work on each keystroke even when the actual edit is one character.

The native code-fence implementation therefore requires a changed-range fast path.

### Required direction

For transactions whose changed steps remain entirely inside one `code_fence` content region:

```text
ProseMirror transaction step(s)
→ map changed PM offsets relative to code_fence content
→ translate directly through contentFrom/contentTo provenance
→ emit only the corresponding MarkdownTextEdit
```

Do not serialize the full code block merely to discover a one-character change.

Structural or ambiguous cases may fall back:

```text
language/meta change
→ exact info-string patch

fence-safety change
→ bounded whole-fence regeneration

multi-block paste / malformed mapping
→ existing bounded fallback path
```

### Performance acceptance

Add dedicated large-fence fixtures before calling native code complete.

At minimum:

```text
small:   20 lines
medium:  10k characters
large:   100k characters
```

Measure:

```text
keydown/transaction → core commit latency
projection rebuild count
full-block serialization count
highlighting latency
long tasks
memory growth
```

Required behavior:

```text
ordinary single-character typing in a large fence
→ does not serialize the whole fence
→ does not rebuild the whole document projection synchronously
→ highlighting cannot block the text commit
```

Use the repository's current input-latency/performance baseline as the acceptance authority.

Do not introduce a new hardcoded millisecond threshold in this amendment unless the benchmark authority already defines one.

If highlighting cannot keep up:

```text
commit text immediately
→ defer/debounce decoration refresh
```

Correct text input outranks synchronous syntax coloration.


## 5.2.2 Code highlighting lifecycle and cold-mount budget

Native `code_fence` introduces a new cost that the current raw/atomic code path does not pay inside the persistent Markdown EditorView.

The existing rendered-code component already demonstrates one useful pattern:

```text
lazy Shiki load
bounded highlight cache
cache key derived from language + code
plain-text fallback while highlighting is unavailable
```

The native editor should preserve those strengths but must not eagerly highlight every code fence in a large live document.

### Required scheduling model

Highlighting is subordinate to text input.

Priority:

```text
1. active code fence containing selection
2. code fences visible in viewport
3. near-viewport fences
4. off-screen fences only when spare scheduled work exists
```

Cold mount must not synchronously run Shiki over all code fences.

Use one editor-level visibility/scheduling mechanism rather than one independent heavyweight observer/scheduler per block.

Acceptable shape:

```text
one shared viewport observer/registry for code-fence NodeViews
        ↓
active/visible fence requests highlight
        ↓
bounded queue
        ↓
scheduleAfterPaint / equivalent existing deferred-work primitive
        ↓
apply decorations only if node content/version is still current
```

Do not add `requestIdleCallback` merely because it is available on one engine. Reuse the existing ViewRight deferred-work mechanism unless measurement proves another scheduler is needed.

### Decoration cache

Add a bounded cache for highlighted token/decorative output.

Key must include enough identity to invalidate correctly, for example:

```text
language
content hash
highlighter/theme grammar version where relevant
```

Do not key by document position because positions change as the document edits.

Do not retain the full text twice solely to key the cache when a compact hash is sufficient.

A cache entry may contain:

```text
token ranges / decoration specification
language-load result
optional unsupported-language notice
```

It must not retain EditorView, DOM nodes, or document objects.

### Editing behavior

On a keystroke:

```text
commit text first
→ update PM/core state
→ keep prior decorations temporarily when safe, or clear changed-line/block decorations
→ schedule re-highlight
```

Never wait for Shiki before committing the text transaction.

If repeated typing outruns highlighting:

```text
cancel/stale-drop old highlight jobs
→ keep newest pending version only
```

### Cold-open acceptance

Add a code-heavy document fixture containing:

```text
many small fenced blocks
several medium blocks
at least one large block
multiple languages
unsupported language
```

Measure separately:

```text
first useful Markdown paint
EditorView construction
language-module load
first visible highlight
time spent highlighting off-screen code
number of highlight jobs
cancelled/stale highlight jobs
cache hit rate
```

Required:

```text
off-screen code highlighting cannot delay first useful paint
active typing cannot wait on highlight work
revisiting a cached unchanged code block should not re-tokenize it
```

Do not import Shiki into the cold application shell.


## 5.3 Native GFM tables

Supported GFM tables remain the current ProseMirror table nodes.

### Interaction

```text
click cell
→ direct text/caret editing

Tab / Shift+Tab
→ traverse cells

click/explicit frame handle
→ whole-table selection

Row / Column / Align toolbar
→ native table command transaction

delete table
→ native transaction

Open exact table source
→ advanced action under More
```

### Remove the ordinary whole-table editor

For supported GFM tables, remove:

```text
tableEditRange
onTableEditRequest
onTableEditClose
double-click grid-editor route
MarkdownTableEditor import/use from ordinary MarkdownEditor
table geometry measurement
table occlusion classes/aria hiding
absolute/fixed table editor
ordinary-table duplicate React grid
```

The `Table N×M` indicator is contextual status, not an invitation to open a second table.

It may be:

```text
non-actionable label
or
selection/focus command for the native table
```

It must not open a duplicate grid.

### Structural edits and flow

Adding/deleting rows and columns uses native ProseMirror table transactions.

Acceptance:

```text
add row
→ real table height increases
→ following block's top position moves down by the resulting table-height delta
→ no overlap
```

### Wide tables

The real table wrapper owns horizontal overflow:

```text
table rail
→ overflow-x: auto
→ table retains minimum intrinsic width
→ document itself does not gain an uncontrolled horizontal scrollbar
```

The toolbar remains visible and contextual.

### Markdown source fidelity

For cell-content edits:

Preferred:

```text
patch mapped cell/content range
```

Allowed intermediate implementation:

```text
regenerate only the table block
```

Required in all cases:

```text
source outside table remains byte-exact
alignment semantics remain correct
table source remains readable
one user command produces one core history group
```

For structural edits, table-block regeneration is acceptable because the semantic structure changed.

## 5.4 Protected Markdown editors

The existing draft model remains useful for exceptional constructs.

But protected editors must live in the ProseMirror document flow.

Preferred shape:

```text
protected PM node
→ NodeView at node position
→ preview state

enter edit
→ same NodeView swaps preview for editor
→ intrinsic height
→ siblings reflow

Done
→ one bounded core command

Cancel
→ preview restored
→ zero core writes
```

No portal or parent overlay.

No unrelated content is covered.

### `MarkdownTableEditor`

Retain only if there is a genuinely unsupported/protected table syntax that cannot be represented by the native GFM schema.

In that case:

```text
protected table node
→ in-flow NodeView
→ grid editor inside that NodeView
```

It is not used for ordinary GFM tables.

### `MarkdownCodeBlockEditor`

Ordinary fenced code must stop routing here.

The component may be removed after migration, or narrowed/renamed as a raw fenced-source fallback for genuinely unsupported code syntax.

Do not leave two ordinary code-editing paths.

## 5.5 Markdown history authority

Target invariant:

> One user-visible Markdown undo chain restores text, marks, code language, table content, and table structure.

`MarkdownDocumentCore` remains canonical history authority.

ProseMirror transactions must be committed as one bounded core history group.

Do not allow PM history and core history to create independent visible undo timelines.

During migration, explicitly test:

```text
type in paragraph
change code language
edit code text
add table row
edit cell
undo repeatedly
→ reverse operations exactly once in reverse order
```

---

## 5.6 Protected-routing cutover

Current `protectedBlockKind.ts` explicitly registers both:

```text
code
table
```

alongside Mermaid, math, raw, and semantic protected kinds.

That registry must not remain ambiguous after continuous editing lands.

### Code cutover

Before migration:

```text
all ordinary fenced code
→ MDAST code
→ raw_block
→ protected kind "code"
→ MarkdownCodeBlockEditor
```

After migration:

```text
ordinary representable fenced code
→ native code_fence
→ persistent Markdown EditorView
```

The protected `code` registration must then either:

```text
A. be removed entirely
```

or, if a real unsupported fenced-code case exists:

```text
B. be renamed/re-scoped to an explicit raw/unsupported fenced fallback
```

Do not leave a generic protected `"code"` route that can accidentally recapture ordinary fences.

### Table cutover

Current ordinary GFM tables already project to native PM tables when `parseGfmTable()` returns an editable result.

Only tables that fail that representability test should continue to a raw/protected route.

After migration:

```text
editable GFM table
→ native PM table only

unsupported/fidelity-sensitive table
→ explicit protected/raw table fallback
→ in-flow editor if one exists
```

The `"table"` protected registration must therefore describe only the fallback class. It must never be used as a second editing route for an already-native ordinary table.

### Projection authority

The classification decision belongs in:

```text
markdownHybridMarkdown.ts
```

not in UI click handlers.

Projection must deterministically decide:

```text
native semantic node
or
protected/raw fallback
```

before the block reaches rendering.

# 6. HTML final architecture

```text
canonical HTML source + monotonic page revision
                  ↓
source-backed target mapping + mutation planners
                  ↓
safe scriptless same-origin iframe
                  ↓
selected element becomes one in-flow transient PM editor
                  ↓
Done → one bounded HtmlMutationPlan
Cancel → original DOM/source unchanged
```

## 6.1 Keep the current correctness boundary

Keep:

```text
original source as persisted authority
HtmlMutationEngine as mutation authority
HtmlOperationPlanner
source-backed safe-target resolution
exact-slice guards
impact/mutation boundaries
stale revision rejection
inverse plans/history
shared authoring toolbar primitives
BlockDraft transactional lifecycle
```

Do not turn the safe preview DOM into persisted authority.

Do not mount a whole-document ProseMirror HTML editor.

## 6.2 Safe versus interactive HTML

### Safe authoring surface

The safe iframe is the only visual editing surface.

Required:

```text
sanitized
scriptless
parent-controlled
same-origin with the app where required for direct DOM/editor control
```

### Interactive/scripted surface

Interactive HTML remains read-only.

Scripts can mutate DOM independently, so its current DOM cannot be a reliable source-backed editor state.

Edit flow:

```text
user requests Edit in interactive preview
→ capture page path, source-backed target identity, and scroll
→ switch to safe authoring surface
→ resolve the exact canonical target
→ open it in flow
```

Never inject editing behavior into an active scripted runtime.

## 6.2.1 Safe-iframe DOM access is an existing supported boundary

The in-flow HTML proposal does **not** require weakening the current sandbox.

Current ViewRight safe preview already uses:

```text
sandbox="allow-same-origin"
NO allow-scripts
DOMPurify sanitization
strict CSP
parent-readable iframe DOM
```

This is exactly the environment needed for a parent-controlled in-frame editor host.

The safe frame may therefore support:

```text
parent reads iframe.contentDocument
parent locates exact source-backed target
parent mounts/destroys one EditorView in that document
```

without adding script authority to authored HTML.

The interactive preview is intentionally different:

```text
sandbox="allow-scripts"
NO allow-same-origin
opaque origin
page scripts active
```

The parent must **not** directly mount an editor into that interactive DOM.

So the security split is:

```text
Safe preview
→ same-origin, scriptless, sanitized
→ direct DOM/editor control allowed

Interactive preview
→ scripted, opaque-origin
→ read-only
→ Edit transitions to Safe mode first
```

Do not add `allow-same-origin` to the interactive iframe to simplify editing.

## 6.2.2 Parent/iframe editor ownership contract

Moving the HTML EditorView into the safe iframe removes geometry translation, but it introduces a real cross-document focus/lifecycle boundary.

This must be designed before CE-5 implementation.

The safe iframe is same-origin and directly parent-readable, so DOM access itself is not the unresolved problem.

The unresolved engineering surface is:

```text
parent React toolbar/session state
↔
EditorView + Selection living in iframe.contentDocument
```

### Ownership

Parent React owns:

```text
canonical HTML source
page revision
BlockDraft identity/state
active target identity
HtmlMutationPlan commit/inverse history
authoring toolbar presentation
properties/prompt presentation where appropriate
```

Safe iframe editor controller owns:

```text
one EditorView
iframe DOM host
iframe-local focus
iframe-local selection
local PM draft history
selection/formatting snapshot publication
destroy/restore of edited target DOM
```

Use a narrow imperative controller/ref. Do **not** require a React portal for the core editing surface.

Illustrative interface:

```ts
interface HtmlInFrameEditorController {
  focus(): void;
  toggleMark(...): void;
  changeBlockType(...): void;
  selectionState(): HtmlEditorToolbarState;
  serializeDraft(): string;
  destroy(mode: "restore" | "commit-handoff"): void;
}
```

Exact API may differ.

### Focus and selection

The EditorView's selection lives in the iframe document.

Required behavior:

```text
pointer interaction inside iframe
→ iframe EditorView owns focus/selection

parent toolbar mousedown
→ prevent default focus transfer
→ preserve iframe PM selection

toolbar command
→ dispatch against iframe EditorView
→ restore/focus EditorView when appropriate

keyboard shortcut inside iframe
→ reaches the same command/draft authority

selection change inside iframe
→ publishes compact formatting state to parent toolbar
```

Test this specifically in:

```text
Chromium browser QA
macOS WKWebView
Windows WebView2
```

Do not assume same-origin access implies identical focus behavior across WebViews.

### Lifecycle and iframe generations

The transient EditorView may not survive replacement of its iframe document.

Define one explicit generation rule:

```text
safe iframe document generation changes
→ destroy old EditorView/controller before or during handoff
→ stale controller may never dispatch into replacement document
```

While a block draft is active:

```text
ordinary draft typing
→ must NOT rebuild the safe iframe
```

On Done:

```text
serialize draft
→ destroy/hand off editor
→ commit canonical source once
→ rebuild/reconcile safe iframe from new canonical revision
```

On Cancel:

```text
destroy editor
→ restore original target or rebuild unchanged canonical safe frame
→ zero canonical write
```

On page navigation/source replacement/theme changes:

```text
explicitly decide whether the active session survives
or is resolved/discarded before iframe generation changes
```

No implicit stale-editor survival.

### CSS

Editor styles must exist inside the iframe document.

Do not rely on parent-document CSS selectors crossing the iframe boundary.

Install the minimal ViewRight editor CSS through the existing safe-frame styling/theme path or an explicit parent-injected `<style>` owned by the editor controller.

### Security

This contract does not change the sandbox:

```text
Safe:
allow-same-origin
no allow-scripts

Interactive:
allow-scripts
no allow-same-origin
```

Never add `allow-same-origin` to Interactive mode to simplify editor control.


## 6.3 In-flow editor host

Remove parent-window geometry overlays.

Current concepts to remove from edit placement:

```text
geometry prop on HtmlSafeBlockEditor
liveGeometry
fixed overlay positioning
parent coordinate translation
editor viewport clamping
overlay ResizeObserver
iframe geometry republishing solely for editor placement
target occlusion behind parent overlay
```

### Preferred mount contract

The editor uses the selected element's actual safe-iframe DOM slot.

```text
selected authored element
→ save exact DOM/source target snapshot
→ turn that element, or a same-tag replacement at the same DOM index, into the editor host
→ mount one block-scoped EditorView there
```

The host must preserve:

```text
outer tag
id/class/data/aria attributes
document position
width/margins
inherited typography
background/border
minimum original height
```

The host must not preserve a fixed height that prevents natural authoring expansion.

### ProseMirror mount options

A short implementation spike may choose the cheaper of these two techniques, subject to identical acceptance:

#### Option A — mount onto the actual target

Use:

```text
new EditorView({ mount: targetElement }, ...)
```

with a fragment schema whose top document content matches the target category.

Examples:

```text
paragraph/heading/link-like block
→ inline* fragment

section/div/article/blockquote/cell
→ block* or appropriate fragment
```

The existing target element remains the outer authored element.

#### Option B — same-tag in-flow replacement host

Replace the target with a same-tag host carrying the original authored attributes, mount the fragment editor inside it, and restore/rebuild from canonical source on close.

Not allowed:

```text
generic detached app-window overlay
same-tag element nested inside itself
wrapper that breaks authored CSS selectors without explicit mitigation
```

Choose by a code spike and browser fixtures, not by theoretical preference.

## 6.4 Live draft behavior

While editing:

```text
PM transactions
→ update BlockDraft
→ mutate only the safe iframe's editor host
→ canonical source remains unchanged
```

Block tag changes:

```text
H1 → H2
→ change live in-flow host immediately
→ preserve selection bookmark
→ update toolbar immediately
→ canonical source still H1
```

If changing tag requires replacing the host DOM element, remount/transfer the EditorView with a logical selection bookmark.

## 6.5 Done and Cancel

HTML retains explicit transaction boundaries.

### Cancel

```text
destroy transient EditorView
restore original DOM target or rebuild safe preview from unchanged canonical source
discard BlockDraft
zero canonical source writes
zero global history entries
```

### Done

```text
serialize current PM fragment
combine targetTag/attributes/structural session data
resolve target against current canonical revision
plan smallest safe HtmlMutationPlan
commit once
record one inverse/global history entry
rebuild or reconcile safe preview from committed canonical source
destroy transient editor
```

No pre-commit canonical write.

No duplicate preview/editor flash.

## 6.6 HTML undo model

During an active session:

```text
Mod-Z / Mod-Shift-Z
→ local transient PM draft history
```

After Done:

```text
global ViewRight undo
→ inverse HtmlMutationPlan
```

One action must never enter both histories as two independent user-visible operations.

Cancel discards local history with the draft.

## 6.7 HTML structural commands

Existing planners remain authority for:

```text
tag rename
attributes
links/images
wrap/unwrap/delete
table row/column operations
list item operations
```

Initial spatial migration may preserve current commit timing for structural commands, but every command must:

```text
operate on the exact source-backed target
avoid overlays
reconcile/reopen the in-flow editor predictably
```

Long-term preferred consistency:

```text
all controls presented inside one explicit edit session
→ staged in session where technically safe
→ Done commits once
→ Cancel discards
```

Do not block the in-flow migration on a big-bang structural-session rewrite.

## 6.7.1 Post-commit rendering: prefer local reconciliation when provably safe

Current HTML commit paths generally:

```text
commit canonical source
→ set applied source
→ regenerate/reload safe preview
```

and explicitly count a new preview generation / iframe load.

That is correct but potentially expensive for a one-block edit.

Once the editor itself lives in the safe iframe and already displays the committed draft, the preferred fast path is:

```text
Done
→ validate/commit canonical HtmlMutationPlan
→ reconcile the edited safe DOM target to the committed result
→ keep iframe document/scroll/assets alive
```

**only when equivalence can be proven cheaply.**

Do not make "never rebuild the iframe" an absolute rule.

A full safe-preview regeneration remains correct for cases such as:

```text
page/base/site-root changes
operations affecting external/local asset resolution
document shell/head changes
CSP/sanitization boundary changes
target identity cannot be re-resolved
structural mutations whose local DOM reconciliation is ambiguous
stale or externally replaced source
```

### Decision rule

For a local block mutation:

```text
committed mutation boundary is contained in currently edited safe target
AND
target still resolves uniquely
AND
sanitized committed fragment matches the editor/result contract
AND
operation does not affect document-level rendering/security state
→ local DOM reconcile

otherwise
→ rebuild safe preview from canonical source
```

This is a performance optimization behind correctness, not a second mutation authority.

`HtmlMutationEngine` remains the canonical write authority either way.

### Acceptance

Measure:

```text
one-paragraph Done
attribute edit
heading rename
table/list structural action
image src replacement
```

Record:

```text
source writes
preview generations
iframe loads
scroll movement
asset reloads
Done latency
```

The simplest one-block content/format edits should not require a full iframe rebuild once a safe reconciliation path is proven.


## 6.8 HTML session controller

The desktop proposal for a local `HtmlPageSession` is directionally correct:

```text
HtmlPageSession
├─ canonical source
├─ monotonic revision
├─ rendered revision
├─ active edit target/draft
└─ inverse history
```

However, it is **not a prerequisite** for fixing spatial continuity.

Migration rule:

```text
first remove overlay and prove in-flow behavior using current state authorities
then consolidate state only if duplicated coordination remains
```

Do not combine geometry removal with an uncontrolled rewrite of every HTML session path.

---

# 7. Shared authoring-toolbar architecture

The desktop proposal and the existing ViewRight primitives converge here.

Create or formalize one thin shell:

```text
DocumentToolbarShell
```

It owns only:

```text
row geometry
spacing
group separators
overflow behavior
sticky placement
focus-preserving interaction
accessibility labelling
compact responsive behavior
```

Format-local adapters/components provide actual controls:

```text
MarkdownCommandAdapter / Markdown toolbar composition
HtmlCommandAdapter / HTML toolbar composition
```

Do not build:

```text
universal command registry
universal selection model
universal table model
universal editor engine
```

Markdown toolbar state comes from the persistent Markdown EditorView.

HTML toolbar state comes from the one active transient iframe EditorView/controller.

The shell makes the surfaces visually consistent without merging their correctness models.

---

# 7.1 Markdown transaction intent and history grouping

The continuous surface requires an explicit transaction-intent bridge.

This is **not** a new history engine. `MarkdownDocumentCore` and `MarkdownHistory` already support:

```text
label
coalesceKey
isolateHistory
timestamp
origin
```

and already coalesce adjacent `Typing` / `Delete` commands under controlled rules.

However, current `MarkdownEditor.dispatchTransaction()` treats essentially every ordinary non-find ProseMirror document change as:

```text
label: Typing
coalesceKey: hybrid:typing
```

That is insufficient once code-fence attribute changes and native table structural commands become first-class.

Without correction, a row insertion, code-language change, or other structural action can be mislabeled as typing and may enter an inappropriate undo group.

## Required mechanism

Introduce one Markdown-local transaction intent meta contract, for example:

```ts
type MarkdownTransactionIntent = {
  label: MarkdownHistoryLabel;
  coalesceKey?: string;
  isolateHistory?: boolean;
};
```

The exact key/name is implementation-local.

Default behavior:

```text
plain text insertion
→ Typing
→ coalesceKey: hybrid:typing

plain deletion
→ Delete
→ coalesceKey: hybrid:delete

IME composition
→ Typing
→ composition-specific coalesce key

paste
→ Paste
→ isolated unless an existing tested policy says otherwise

format toggle
→ Format
→ isolateHistory: true

code language/meta change
→ BlockEdit or Format
→ isolateHistory: true

table row/column structural command
→ BlockEdit
→ isolateHistory: true

table cell ordinary typing
→ Typing
→ normal typing coalescing

find/replace
→ Replace
→ isolateHistory: true
```

Toolbar/native commands must attach this intent to the ProseMirror transaction they dispatch, or use an equivalent bounded command wrapper.

`dispatchTransaction()` then passes that intent into `commitPmTransactionToCore()`.

## Acceptance

One user-visible action must create one appropriate core history group.

Test at minimum:

```text
type "abc"
→ one coalesced typing undo group

insert table row
→ separate BlockEdit undo group

type in new cell
→ later Typing group

change code language
→ separate BlockEdit/Format group

type in code content
→ normal Typing group

undo sequence
→ exactly reverses those user actions once each
```

Do not enable a second ProseMirror history plugin for core-backed Markdown. The core remains the user-visible history authority.


## 7.2 Do not reintroduce duplicate ProseMirror history

Core-backed Markdown already has the correct high-level ownership:

```text
createStateFromCore()
→ no prosemirror-history plugin
→ Mod-Z / Mod-Y / Mod-Shift-Z call MarkdownDocumentCore undo/redo
```

The standalone/core-less compatibility path may still use ProseMirror history.

Therefore:

```text
DO NOT add a "remove duplicate PM history" migration ticket
```

unless current code materially changes before implementation.

The migration must preserve this invariant:

```text
core-backed Markdown
→ one user-visible history store: MarkdownHistory

core-less legacy/test surface
→ ProseMirror history allowed as its local authority
```

The new work is transaction **classification/grouping** (§7.1), not removing a second core-backed history store.

Add a regression test that native code/table work does not accidentally cause `history()` to be installed in the core-backed EditorState.


# 8. Source-fidelity tiers

Source fidelity must be explicit so it does not again become a reason to make content non-editable.

## Tier 1 — exact subrange patch

Use when reliable mapping exists.

Examples:

```text
Markdown code content
Markdown code info string
HTML text node
HTML attribute value
```

## Tier 2 — bounded semantic-block regeneration

Use when the structure changed or subrange mapping is not stable.

Examples:

```text
Markdown table row/column structural change
Markdown list restructuring
code fence widened for content safety
```

Required:

```text
regenerate only the owning block
preserve all source outside it exactly
preserve known syntax-style attrs where valid
produce readable Markdown
```

## Tier 3 — protected/raw fallback

Use only when ViewRight cannot safely represent or serialize the construct.

Required:

```text
in-flow editor
exact raw source
Done/Cancel
one bounded write
full source mode escape hatch
```

The classification decision is based on representability, not fear of source syntax.

---

# 9. Resource and performance contract

## Markdown

```text
one persistent ProseMirror EditorView per live Markdown pane
zero nested editors for ordinary code fences
native table editing inside the same EditorView
syntax highlighting lazy and bounded
at most one actively expanded protected NodeView editor
```

## HTML

```text
one safe iframe
at most one transient block EditorView
zero parent-window editor overlays
zero geometry observers used solely to track editor position
interactive iframe remains separate and read-only
```

## Shared

No new dependency is justified merely to imitate Typora.

ProseMirror already supplies the required transaction, NodeView, contentDOM, and table foundations.

---

# 9.1 Work-package sizing and risk

The migration should be scheduled as three independent work packages.

| Work package | Nature | Expected risk | Dependency |
|---|---|---|---|
| Markdown ordinary-table cleanup | Remove duplicate secondary surface; native PM table already exists | Low | None |
| Markdown native code-fence path | New schema/projection/serialization/patch/NodeView path | Medium | Independent of table cleanup |
| HTML in-frame placement | Move existing transactional PM editor into safe iframe flow | Medium | Independent of Markdown |

Recommended order:

```text
1. table cleanup
2. code-fence migration
3. HTML in-frame migration
```

Table cleanup gives the fastest UX correction and reduces obsolete geometry code before the larger code-fence work.

Do not put speculative line-count estimates into acceptance. Scope is controlled by files/invariants, not predicted LOC.

## 9.2 Large-document DOM containment is measurement-gated

Moving ordinary code from atomic raw blocks to editable `contentDOM` increases live DOM inside the persistent Markdown editor.

That makes large-document layout cost worth measuring, but **do not blindly add `content-visibility:auto` to ProseMirror blocks**.

Potential benefits:

```text
less layout/paint work for off-screen top-level blocks
lower first-paint cost in very large Markdown documents
```

Potential correctness risks:

```text
native selection/caret movement
ProseMirror posAtCoords / coordsAtPos behavior
find/highlight scrolling
scroll restoration
IME
accessibility tree behavior
printing/export
WKWebView/WebView2 differences
dynamic block-height estimation
```

Therefore this is an experiment after native code fences exist, not part of the initial correctness migration.

### Gate

Use representative large documents and compare:

```text
baseline continuous PM
vs
top-level content-visibility / containment prototype
```

Measure:

```text
first useful paint
typing latency
scroll frame time
selection/caret correctness
find navigation
memory
layout/paint time
```

Only adopt containment if it produces material measured benefit and passes interaction tests on both native WebViews.

If adopted:

```text
never hide/cull the active selection block
never create a second editor
keep intrinsic-size estimates stable enough to avoid scroll jumps
```

Do not implement full block virtualization or a parse worker solely because continuous editing exists; those remain separate evidence-gated mechanisms.


# 10. Serialized migration plan

Do not run native acceptance against the current overlay/form behavior as if it were final.

Amend the architecture first, then migrate.

## CE-0 — documentation truth

Add this file as:

```text
docs/format-architecture/14-CONTINUOUS-RICH-EDITING-AMENDMENT.md
```

Update:

```text
00-README.md
03-MARKDOWN-FINAL-SHAPE.md
04-HTML-FINAL-SHAPE.md
09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md
10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md
13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md
```

Mark current disruptive Markdown/HTML interaction acceptance as superseded, not PASS.

Do not delete historical evidence.

Suggested commit:

```text
docs(editing): adopt continuous rich-editing authority
```

## CE-1 — failing spatial-continuity tests

Before implementation, add tests that fail on current code.

Markdown:

```text
ordinary code fence is one native PM node
no separate code form appears
active small code height remains compact

ordinary table has no duplicate grid editor
no tableEditRange overlay
add row reflows next sibling
no overlap
```

HTML:

```text
editor host is inside safe iframe DOM
no fixed/absolute parent editor surface
editing growth moves following iframe sibling
toolbar row does not require geometry repositioning
Cancel restores target
Done commits once
```

Suggested commit:

```text
test(editing): define continuous spatial contracts
```

## CE-2 — remove ordinary Markdown table overlay

Remove ordinary-table:

```text
tableEditRange
onTableEditRequest
onTableEditClose
double-click open-grid route
geometry measurement
occlusion/hide logic
absolute/fixed editor surface
ordinary MarkdownTableEditor route
overlay-specific QA
```

Keep native cells and contextual commands.

Add row/column/align reflow tests.

Suggested commit:

```text
refactor(markdown): keep ordinary tables on the native surface
```

## CE-2A — Markdown transaction intent/history contract

Before expanding the native node set, stop treating every PM document change as generic typing.

Implement the transaction-intent metadata described in §7.1 and lock:

```text
typing coalesces
table structural command isolates
format command isolates
paste/replace semantics are explicit
one action = one core history group
```

This ticket may land before or immediately after ordinary-table overlay removal, but must land before native code-fence language/meta commands are considered complete.

Suggested commit:

```text
fix(markdown): preserve semantic undo groups for native commands
```


## CE-3 — native Markdown code fence

Implement:

```text
code_fence schema node
raw-fence metadata extraction
projection
PM-to-source patching
compact NodeView with contentDOM
language transaction
highlight decorations
paste/keymap behavior
source-fidelity tests
```

Then remove ordinary fenced code from protected routing.

Suggested commits:

```text
feat(markdown): add native editable code fences
refactor(markdown): retire ordinary code-block forms
```

## CE-3A — code-fence performance admission gate

Before ordinary fenced code is declared complete, run the code-specific performance corpus from §§5.2.1–5.2.2.

Required proof:

```text
single-character edits use the direct content-range fast path
large fence typing does not serialize the full fence
highlighting is asynchronous relative to the text commit
cold mount does not eagerly highlight all off-screen fences
highlight cache is bounded
stale highlight jobs are discarded
```

If the new path materially violates the current Markdown input-latency/cold-open contract:

```text
fix the new code-fence mechanism
```

Do not relax the global performance contract to admit it.

Suggested commit:

```text
perf(markdown): bound native code-fence highlighting
```


## CE-4 — protected Markdown editors in flow

Migrate remaining protected editors one construct at a time.

Priority:

```text
raw fallback
Mermaid
block math
other semantic/opaque blocks
```

Do not convert a construct to protected unless necessary.

Suggested commit family:

```text
refactor(markdown): keep protected block editors in flow
```

## CE-5A — HTML cross-document editor design gate

Before writing the in-frame spike, write a short implementation note in the same commit describing:

```text
parent React ownership
iframe EditorView/controller ownership
focus-transfer behavior
selection publication
toolbar command dispatch
iframe generation invalidation
Done handoff
Cancel restoration
CSS injection
safe-vs-interactive security boundary
```

The note should be approximately a page, not a new architecture book.

Add failing tests/mocks for the controller lifecycle where feasible before the browser spike.

This gate exists because a spike proves that one mounting technique works; it does not by itself define who owns focus, selection, stale controller invalidation, and teardown.

Suggested commit:

```text
docs(html): define in-frame editor focus and lifecycle seam
```


## CE-5 — HTML frame-side in-flow editor spike

Build the smallest prototype on:

```text
p
h1/h2
div
td
```

Prove:

```text
same DOM slot
authored styles
selection
IME
clipboard
growth/reflow
tag rename
Cancel
Done
source fidelity
```

Choose mount Option A or B from evidence.

No broad state rewrite.

Suggested commit:

```text
spike(html): mount safe block editor in document flow
```

The spike must either become production-quality with tests or be removed. Do not leave a second hidden path.

## CE-6 — remove HTML overlay infrastructure

After the in-flow path passes:

```text
remove geometry prop/liveGeometry
remove fixed overlay CSS
remove parent coordinate translation for editing
remove geometry ResizeObserver loop
remove target-occlusion workaround
remove overlay-specific tests
```

Keep bridge behavior needed for target identity, links, scroll, and other non-editor concerns.

Suggested commit:

```text
refactor(html): move safe block editing into iframe flow
```

## CE-6A — HTML post-commit reconcile experiment

After in-frame editing is stable, measure the current full-preview regeneration cost on simple Done operations.

If material:

```text
implement the §6.7.1 safe local reconciliation path
```

Start with the narrowest case:

```text
text/mark change within the same resolved target
```

Then consider:

```text
heading rename
local attributes
```

Do not start with table/list/image structural mutations.

Stop expanding the reconcile path once the remaining rebuild cost is not material.

Suggested commit only if justified:

```text
perf(html): keep safe preview live after local block commits
```


## CE-7 — optional HTML session consolidation

Only after spatial behavior is stable, evaluate whether a local `HtmlPageSession` materially simplifies remaining coordination.

Decision gate:

```text
does it remove multiple real owners/workarounds
without replacing proven mutation/draft authorities?
```

If not, stop.

## CE-8 — shared toolbar shell

Extract/finalize the thin shell only after both real surfaces use it.

Suggested commit:

```text
refactor(editing): share authoring toolbar shell
```

## CE-9 — native acceptance

Run macOS WKWebView first, then unsigned packaged Mac, then Windows/WebView2 when available.

Do not call the amendment complete from jsdom geometry assertions alone.

## CE ticket status record (2026-10-17)

Source-only audit: this doc, `00-README.md`, `13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`, `state.md`, and journey names in `scripts/qa-e2e-journeys.json`. No builds, tests, or receipt files were run or opened. Journey names are cited as `scripts/qa-e2e-journeys.json` entries; no listed journey names a CE spatial-continuity, code-fence, table-overlay, or in-flow HTML assertion. `OPEN` means no evidence in these sources, not that the work is known to be absent.

| Ticket | Status | Evidence (path:line or journey) | Gap / prohibited claim |
|---|---|---|---|
| CE-0 documentation truth | **FAIL** | `00-README.md` row fixed in this edit (was PASS). `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md:137-138` still lists direct table and whole-table block editing as PASS; `10` line 6 carries the superseded statuses. | `10` not amended in this edit; `03`, `04`, `09` not checked. Do not treat `00-README` agreeing with `14` as CE-0 closure. |
| CE-1 failing spatial-continuity tests | **OPEN** | No journey in `scripts/qa-e2e-journeys.json` names code-fence single-node, table-no-overlay, or HTML iframe-host contracts. | No failing-before-fix evidence recorded. |
| CE-2 remove ordinary Markdown table overlay | **PASS** | `13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md:133` (CE-9 native receipt `ce9-markdown-native.json`, 2026-08-23): native table editing without overlay or duplicate grid. | Row/column/align reflow tests named in CE-2 are not evidenced. Stale PASS rows in `00-README` and `10` (`10:138`) conflict with this record. |
| CE-2A Markdown transaction intent/history | **OPEN** | `13:133` mentions exact undo only; no journey names typing coalescing or table/format isolation. | Intent metadata and grouping contract not evidenced. |
| CE-3 native Markdown code fence | **PASS** | `13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md:133`: in-flow ordinary fenced-code editing, language change preserving selection, exact undo (macOS WKWebView). | Source-fidelity tests not named in journeys. Evidence is native receipt only. |
| CE-3A code-fence performance admission | **OPEN** | No perf corpus or receipt for §§5.2.1–5.2.2 found in `13` or `10`. | Fast path, async highlight, and cache bounds unproven. |
| CE-4 protected editors in flow | **OPEN** | Mermaid in-flow Cancel/Done only, `13:133`. | Raw fallback and block math not evidenced. |
| CE-5A HTML in-frame design gate | **PASS** | `CE-5A-HTML-IN-FRAME-EDITOR-SEAM.md` exists (dated 2026-08-23). | Design note only. Failing controller-lifecycle tests the gate asks for are not evidenced. |
| CE-5 HTML frame-side in-flow spike | **OPEN** | `13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md:12`: HTML in-flow editor "Neither is claimed here yet." | No spike evidence. Journey `runHtmlDraftCancelAndDone` (`scripts/qa-e2e-journeys.json`) predates in-flow proof and does not prove placement. |
| CE-6 remove HTML overlay infrastructure | **OPEN** | Depends on CE-5. `10:142` still describes overlay geometry as PASS. | Overlay removal not evidenced. |
| CE-6A HTML post-commit reconcile | **OPEN** | No measurement of full-preview regeneration cost in these sources. | Conditional ticket; no decision recorded. |
| CE-7 optional HTML session consolidation | **OPEN** | No decision-gate record. | Not reached. |
| CE-8 shared toolbar shell | **OPEN** | `00-README.md` "Shared toolbar primitives" PASS is not shell extraction evidence. | Shell not evidenced as extracted. |
| CE-9 native acceptance | **OPEN** | Markdown macOS WKWebView PASS, `13:133`. HTML native not claimed, `13:12`. Windows NOT RUN, `13:125`. | Amendment requires macOS, then unsigned packaged Mac, then Windows/WebView2. Only the macOS Markdown leg is recorded. |

No CE ticket is marked SUPERSEDED. The superseded items are the pre-amendment Markdown whole-table overlay and HTML fixed-overlay statuses named in §0 (lines 55-61), which apply to the old UX, not to a CE ticket.

---

# 11. Acceptance matrix

## Markdown code

```text
[ ] Fenced code is a native non-atomic PM node.
[ ] Clicking code places a caret in the same visible block.
[ ] No separate React form opens.
[ ] No Done/Cancel for ordinary code.
[ ] Two-line code remains compact.
[ ] Language uses a compact control.
[ ] Language change preserves selection.
[ ] Typing patches code content only or falls back to one block.
[ ] Fence style is preserved where valid.
[ ] Syntax highlight does not create a second editor.
[ ] Undo reverses code edits exactly once.
```

Geometry:

```text
active block top ≈ inactive block top
active block width ≈ inactive block width
height delta <= compact control delta + actual content delta
following sibling never overlaps
```

## Markdown table

```text
[ ] Cell click edits directly.
[ ] Tab traverses cells.
[ ] Row/column/alignment use native table transactions.
[ ] No ordinary-table duplicate grid.
[ ] No table overlay.
[ ] No table-wide Done/Cancel.
[ ] Add row moves following content down.
[ ] Wide table scrolls inside its rail.
[ ] Exact source remains an advanced action.
[ ] Outside-table source bytes remain exact.
[ ] Undo reverses table operations exactly once.
```

## Protected Markdown

```text
[ ] Only unsupported/unsafe constructs are protected.
[ ] Editor swaps inside the same NodeView.
[ ] NodeView remains in normal flow.
[ ] Cancel writes zero bytes.
[ ] Done writes once.
[ ] No unrelated content is covered.
```

## HTML

```text
[ ] Safe target editor is inside the safe iframe.
[ ] Editor occupies the selected element's flow slot.
[ ] No fixed/absolute parent editor.
[ ] No geometry translation is needed for editor placement.
[ ] Original tag/attributes/styles are represented.
[ ] Content growth moves following HTML content.
[ ] H1→H2 updates live before Done.
[ ] Canonical source remains unchanged before Done.
[ ] Cancel restores original DOM/source.
[ ] Done creates one bounded mutation/history entry.
[ ] Toolbar controls the iframe editor without stealing selection.
[ ] Interactive scripted mode remains read-only.
[ ] Edit request from interactive mode transitions to safe authoring.
[ ] One transient HTML EditorView maximum.
```

---

# 12. Explicit removals after migration

The following should not remain as dormant ordinary-content alternatives.

Markdown:

```text
ordinary code → MarkdownCodeBlockEditor
ordinary table → MarkdownTableEditor overlay
ordinary table double-click → duplicate editor
table editor geometry/occlusion state
ordinary block form-specific acceptance
```

HTML:

```text
fixed HtmlSafeBlockEditor placement
geometry/liveGeometry editor props/state
editor-position ResizeObserver coordination
parent coordinate re-projection for authoring placement
editor viewport-clamping logic
```

A fallback may remain only when its unsupported-input classification and route are explicit.

---

## Additional Markdown code-cutover files

The code-fence migration must explicitly inspect and update, where applicable:

```text
src/documents/markdown/markdownHybridMarkdown.ts
  MDAST code → native code_fence instead of raw_block

src/documents/markdown/markdownHybridSchema.ts
  add native code_fence

src/documents/markdown/pmMarkdownSerialize.ts
  remove/update any code classification that assumes protected/raw ownership

src/documents/markdown/projection/*
  source attrs and bounded patch mapping

src/documents/markdown/blockEditing/protectedBlockKind.ts
  remove/re-scope generic protected "code"

src/documents/markdown/blockEditing/ProtectedBlockHost.tsx
  ordinary code must no longer route to MarkdownCodeBlockEditor

src/documents/markdown/blockEditing/code/MarkdownCodeBlockEditor.tsx
  remove after no valid ordinary caller remains, or retain only as explicitly named unsupported fallback
```

For tables, inspect the same projection/protected route to ensure:

```text
native editable table
≠ protected fallback table
```

and that only the fallback class can reach any dedicated table form.

# 13. Non-goals

This amendment does not require:

```text
replacing ProseMirror
making Markdown source non-canonical
making HTML DOM canonical
whole-document HTML ProseMirror
merging Markdown and HTML schemas
removing all Done/Cancel from HTML
making every exotic Markdown construct native immediately
rewriting DOCX/PDF/image/TXT
adding CI or GitHub Actions
```

---

# 14. Definition of done

The architecture correction is complete only when:

```text
ordinary Markdown code edits in place
ordinary Markdown tables edit in place
content below reflows naturally
no ordinary Markdown editor duplicates its rendered block
protected Markdown editors are exceptional and in-flow
HTML safe editing occurs at the selected element's iframe position
HTML retains transactional Done/Cancel
no HTML parent overlay or geometry tracking remains for editor placement
one block always has one visible editing surface
one user action enters one appropriate undo history
source outside the changed boundary remains exact
native installed interaction confirms continuity
```

The final product should feel like one document being edited—not a reader repeatedly replaced by forms.

---

# 15. Final architectural statement

ViewRight does not need a new rich-text engine.

It needs a corrected use of ProseMirror:

```text
Markdown:
persistent full-document ProseMirror
+ native code/tables
+ bounded source patches

HTML:
transient block ProseMirror
+ mounted in the safe iframe's real document flow
+ transactional source commit

Shared:
toolbar shell
+ spatial continuity
+ one visible surface per block

Format-local:
schemas
parsers
source maps
serializers
mutation engines
draft semantics
security boundaries
```

Source fidelity remains a correctness constraint.

Content that passes the tested representability contract must not be made non-editable merely because exact source bytes exist.

Content that fails that contract may fall back, per block, to the explicit lossless in-flow protected path.
