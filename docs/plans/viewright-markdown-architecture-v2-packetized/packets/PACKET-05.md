# Packet 05 — Analysis, diagnostics, validators, and brokered local inspection

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-04.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 06.

**Original combined-dispatch section:** 15

---

**Total elapsed-clock budget:** 420 minutes  
**File ceiling:** 26 changed + created files  
**Changed-line ceiling:** 3,500 insertions + deletions  
**Inputs:** Packets 01–04; `parseMarkdown.ts`, source map indexes, `sourceFormatting.ts`, `TxtEditor.tsx`, `CodeBlock.tsx`, `Math.tsx`, `MermaidBlock.tsx`, Rust `commands/common.rs`, `commands/html_assets.rs`, `path_broker.rs`, `documents.rs`, `lib.rs`, `tauriBridge.ts`  
**Expected code volume:** 2,650 lines at 7 lines/minute = 379 typing minutes; inspect 16, baseline 8, tests 13, verification/report 4.

## 15.1 Fixed plan

```text
0–16: inspect parser/source-map, source lint, renderer validators, and PathBroker patterns
16–24: run core/projection and Rust baseline tests
24–403: implement pure analysis, async validators, inspection command, issue UI, and CM diagnostics
403–416: run focused frontend/Rust tests and repair
416–420: report and update ledger
```

## 15.2 Create frontend files

```text
src/documents/markdown/analysis/types.ts
src/documents/markdown/analysis/analyzeMarkdown.ts
src/documents/markdown/analysis/analyzeMarkdown.test.ts
src/documents/markdown/analysis/validateMarkdown.ts
src/documents/markdown/analysis/validateMarkdown.test.ts
src/documents/markdown/analysis/inspectionTypes.ts
src/documents/markdown/analysis/inspectMarkdown.ts
src/documents/markdown/analysis/inspectMarkdown.test.ts
src/documents/markdown/analysis/markdownIssueCodeMirror.ts
src/documents/markdown/analysis/useMarkdownAnalysis.ts
src/documents/markdown/analysis/MarkdownIssuesPanel.tsx
src/documents/markdown/analysis/MarkdownIssuesPanel.test.tsx
src/documents/markdown/codeLanguages.ts
```

Create Rust:

```text
src-tauri/src/commands/markdown_resources.rs
```

Modify command registration, bridge, split pane, source editor diagnostics, and renderer validator exports.

## 15.3 Issue contracts

```ts
export type MarkdownIssueSeverity = "error" | "warning" | "info";

export type MarkdownIssueCode =
  | "md.heading.skipped-level"
  | "md.heading.multiple-h1"
  | "md.heading.duplicate-id"
  | "md.link.missing-target"
  | "md.link.missing-anchor"
  | "md.image.missing-target"
  | "md.image.missing-alt"
  | "md.image.embedded-data"
  | "md.footnote.missing-definition"
  | "md.footnote.unused-definition"
  | "md.fence.unclosed"
  | "md.code.unknown-language"
  | "md.table.malformed"
  | "md.math.invalid"
  | "md.mermaid.invalid"
  | "md.html.blocked"
  | "md.trailing-whitespace"
  | "md.frontmatter.invalid";

export type MarkdownQuickFix =
  | {
      kind: "command";
      title: string;
      label: string;
      origin: "quick-fix";
      edits: readonly MarkdownTextEdit[];
      preserveNodeIds?: readonly MarkdownNodeId[];
    }
  | {
      kind: "action";
      title: string;
      action:
        | "persist-data-image"
        | "pick-link-target"
        | "open-properties";
      nodeId?: MarkdownNodeId;
    };

export interface MarkdownIssue {
  id: string;
  code: MarkdownIssueCode;
  severity: MarkdownIssueSeverity;
  message: string;
  range: MarkdownSourceRange;
  nodeId?: MarkdownNodeId;
  relatedPath?: string;
  quickFixes?: readonly MarkdownQuickFix[];
}
```

Issue ID:

```ts
`${code}:${nodeId ?? "none"}:${range.from}:${range.to}`
```

No issue object stores an executable callback.

## 15.4 Pure analysis

```ts
export interface MarkdownAnalysis {
  revision: number;
  headings: readonly MarkdownSourceNode[];
  references: readonly MarkdownReferenceEntry[];
  footnoteReferences: readonly MarkdownFootnoteEntry[];
  footnoteDefinitions: readonly MarkdownFootnoteEntry[];
  syntaxIssues: readonly MarkdownIssue[];
}
```

`analyzeMarkdown(snapshot)`:

- uses `snapshot.logicalSource` and `snapshot.sourceMap`;
- does not call the filesystem;
- may call `parseToTree` only for mdast values not represented in source map;
- detects:
  - skipped heading levels;
  - multiple H1;
  - duplicate generated IDs;
  - missing image alt;
  - missing/unused footnotes;
  - trailing whitespace;
  - obvious unclosed fences;
  - obvious malformed table row counts;
  - raw HTML info when safe HTML is off;
- provides exact logical ranges;
- sorts by range, severity, code;
- never throws.

## 15.5 Local URL classification

One owner:

```text
src/documents/markdown/analysis/markdownUrls.ts
```

```ts
export function isLocalMarkdownReference(rawUrl: string): boolean;
export function splitMarkdownUrl(
  rawUrl: string,
): { pathPart: string; fragment: string | null };
```

No duplicate local-reference regex remains in `renderNodes.tsx`; it imports this owner.

## 15.6 Math, Mermaid, and code validation

Export lazy pure validators:

```ts
export async function validateKatex(
  value: string,
  displayMode: boolean,
): Promise<string | null>;

export async function validateMermaid(
  code: string,
): Promise<string | null>;

export function normalizeMarkdownCodeLanguage(
  lang: string | null,
): string | null;

export function isKnownMarkdownCodeLanguage(
  lang: string | null,
): boolean;
```

Requirements:

- KaTeX: `throwOnError: true`, `trust: false`, `output: "htmlAndMathml"`.
- Mermaid: reuse the existing singleton loader and strict configuration; `parse` only.
- Cache results by exact value.
- Unknown language is info and does not block rendering.
- Async results carry source revision; stale results are discarded.

## 15.7 Rust inspection types

```rust
const MAX_INSPECTION_REQUESTS: usize = 128;
const MAX_MARKDOWN_TARGET_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownResourceRequest {
    pub raw_url: String,
    pub need_text: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownResourceResult {
    pub raw_url: String,
    pub path_part: String,
    pub exists: bool,
    pub is_file: bool,
    pub format: Option<String>,
    pub granted_path: Option<String>,
    pub text: Option<String>,
    pub error: Option<String>,
}
```

Command:

```rust
#[tauri::command]
pub async fn inspect_markdown_resources(
    document_path: String,
    requests: Vec<MarkdownResourceRequest>,
    broker: State<'_, PathBroker>,
) -> Result<Vec<MarkdownResourceResult>, ViewRightError>
```

## 15.8 Inspection containment

For every request:

1. authorize `document_path`;
2. canonicalize its parent root;
3. strip fragment/query;
4. percent-decode valid `%HH` only;
5. reject NUL, absolute, UNC, drive, scheme, empty, and root-relative paths;
6. join and canonicalize target;
7. require canonical target under canonical root;
8. require regular file;
9. determine format;
10. grant target;
11. return text only for `.md`, `.markdown`, or `.mdx` when requested and under cap;
12. return per-item error for missing/denied references;
13. run filesystem work in `spawn_blocking`.

Symlinks outside root are rejected.

Ordinary inspection is batch-only and does not scan directories.

## 15.9 Bridge

```ts
export async function inspectMarkdownResources(
  documentPath: string,
  requests: readonly MarkdownResourceInspectionRequest[],
): Promise<MarkdownResourceInspectionResult[]>;
```

React components do not invoke Rust directly.

## 15.10 Inspection analysis

`inspectMarkdown(documentPath, analysis)`:

- sends only local references;
- deduplicates raw URLs;
- requests target text only for fragments on Markdown-like targets;
- validates same-document fragments without Rust;
- validates target fragments using `analyzeMarkdown` on target text;
- distinguishes inspection failure from missing file;
- returns immutable map by raw URL.

## 15.11 Analysis hook

```ts
export interface MarkdownAnalysisState {
  analysis: MarkdownAnalysis;
  inspection: MarkdownInspection;
  issues: readonly MarkdownIssue[];
  pending: boolean;
  inspectionError: string | null;
  refresh(): void;
}
```

Behavior:

- pure analysis synchronous/memoized by snapshot revision;
- filesystem inspection debounced 350 ms;
- KaTeX/Mermaid validation debounced 250 ms;
- monotonic request IDs;
- stale results discarded;
- untitled docs skip filesystem inspection;
- inspection failure is one panel banner, not many false missing-target issues.

## 15.12 CodeMirror diagnostics

Add optional external diagnostics to `TxtEditor`.

Core-controlled Markdown CodeMirror receives issues converted to CM diagnostics. Offsets are already logical and therefore align.

When issues change:

- update a ref;
- call `forceLinting(view)`;
- do not rebuild editor state.

Remove Markdown trailing-whitespace duplication from `sourceDiagnostics` when external Markdown issues are supplied.

## 15.13 Issue panel and command application

Panel props:

```ts
interface MarkdownIssuesPanelProps {
  snapshot: MarkdownDocumentSnapshot;
  issues: readonly MarkdownIssue[];
  pending: boolean;
  inspectionError: string | null;
  onJump(issue: MarkdownIssue): void;
  onRunAction(fix: Extract<MarkdownQuickFix, { kind: "action" }>): void;
  onRefresh(): void;
}
```

Command quick fix:

```ts
const command: MarkdownCommand = {
  id: `quick-fix:${crypto.randomUUID()}`,
  label: fix.label,
  origin: "quick-fix",
  expectedRevision: snapshot.revision,
  edits: fix.edits,
  isolateHistory: true,
  preserveNodeIds: fix.preserveNodeIds,
};
const result = core.apply(command);
```

If the snapshot changed, result is stale; show `Document changed; refresh issues first`.

UI requirements:

- button `issues N`;
- grouped severity;
- line/column;
- exact source jump;
- keyboard navigation;
- retry banner;
- `no-print` and `data-vr-export-ignore`.

## 15.14 Tests

Frontend:

- exact issue ranges;
- duplicate URL occurrences;
- async stale suppression;
- same-doc anchor;
- target anchor;
- inspection failure distinction;
- CodeMirror diagnostics update without remount;
- stale quick fix rejected;
- issue panel accessibility.

Rust:

- sibling/nested target;
- missing target;
- `../`;
- absolute/drive/UNC;
- symlink escape;
- fragment stripping;
- text cap;
- request cap.

## 15.15 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/analysis/analyzeMarkdown.test.ts \
  src/documents/markdown/analysis/validateMarkdown.test.ts \
  src/documents/markdown/analysis/inspectMarkdown.test.ts \
  src/documents/markdown/analysis/MarkdownIssuesPanel.test.tsx \
  src/documents/txt/TxtEditor.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm verify:rust
pnpm qa:browser
pnpm qa:browser:stop
```

## 15.16 Acceptance criteria

- Diagnostics derive from one core snapshot.
- Source gutter and issue panel agree.
- Async results cannot overwrite a newer revision.
- Filesystem checks remain brokered and contained.
- Quick fixes are revision-checked core commands.
- No folder scan exists.

---

