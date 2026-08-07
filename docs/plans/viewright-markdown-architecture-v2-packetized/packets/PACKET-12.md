# Packet 12 — Canonical rendered export, rich clipboard, and print

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-11.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 13.

**Original combined-dispatch section:** 22

---

**Total elapsed-clock budget:** 420 minutes  
**File ceiling:** 26 changed + created files  
**Changed-line ceiling:** 3,450 insertions + deletions  
**Inputs:** Packets 03–11; `MarkdownView.tsx`, `MarkdownEditor.tsx`, `MarkdownSplitPane.tsx`, `renderNodes.tsx`, `SemanticBlock`, `CodeBlock.tsx`, `Math.tsx`, `MermaidBlock.tsx`, `SafeMarkdownHtml.tsx`, `exportMarkdown.ts`, `documentPrinting.ts`, `App.tsx`, `DocumentRouter.tsx`, `DocumentRouterTable.tsx`, File-menu/command-palette code  
**Expected code volume:** 2,650 lines at 7 lines/minute = 379 typing minutes; inspect 16, baseline 8, tests 13, verification/report 4.

## 22.1 Fixed plan

```text
0–16: inspect canonical renderers, asynchronous render lifecycles, current export, print, clipboard, and active-pane registration
16–24: run renderer/export/print baseline tests
24–403: implement export tracker, canonical export document, DOM snapshot, active API, and UI routing
403–416: run focused tests and repair packet-caused failures
416–420: report and update ledger
```

## 22.2 Create files

```text
src/documents/markdown/export/markdownExportTypes.ts
src/documents/markdown/export/MarkdownRenderTracker.tsx
src/documents/markdown/export/MarkdownRenderTracker.test.ts
src/documents/markdown/export/MarkdownExportDocument.tsx
src/documents/markdown/export/exportSnapshotDom.ts
src/documents/markdown/export/exportSnapshotDom.test.ts
src/documents/markdown/export/renderMarkdownExport.tsx
src/documents/markdown/export/renderMarkdownExport.test.tsx
src/documents/markdown/export/markdownExportApi.ts
src/documents/markdown/export/markdownStandaloneHtml.ts
src/documents/markdown/export/markdownStandaloneHtml.test.ts
```

Modify the existing renderer and UI files named in the packet inputs. Do not create a second renderer.

## 22.3 Export contracts

```ts
export type MarkdownExportTheme = "current" | "light";

export interface MarkdownExportRequest {
  snapshot: MarkdownDocumentSnapshot;
  fallbackTitle: string;
  theme: MarkdownExportTheme;
  remoteImages: "preserve" | "omit";
}

export interface MarkdownExportSnapshot {
  revision: number;
  title: string;
  htmlDocument: string;
  htmlFragment: string;
  plainText: string;
  warnings: readonly string[];
}

export interface MarkdownExportApi {
  getRevision(): number;

  createSnapshot(
    options?: Partial<
      Pick<MarkdownExportRequest, "theme" | "remoteImages">
    >,
  ): Promise<MarkdownExportSnapshot>;
}
```

Defaults:

```ts
theme: "light",
remoteImages: "preserve",
```

The API captures a `MarkdownDocumentSnapshot` at invocation. Later edits do not change an in-progress export. The exported result records that revision.

## 22.4 Canonical document body

Refactor read-only Markdown rendering into one component:

```ts
export interface MarkdownDocumentBodyProps {
  snapshot: MarkdownDocumentSnapshot;
  documentPath?: string;
  devMode?: boolean;
  showOutline?: boolean;
  showBackToTop?: boolean;
  interactiveTasks?: boolean;
  safeHtmlEnabled: boolean;
  exportMode?: boolean;
  onOpenPath?: (path: string) => void;
  onSourceJump?: (line: number) => void;
  onPreviewLineChange?: (line: number) => void;
}

export function MarkdownDocumentBody(
  props: MarkdownDocumentBodyProps,
): ReactNode;
```

Rules:

1. Parse `snapshot.logicalSource` through `parseToTree`.
2. Use existing detectors.
3. Use existing `renderNodes`, `SemanticBlock`, footnotes, heading slugs, KaTeX, Mermaid, Shiki, and safe-HTML component.
4. Use source-map node IDs for React keys where possible.
5. Never read ProseMirror DOM to build export.
6. Never execute MDX or raw HTML scripts.
7. `MarkdownView` wraps this body with search, source-jump, scroll synchronization, optional outline, and back-to-top.
8. `MarkdownExportDocument` uses the same body without interactive app controls.
9. The hybrid editor remains a separate editable projection; export does not clone it.

The current plain read-only Markdown view and export must not carry separate markdown-to-React logic after this packet.

## 22.5 Export render tracker

```ts
export class MarkdownRenderTracker {
  private pending = new Map<number, string>();
  private errors: string[] = [];
  private nextId = 1;
  private revision = 0;

  begin(label: string): () => void {
    const id = this.nextId++;
    this.pending.set(id, label);
    this.revision++;
    let finished = false;

    return () => {
      if (finished) return;
      finished = true;
      this.pending.delete(id);
      this.revision++;
    };
  }

  fail(label: string, error: unknown): void {
    this.errors.push(
      `${label}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    this.revision++;
  }

  snapshot(): {
    pending: number;
    pendingLabels: string[];
    revision: number;
    errors: string[];
  } {
    return {
      pending: this.pending.size,
      pendingLabels: [...this.pending.values()],
      revision: this.revision,
      errors: [...this.errors],
    };
  }
}

export const MarkdownRenderTrackerContext =
  createContext<MarkdownRenderTracker | null>(null);
```

`waitForStableMarkdownRender(tracker, timeoutMs)`:

1. observes no faster than animation frames;
2. requires `pending === 0`;
3. requires the same tracker revision for two consecutive animation frames;
4. resolves with tracker errors;
5. rejects after exactly 10,000 ms in production use;
6. names pending labels in the timeout error;
7. cancels its timer/frame when settled.

## 22.6 Instrument asynchronous renderers

Use the tracker in:

- `CodeBlock.tsx`;
- `Math.tsx`;
- `MermaidBlock.tsx`;
- local-image loading in `renderNodes.tsx`;
- `SafeMarkdownHtml.tsx`.

Pattern:

```ts
const tracker = useContext(MarkdownRenderTrackerContext);

useEffect(() => {
  const finish = tracker?.begin("KaTeX");
  let cancelled = false;

  void renderWork()
    .catch((error) => {
      if (!cancelled) tracker?.fail("KaTeX", error);
    })
    .finally(() => finish?.());

  return () => {
    cancelled = true;
    finish?.();
  };
}, [tracker, value]);
```

Also expose:

```html
data-vr-export-state="loading|ready|error"
```

No tracker exists during an ordinary user render, so normal behavior remains unchanged.

## 22.7 Export document

```tsx
export function MarkdownExportDocument({
  snapshot,
  documentPath,
  tracker,
  safeHtmlEnabled,
}: {
  snapshot: MarkdownDocumentSnapshot;
  documentPath?: string;
  tracker: MarkdownRenderTracker;
  safeHtmlEnabled: boolean;
}) {
  return (
    <MarkdownRenderTrackerContext.Provider value={tracker}>
      <MarkdownDocumentBody
        snapshot={snapshot}
        documentPath={documentPath}
        showOutline={false}
        showBackToTop={false}
        interactiveTasks={false}
        safeHtmlEnabled={safeHtmlEnabled}
        exportMode
      />
    </MarkdownRenderTrackerContext.Provider>
  );
}
```

Export-mode behavior:

- task states remain visible but noninteractive;
- details/FAQ-like collapsible content is expanded;
- sortable tables render source order with controls removed;
- callout collapse is expanded;
- links remain links;
- no source-jump behavior;
- no editor controls;
- no state mutation;
- no local folder index.

## 22.8 Hidden render host

`renderMarkdownExport(request)`:

1. enqueue through a module-level single-export queue;
2. create one offscreen host under `document.body`;
3. styles:
   ```css
   position: fixed;
   left: -100000px;
   top: 0;
   width: 960px;
   min-height: 1px;
   opacity: 0;
   pointer-events: none;
   z-index: -1;
   ```
4. never use `display:none` or `visibility:hidden`;
5. apply requested theme attribute/class;
6. create React root;
7. render `MarkdownExportDocument`;
8. await an explicit mounted callback;
9. await `document.fonts.ready`, bounded by 2,000 ms;
10. await stable render, bounded by 10,000 ms;
11. await each image `decode()`, bounded by 5,000 ms per image;
12. clone only the export article;
13. transform clone;
14. build HTML fragment/document/plain text;
15. in `finally`, unmount root and remove host;
16. never leak a host after success, rejection, or timeout.

Queue:

```ts
let exportQueue: Promise<void> = Promise.resolve();

function enqueueExport<T>(run: () => Promise<T>): Promise<T> {
  const result = exportQueue.then(run, run);
  exportQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
```

## 22.9 Snapshot DOM transformation

```ts
export interface ExportDomResult {
  fragment: string;
  warnings: readonly string[];
}

export function snapshotMarkdownDom(
  liveArticle: HTMLElement,
  options: {
    remoteImages: "preserve" | "omit";
  },
): ExportDomResult;
```

Transform in this exact order:

1. deep clone;
2. remove `[data-vr-export-ignore]`, `.no-print`, `script`, `style`, and `template`;
3. remove interactive editor/copy/sort/hover controls;
4. remove `contenteditable`, `spellcheck`, `tabindex`, event attributes, and internal `data-vr-*`;
5. replace checkboxes with static `☑` / `☐` spans carrying accessible labels;
6. expand `<details>`;
7. retain sanitized Mermaid inline SVG and add a `<title>` when absent;
8. retain KaTeX visible HTML and MathML;
9. mark visible KaTeX HTML `aria-hidden="true"` and expose MathML;
10. retain Shiki-generated inline styles and code text;
11. handle images:
    - data URL: retain;
    - relative URL: error, because canonical renderer should have resolved it;
    - remote preserve: retain and warn;
    - remote omit: replace with visible alt-text placeholder;
12. inline approved computed styles;
13. normalize layout;
14. remove nonsemantic class names except those required inside Mermaid/KaTeX markup;
15. serialize clone outer HTML.

Do not copy application stylesheets wholesale.

## 22.10 Computed-style allowlist

Use exactly:

```ts
export const MARKDOWN_EXPORT_STYLE_PROPERTIES = [
  "align-items",
  "background-color",
  "border-bottom-color",
  "border-bottom-style",
  "border-bottom-width",
  "border-left-color",
  "border-left-style",
  "border-left-width",
  "border-radius",
  "border-right-color",
  "border-right-style",
  "border-right-width",
  "border-top-color",
  "border-top-style",
  "border-top-width",
  "box-shadow",
  "color",
  "display",
  "flex-direction",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "gap",
  "grid-template-columns",
  "height",
  "justify-content",
  "letter-spacing",
  "line-height",
  "list-style-position",
  "list-style-type",
  "margin-bottom",
  "margin-left",
  "margin-right",
  "margin-top",
  "max-width",
  "min-width",
  "opacity",
  "overflow-wrap",
  "padding-bottom",
  "padding-left",
  "padding-right",
  "padding-top",
  "text-align",
  "text-decoration-color",
  "text-decoration-line",
  "text-decoration-style",
  "text-transform",
  "vertical-align",
  "white-space",
  "width",
  "word-break",
] as const;
```

Traverse live and cloned HTML elements in parallel. Do not traverse every SVG descendant for computed styles; retain authored sanitized SVG attributes/styles.

After inlining:

- article max width 60rem;
- centered with 2rem/1.25rem padding;
- wide content has overflow wrappers;
- sticky/fixed becomes static;
- animations/transitions removed.

## 22.11 Standalone HTML

Use frontmatter metadata from Packet 08.

Required shell:

```html
<!doctype html>
<html lang="LANG">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="ViewRight">
<meta name="description" content="DESCRIPTION">
<title>TITLE</title>
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; img-src data: blob: https: http:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">
<style>
  html { color-scheme: light; }
  body { margin: 0; background: #fff; }
  *, *::before, *::after { box-sizing: border-box; }
  img, svg { max-width: 100%; height: auto; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  table { border-collapse: collapse; }
  @media print { body { background: #fff; } }
</style>
</head>
<body>
FRAGMENT
</body>
</html>
```

Rules:

- escape metadata;
- validate language tag;
- fallback `en`;
- no script;
- no base URL;
- no form;
- remote image permission exists only for user-authored preserved remote images;
- local images are data URLs.

## 22.12 Plain-text export

Keep one `markdownToPlainText` implementation using the canonical parsed tree.

Include:

- prose;
- image alt;
- footnotes;
- table cells separated by tabs;
- code;
- math source;
- callout/semantic body text.

End nonempty output with one newline. Do not include frontmatter delimiters unless the user selects source copy; rendered plain text omits YAML.

## 22.13 Active API registration

Add Markdown export registration through `DocumentRouter`, `DocumentRouterTable`, and `MarkdownSplitPane`.

Use stable per-path registrations, matching the existing search-provider and PDF-print patterns.

Only the active Markdown tab registers the app-level API. Inactive kept-alive tabs never replace it.

Inside `MarkdownSplitPane`:

```ts
const exportApi = useMemo<MarkdownExportApi>(
  () => ({
    getRevision: () => core.getSnapshot().revision,
    createSnapshot: (options) =>
      renderMarkdownExport({
        snapshot: core.getSnapshot(),
        fallbackTitle: fallbackTitleFor(documentPath),
        theme: options?.theme ?? "light",
        remoteImages: options?.remoteImages ?? "preserve",
      }),
  }),
  [core, documentPath],
);
```

Do not make the memo depend on every revision. The API reads the current core snapshot when invoked.

## 22.14 File menu, command palette, copy, and print

For `.md`:

```text
Save
Save As…
────────
Export rendered HTML…
Export plain text…
Copy rendered
────────
Print
```

Actions:

- **Export rendered HTML**
  - call API;
  - save dialog `<stem>.html`;
  - brokered write;
  - one success toast;
  - one warning summary dialog when warnings exist.
- **Export plain text**
  - same snapshot;
  - save `<stem>.txt`.
- **Copy rendered**
  - `ClipboardItem` with HTML and plain text;
  - fallback plain text.
- **Print**
  - create the same rendered snapshot;
  - call `printHtmlMarkup(htmlFragment)`;
  - never print live ProseMirror DOM.

MDX remains on its current isolated source-derived path unless a separate MDX snapshot API already exists. Do not mount MDX execution in the app tree.

## 22.15 Remove the independent renderer

After all callers migrate:

- remove or stop exporting `markdownToHtml`;
- remove or stop exporting `markdownToHtmlFragment`;
- no app caller may build HTML through a separate remark→rehype pipeline;
- keep plain-text export only if it uses the canonical parser.

Add a regression guard test or script checking that the old symbols have no caller.

## 22.16 Tests

Required:

- tracker stable idle;
- tracker timeout names pending work;
- hidden host cleanup on all paths;
- export captures one revision;
- later core edit does not alter in-progress result;
- local image becomes data URL;
- remote preserve/omit;
- controls removed;
- task static;
- details expanded;
- Mermaid SVG retained;
- KaTeX/MathML retained;
- Shiki retained;
- semantic blocks retained;
- safe HTML remains sanitized;
- computed styles inlined;
- metadata escaped;
- CSP has no script permission;
- plain text complete;
- active registration;
- inactive tab cannot own API;
- File menu visible;
- print uses snapshot;
- no old independent HTML-export callers.

## 22.17 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/export/MarkdownRenderTracker.test.ts \
  src/documents/markdown/export/exportSnapshotDom.test.ts \
  src/documents/markdown/export/renderMarkdownExport.test.tsx \
  src/documents/markdown/export/markdownStandaloneHtml.test.ts \
  src/documents/markdown/exportMarkdown.test.ts \
  src/documents/markdown/MarkdownSplitPane.test.tsx \
  src/app/DocumentRouterTable.test.tsx \
  src/app/useCommandPalette.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm qa:browser
pnpm qa:browser:stop
```

Use the existing exact test filename when a named app test has a different suffix. Do not create duplicate test homes solely to satisfy this command.

## 22.18 Acceptance criteria

- Export, rich copy, and print use one canonical renderer.
- Export captures a specific core revision.
- Local images, KaTeX, Mermaid, Shiki, footnotes, semantic blocks, and safe HTML survive.
- Export contains no script.
- Hidden hosts always clean up.
- File menu exposes the actions.
- The old independent HTML renderer has no caller.
- Export never mutates source or history.

---

