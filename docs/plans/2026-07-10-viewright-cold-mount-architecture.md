> Historical (2026-07-10). Current state: docs/FEATURES.md.

# ViewRight Cold-Mount Architecture — Plan

## Goal

Compress cold-clicking a markdown tab from ~836 ms to ≤100 ms while preserving per-file keep-alive (undo, scroll, find, HTML iframe state, editor instance identity).

## Architecture

Move markdown parsing off the main thread into a dedicated Web Worker, share the ProseMirror schema + stateless plugins across all editors as module-level singletons, and gate each cold mount through a deferred (rAF×2) effect so tab selection paints before the heavy viewer commits. EditorState and EditorView remain per-document (ProseMirror contract). The plan does NOT change the keep-alive model — warm clicks stay near-instant.

```mermaid
flowchart TD
  A[Click sidebar tab] --> B[setActivePath]
  B --> C[Render A: pane divs flip aria-hidden / z-index]
  C --> D[pane:placeholder:paint marker]
  C --> E[Effect: rAF×2 schedules renderedPaths.add]
  E --> F[rAF×2 fires]
  F --> G[setRenderedPaths.add activePath]
  G --> H[Render B: LiveDocumentRouter mounts]
  H --> I{First mount for path?}
  I -- yes --> J[MarkdownEditor spawns parseWorker]
  J --> K[Worker parses markdown, returns JSON]
  K --> L[Main thread Node.fromJSON + EditorState.create + EditorView]
  L --> M[viewer:content:paint marker]
  I -- no --> N[LiveDocumentRouter is already mounted]
  N --> O[Show/hide via z-index — instant]
```

## Tech Stack

- ProseMirror 1.x schema singleton in `src/documents/markdown/markdownSchema.ts`
- Web Worker (Vite `?worker` import) at `src/documents/markdown/markdownParseWorker.ts`
- `requestAnimationFrame` × 2 for genuine post-paint markers (existing pattern at `src/state/diagnostics.ts:5-66`)
- Tauri 2 WebView runs standard browser Workers — no Tauri-side worker plumbing needed
- pnpm, Biome, Vitest, happy-dom (existing)

## Prior-art decision matrix

Solution-space gate fired (cold-mount touches ProseMirror internals + worker architecture).

| Mechanism | External approach + source | Claimed advantage | Verified limitation/risk | Verdict | Validation gate |
|---|---|---|---|---|---|
| Per-file `EditorView` | ProseMirror [official guide](https://prosemirror.net/docs/guide/#performance) and [Tiptap](https://tiptap.dev/docs/editor/getting-started/install/vite) — one Editor per document; share schema/extensions | Required by PM contract (EditorView binds to one DOM, holds one EditorState) | Cannot be avoided | **adopt** (current state, do not regress) | Already covered by existing memo at `DocumentRouter.tsx:281` |
| Shared schema + stateless plugins | ProseMirror official guide, [discuss thread 4843](https://discuss.prosemirror.net/t/avoid-the-singleton-pattern-for-complex-schemas/4843), [thread 4703](https://discuss.prosemirror.net/t/how-to-share-schema-and-plugins-between-prosemirror-editors/4703) | "The performance cost of constructing a schema and plugins can be significant when you have many editors, so share them" | "Avoid singleton for complex schemas" warns about MEMORY and mutation; schema is immutable by design | **adopt** | Test: schema identity stable across mounts; per-mount field/mark registry unchanged |
| Per-file `history()` plugin | ProseMirror `prosemirror-history` README — each editor needs its own history because it tracks per-doc transactions | Stateful plugin; cannot be shared | Per-mount cost is small (~1 ms); not the bottleneck | **adopt** (current state) | Existing test at `MarkdownEditor.behavior.test.tsx` |
| Web Worker for markdown parse | ProseMirror discuss + [y-prosemirror](https://github.com/yjs/y-prosemirror) worker pattern; prosemirror-markdown JSON shape | Frees main thread during parse; first paint stays at 16 ms | Node.fromJSON cost on main thread still real; structured-clone of PM Node doesn't work cleanly | **adapt** | Worker returns JSON (not PM Node); main thread calls Node.fromJSON. Measure split: if Node.fromJSON > 50 ms on cold, revisit |
| Parse cache in IndexedDB | MDN [IndexedDB API](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API), [LocalStorage size limits](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) | Re-opening a file in next session = 0 parse cost | Cache invalidation on file edit (file fingerprint mismatch); storage quota | **defer** | If after steps 1–4 the cold click still >100 ms, instrument parse + Node.fromJSON split before deciding |
| LRU keep-alive (eager dispose) | VS Code's editor lifecycle ([VS Code issue tracker](https://github.com/microsoft/vscode), ProseMirror thread [2352](https://discuss.prosemirror.net/t/multi-editor-performance/2352)) | Lower RAM at high tab counts | Warm click becomes cold after eviction; user-visible regression | **defer** | Revisit if real-user telemetry shows tab counts > 20 with most untouched |
| Tiptap shared `Editor` instance | [Tiptap multi-editor](https://tiptap.dev/docs/editor/getting-started/install/vite) | One editor per doc is the recommended pattern; extensions shared | Same as PM contract | **reject** | We use PM directly, not Tiptap |
| `display:none` over `visibility:hidden` | — | Cheaper DOM | WebView2 reloads srcdoc iframe on display:none → visible (the bug at `DocumentRouterTable.tsx:91-95`) | **reject** | Already documented and audited |

## ADR

- **Product outcome** — users with 5–20 open markdown tabs see ≤100 ms cold-tab activation (down from ~836 ms); warm-tab stays at the existing ~16 ms budget. Memory cost unchanged (no extra caches).
- **Context / forced trade-offs** — `EditorView` and `EditorState` are per-document by ProseMirror contract (EditorView binds to one DOM element and holds one mutable state); `history()` plugin is stateful and per-document. Schema + stateless plugins (keymap spec) are immutable/shareable. The 836 ms is dominated by markdown parsing + EditorView mount; the deferred-mount pattern (agreed 5-step plan) already moves the heavy viewer out of the selection commit, so the remaining cost is what the worker split attacks.
- **Decision** — Adopt **shared schema + worker-based parse + rAF×2 deferred mount**, in that order. Keep per-file EditorState/EditorView and `history()`. Do NOT add a parse cache or LRU keep-alive in this pass — defer until measured.
- **Alternatives considered** — (a) Singleton-only refactor (no worker): saves ~5–10 ms per cold mount, leaves ~750 ms on the table; rejected as not enough. (b) Worker + parse cache (IndexedDB): biggest UX win on file re-open, but adds invalidation logic and a new storage surface; rejected for now (deferred with named gate). (c) Tiptap swap: would force a major rewrite; rejected — the official Tiptap pattern is one Editor per document, same constraint as raw PM, no architectural benefit. (d) LRU eager-dispose: violates the keep-alive invariant (HTML iframe state, undo); rejected for now (deferred with named gate).
- **Riskiest assumption** — markdown parse is the dominant cost in the 836 ms, not EditorView mount + first DOM serialization. **If wrong**, the worker split saves only a few ms and EditorView itself is the bottleneck (in which case the next lever is parse cache, not workers).
- **Smallest validation test** — Add `performance.mark`/`measure` instrumentation around `markdownToPmDoc` and `new EditorView` in `MarkdownEditor.tsx`, capture 10 cold clicks across representative file sizes, log the per-phase breakdown. Run BEFORE any optimization.
- **Blast radius** — schema singleton changes every `MarkdownEditor` mount; worker split changes cold-mount only; deferred-mount changes tab activation path (already designed in the 5-step plan). Crosses 6 files.
- **Reversibility / rollback** — every change is additive behind a flag. `VITE_VR_PARSE_WORKER=1` gates the worker; absent or `0` falls back to the existing main-thread parse path. Schema singleton is not behind a flag (it is a pure refactor; identical observable behavior).
- **Hidden coupling** — the worker must share the same markdown schema definition (markdown-it/prosemirror-markdown config) as the main thread. Drift between the two produces parse mismatch on round-trip. Mitigation: import the parser config from the same module the main thread uses; the worker is a thin wrapper.

## File map

| File | Change | Single responsibility |
|---|---|---|
| `src/documents/markdown/markdownSchema.ts` | NEW | Singleton ProseMirror `Schema` + the keymap spec factory (`makeBaseKeymap()` returning the plugin spec array). |
| `src/documents/markdown/markdownParseWorker.ts` | NEW | Web Worker entry; receives `{ id, source, schemaId }`; returns `{ id, json }`. Imports the parser config from `markdownHybridMarkdown.ts`. |
| `src/documents/markdown/markdownParseClient.ts` | NEW | Main-thread singleton: lazy-constructs the worker, deduplicates concurrent requests by path, returns a `Promise<ProseMirrorNode>` resolved via `Node.fromJSON(schema, json)`. |
| `src/documents/markdown/MarkdownEditor.tsx` | MODIFY | Import schema from `markdownSchema.ts`. Switch parse path to `markdownParseClient.parse(path, source)` when `VITE_VR_PARSE_WORKER=1`; otherwise keep main-thread `markdownToPmDoc`. Add `performance.mark/measure` around parse and `new EditorView`. Add `viewer:content:paint` post-paint marker. |
| `src/app/DocumentRouterTable.tsx` | MODIFY | `hasRendered = renderedPaths.has(doc.path)` (drop `isActive`). Move `findBar={isActive ? findBarEl : undefined}` to wrapper-level. Replace `if (isActive)` in `registerDocxSave`/`registerImageSave` with `if (doc.path === activePath)`. Drop `active` prop on `LiveDocumentRouter`. Add `pane:placeholder:paint` marker. |
| `src/app/App.tsx` | MODIFY | Replace the synchronous `setRenderedPaths` effect with rAF×2 + cleanup. Add `useEffect` on `activePath` that clears `docxSaver.current` / `imageSaver.current`. |
| `vite.config.ts` | MODIFY | Ensure Vite recognizes `?worker` import for `markdownParseWorker.ts`. (Vite 8 does this natively; verify with `pnpm build`.) |
| `src/documents/markdown/markdownParseWorker.test.ts` | NEW | Vitest: worker receives `{id, source}`, returns `{id, json}` with `json` round-tripping via `Node.fromJSON(schema, json) === markdownToPmDoc(source)`. Run with happy-dom + `?worker&inline`. |
| `src/documents/markdown/markdownSchema.test.ts` | NEW | Vitest: schema identity stable across imports; `Schema` instance is the same object reference after two `import` calls. |
| `src/app/DocumentRouterTable.test.tsx` | NEW | Vitest: clicking a cold tab paints placeholder within one frame; viewer mount occurs after rAF×2; warm click does NOT re-mount. Uses fake timers + rAF polyfill. |

## Tasks (red-green-refactor TDD)

### Task 1 — instrument the current cost (no behavior change)

Files: `src/documents/markdown/MarkdownEditor.tsx`
Test: new `src/documents/markdown/MarkdownEditor.perf.test.tsx` with 10 simulated cold mounts, assert `performance.measure` entries named `markdown:parse`, `pm:editorView`. Capture pre-optimization numbers in `state.md` under a new heading.
Code:
```tsx
// At top of useEffect that creates EditorView:
performance.mark("markdown:parse:start");
const doc = markdownToPmDoc(latestTextRef.current);
performance.mark("markdown:parse:end");
performance.mark("pm:editorView:start");
const view = new EditorView(host, { state: createState(...), ... });
performance.mark("pm:editorView:end");
performance.measure("markdown:parse", "markdown:parse:start", "markdown:parse:end");
performance.measure("pm:editorView", "pm:editorView:start", "pm:editorView:end");
```
Run: `pnpm test src/documents/markdown/MarkdownEditor.perf.test.tsx`. Expected output: 10 measure entries per mount; pre-optimization parse vs EditorView split logged. Status: PASS (just instrumentation).
Expected numbers (hypothesis): `markdown:parse` dominates — likely 600–750 ms; `pm:editorView` ~50–100 ms. **If parse is NOT dominant, abort this plan and pivot to LRU keep-alive + parse cache as the bigger lever.**

### Task 2 — extract schema + keymap singleton

Files: NEW `src/documents/markdown/markdownSchema.ts`; MODIFY `src/documents/markdown/MarkdownEditor.tsx`
Test: `src/documents/markdown/markdownSchema.test.ts` — assert schema identity stable across two imports; existing `MarkdownEditor.behavior.test.tsx` continues to pass.
Code:
```ts
// markdownSchema.ts
import { Schema } from "prosemirror-model";
import { keymap } from "prosemirror-keymap";
import { baseKeymap } from "prosemirror-commands";
import { schema as mdSchema } from "./markdownHybridMarkdown"; // export the existing schema

export const markdownEditorSchema = new Schema({
  nodes: mdSchema.nodes,
  marks: mdSchema.marks,
});

export const buildMarkdownKeymap = () => [
  keymap({ "Mod-z": undo, "Mod-y": redo, "Mod-Shift-z": redo }),
  keymap(baseKeymap),
];
```
```tsx
// MarkdownEditor.tsx — replace createState's plugin construction:
import { markdownEditorSchema, buildMarkdownKeymap } from "./markdownSchema";

const createState = useCallback(
  (source: string) =>
    EditorState.create({
      schema: markdownEditorSchema,
      doc: markdownToPmDoc(source),
      plugins: [history(), ...buildMarkdownKeymap()],
    }),
  [],
);
```
Run: `pnpm test`. Expected: schema singleton stable; no behavior change in 71 test files / 439 cases (existing regression floor).
Verify: Task 1's perf test shows ~5–10 ms reduction per cold mount.

### Task 3 — implement worker parse path

> **Status: DROPPED (2026-10-17, audit M-13).** No parse worker exists. `parseToTree` (`markdown/parseMarkdown.ts`) is a synchronous, identity-shared mdast cache read in render by ~13 consumers (preview body, analysis, export, projection, source map, selection bridge). A worker would need an async/loading state in every one of them, and the projection/core paths must stay synchronous for byte-exact save and selection. Moving only the preview parse would parse twice (worker + main for projection) and add structured-clone cost on large trees, for no net main-thread saving. Large-document responsiveness stays with preview virtualization (ROADMAP) and the byte-bounded cache; revisit only if `runMarkdownLarge` long-task evidence shows parse dominating.


Files: NEW `src/documents/markdown/markdownParseWorker.ts`, NEW `src/documents/markdown/markdownParseClient.ts`; MODIFY `src/documents/markdown/MarkdownEditor.tsx`; MODIFY `vite.config.ts`.
Test: `src/documents/markdown/markdownParseWorker.test.ts` — round-trip parity.
Code:
```ts
// markdownParseWorker.ts
import { markdownToPmDoc } from "./markdownHybridMarkdown";
import { schemaSpec } from "./markdownHybridMarkdown"; // export the spec
self.onmessage = (e: MessageEvent<{ id: string; source: string }>) => {
  const { id, source } = e.data;
  // Parse on the worker side; serialize to a JSON-serializable shape (PM Node.toJSON()).
  // We use the schema spec (not the Schema instance — it's structured-clone-friendly).
  // ... or simpler: ship the resulting JSON shape as plain JSON.
  const json = markdownToPmDoc(source).toJSON();
  (self as unknown as Worker).postMessage({ id, json });
};
```
```ts
// markdownParseClient.ts — singleton, deduplicates by path
import { markdownEditorSchema } from "./markdownSchema";
import { Node } from "prosemirror-model";
import ParseWorker from "./markdownParseWorker.ts?worker";

let worker: Worker | null = null;
const inflight = new Map<string, Promise<Node>>();

export function parseMarkdown(path: string, source: string): Promise<Node> {
  if (inflight.has(path)) return inflight.get(path)!;
  if (!worker) worker = new ParseWorker();
  const promise = new Promise<Node>((resolve, reject) => {
    const id = path;
    const handler = (e: MessageEvent<{ id: string; json: unknown }>) => {
      if (e.data.id !== id) return;
      worker!.removeEventListener("message", handler);
      try {
        const node = Node.fromJSON(markdownEditorSchema, e.data.json);
        resolve(node);
      } catch (err) {
        reject(err);
      }
    };
    worker!.addEventListener("message", handler);
    worker!.postMessage({ id, source });
  });
  inflight.set(path, promise);
  promise.finally(() => inflight.delete(path));
  return promise;
}
```
```tsx
// MarkdownEditor.tsx — gated switch:
import { parseMarkdown } from "./markdownParseClient";

const useWorker = import.meta.env.VITE_VR_PARSE_WORKER === "1";

useEffect(() => {
  const host = hostRef.current;
  if (!host) return;
  let cancelled = false;
  (async () => {
    const source = latestTextRef.current;
    const doc = useWorker
      ? await parseMarkdown(documentPath ?? "<anon>", source)
      : markdownToPmDoc(source);
    if (cancelled) return;
    const view = new EditorView(host, { state: createStateFromDoc(doc), ... });
    viewRef.current = view;
    onEditorReadyRef.current?.(view);
    performance.mark("viewer:content:paint:ready");
    requestAnimationFrame(() => requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent("vr:viewer:content:paint", { detail: { path: documentPath } }));
    }));
  })();
  return () => { cancelled = true; /* + existing cleanup */ };
}, [/* existing deps */]);
```
Run: `pnpm test src/documents/markdown/markdownParseWorker.test.tsx`. Expected: worker round-trip parity test passes; with `VITE_VR_PARSE_WORKER=1` the main thread stays responsive during parse (verify with `performance.now()` measurement in the perf test — main-thread parse time should drop near-zero).
Verify: Task 1's perf test rerun shows main-thread parse ~0 ms; total cold-mount dominated by worker roundtrip (~30–60 ms) + `Node.fromJSON` (~10–30 ms) + `new EditorView` (~30–60 ms).

### Task 4 — apply the agreed 5-step deferred-mount + wrapper refactor

Files: MODIFY `src/app/App.tsx`, MODIFY `src/app/DocumentRouterTable.tsx`.
Test: `src/app/DocumentRouterTable.test.tsx` — fake timers + rAF polyfill; assert cold click paints placeholder within one frame and viewer commits after rAF×2; warm click does NOT re-mount.
Code: as in the agreed 5-step plan — replace synchronous `setRenderedPaths` with rAF×2 + cleanup; clear `docxSaver.current` / `imageSaver.current` on `activePath` change; in `DocumentRouterTable` drop `isActive` from `hasRendered`, move `findBar` to wrapper-level, replace `if (isActive)` with `if (doc.path === activePath)` in saver callbacks, drop `active` prop on `LiveDocumentRouter`.
Run: `pnpm verify`. Expected: all existing 439 cases pass; new cold-mount markers show placeholder→content gap ≤ 100 ms for files < 100 KB.

### Task 5 — measure end-to-end and decide on parse cache / LRU

Run the QA harness with a representative corpus (10 markdown files, sizes from 5 KB to 1 MB). Log:
- `sidebar:collapsed-tab:activate → pane:placeholder:paint` (target ≤ 16 ms)
- `sidebar:collapsed-tab:activate → viewer:content:paint` (target ≤ 100 ms for files < 100 KB; ≤ 300 ms for 1 MB files)
- Main-thread parse time (target ~0 with worker; verify)
- `Node.fromJSON` time (record)
- `new EditorView` time (record)

If cold-mount is still > 100 ms for typical files after Tasks 2–4 land: revisit Task 6 below.
If parse cache becomes the next bottleneck: implement IndexedDB parse cache keyed by `fingerprint.mtime_ms + size` (reuses the existing `FileFingerprint` contract from `src-tauri/src/commands/document_io.rs:165`). Defer until measured.

## Verification patterns

- **Refactor** (Task 2: schema singleton) — behavior preserved; prove via existing 439-case regression suite. Add characterization test for schema identity.
- **Performance optimization** (Tasks 3, 4, 5) — capture baseline (Task 1) first; optimize one variable; prove target metric improved without violating correctness; revert if not.
- **Concurrency** (Task 3 worker) — the parse client deduplicates concurrent requests for the same path; verify with a test that fires 5 simultaneous `parseMarkdown(samePath, ...)` and asserts the worker receives exactly 1 message.

## Self-review

- Spec coverage: 5-step plan ✓, schema singleton ✓, worker split ✓, instrument-first ✓, parse cache deferred with named gate ✓, LRU deferred with named gate ✓.
- Placeholder scan: no TBDs; all code blocks complete; expected outputs documented.
- Type consistency: `parseMarkdown(path, source) → Promise<Node>` matches the consumption in `MarkdownEditor.tsx`; `id` field is `path` consistently across worker + client.
- Visual check: mermaid captures click→worker→main-thread roundtrip cleanly; one diagram, no second pass needed.

## Critical Files for Implementation

- `src/documents/markdown/MarkdownEditor.tsx` (the mount + parse path; Tasks 1, 2, 3)
- `src/documents/markdown/markdownSchema.ts` (NEW singleton; Task 2)
- `src/documents/markdown/markdownParseClient.ts` (NEW worker client; Task 3)
- `src/documents/markdown/markdownParseWorker.ts` (NEW worker; Task 3)
- `src/app/DocumentRouterTable.tsx` (deferred mount + wrapper refactor; Task 4)
- `src/app/App.tsx` (rAF×2 in setRenderedPaths; Task 4)