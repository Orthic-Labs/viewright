> Historical (2026-06-19). Current state: docs/FEATURES.md.

# Plan — Typing re-renders only the editor (decouple `edits` from App render-state)

**Goal (1 sentence):** A keystroke in the active document must re-render only the active editor pane and the bottom bar's word-count, never App or the rest of the chrome.

**Architecture (2-3 sentences):** Unsaved text already lives in `editsRef` (the authoritative source for save/dirty/title/html). Today `writeEdits` *also* debounce-calls `setEdits`, which re-renders App on every ~150ms of typing. We split the write path: **keystrokes** call a new `writeEditsLive(path, text)` that updates `editsRef` and notifies a per-path pub/sub (no `setEdits`, so App does not re-render); **external** edits (draft restore, reopen, conflict-reload, duplicate, save normalization) keep `writeEdits` (ref + `setEdits`) so the controlled editor's `text` prop re-syncs. The one live consumer — `DocumentBottomBar` — subscribes to the store via `useSyncExternalStore` and derives word-count + dirty from the live value; docx/image dirty keep their existing setStates and reach the memoized bar through a small primitive prop.

**Tech stack:** React 18 `useSyncExternalStore` (native, no new deps), Vitest, existing TDD harness.

## Visual — data flow, before → after

```mermaid
flowchart TD
  subgraph BEFORE
    K1[keystroke] --> WE1["writeEdits → editsRef + debounced setEdits"]
    WE1 --> RR1[App re-renders] --> CH1[chrome + bottom bar + active pane]
  end
  subgraph AFTER
    K2[keystroke] --> WL["writeEditsLive → editsRef + notify(path)"]
    WL --> BB["DocumentBottomBar (useSyncExternalStore) re-renders"]
    WL -. no setState .-> NOAPP["App does NOT re-render"]
    EXT["external edit (reopen / conflict / restore / save)"] --> WE2["writeEdits → editsRef + setEdits"]
    WE2 --> RR2[App re-renders] --> ED["active editor text prop re-syncs"]
  end
```

## Riskiest assumption (validate first)
Every *external* text change either happens at editor **mount** (draft restore, reopen-closed) or **dispatches into the editor directly** (format-on-save) or **goes through `writeEdits` + `setEdits`** (conflict-reload, save) — so removing `setEdits` from the *keystroke* path never strands the editor with stale text. If false, the editor would silently ignore an external update. Task 1 + Task 6 are the validating tests.

## Task 0 — Verify the sole-funnel assumption (gating; do not skip)
Before flipping anything, confirm **`onTxtChange` is the only per-keystroke `writeEdits` caller.** Run:
`rg -n "writeEdits\(" src/app` and `rg -n "onChange=" src/documents` — confirm every source editor
(txt/md/mdx/html-source via `TextEditor`) routes `onChange` → App's `onTxtChange`, and the remaining
`writeEdits` callers (draft-restore, new-doc clear, duplicate, save, image-save) are one-shot, not
keystroke-frequency. (Pre-verified during planning — this task makes the implementer re-confirm; if a
second high-frequency caller exists, it must also move to `writeEditsLive` or the refactor is incomplete.)

> **External re-render trigger (Decision refinement):** after this change `edits` useState is read by no
> render path (App reads `editsRef`); it exists only to re-render App on *external* writes. Make that
> honest — replace the `[edits, setEdits]` pair with `const [, bumpEdits] = useReducer((n) => n + 1, 0)`
> and have `writeEdits` call `bumpEdits()` (not `setEdits(editsRef.current)`). Drop the `edits` export.
> Update App/consumers that imported `edits` to read `editsRef.current` (Task 2 already does this).

## File map
| File | Change (single responsibility) |
|---|---|
| `src/app/useDocumentTabs.ts` | Add the edits pub/sub: `subscribeEdits(path, cb)`, `getEditSnapshot(path)`, `writeEditsLive(path, text)` (ref + notify, no setState). Keep `writeEdits` (external: ref + setEdits + notify). Export the three new members. |
| `src/app/useDocuments.ts` | `onTxtChange` calls `writeEditsLive(path, text)` instead of `writeEdits(...)`. All other `writeEdits` callers unchanged. Expose `subscribeEdits`/`getEditSnapshot`/`isDirty` outward (already exposes `isDirty`). |
| `src/app/App.tsx` | Compute `dText`/`activeText` from `editsRef.current` (live, not `edits` state). Drop the `text`/`dirty` props to `DocumentBottomBar`; pass `subscribeEdits`, `getEditSnapshot`, `isDirty`, and `nonTextDirty` instead. |
| `src/app/DocActionBar.tsx` | `DocumentBottomBar` subscribes via `useSyncExternalStore` to the active path; derives `documentStats` + dirty from the live value (+ `nonTextDirty` for docx/image). |
| `src/app/useDocumentTabs.test.ts` | New tests for `writeEditsLive` (notifies + ref, no `edits` bump) and `subscribeEdits`. |
| `src/app/App.test.tsx` | New test: editor stays in sync after an external (reopen/conflict) edit; word count updates on typing. |

---

## Tasks (red-green-refactor)

### Task 1 — Store: `writeEditsLive` + `subscribeEdits` + `getEditSnapshot` (no setState on the live path)

**1a. Failing test** — append to `src/app/useDocumentTabs.test.ts`:
```ts
it("writeEditsLive updates the ref + notifies subscribers WITHOUT bumping edits state", () => {
  const { result } = renderHook(() => useDocumentTabs());
  let edits1: Record<string, string> = {};
  act(() => { edits1 = result.current.edits; });
  const calls: string[] = [];
  let unsub = () => {};
  act(() => { unsub = result.current.subscribeEdits("a", () => calls.push("a")); });

  act(() => { result.current.writeEditsLive("a", "hello"); });
  expect(result.current.editsRef.current.a).toBe("hello");
  expect(result.current.getEditSnapshot("a")).toBe("hello");
  expect(calls).toEqual(["a"]);            // subscriber fired
  expect(result.current.edits).toBe(edits1); // edits STATE unchanged (no App re-render)

  act(() => { unsub(); result.current.writeEditsLive("a", "world"); });
  expect(calls).toEqual(["a"]);            // no fire after unsubscribe
  expect(result.current.editsRef.current.a).toBe("world");
});
```
**1b. Run, expect red:** `npx vitest run src/app/useDocumentTabs.test.ts` → fails: `result.current.subscribeEdits is not a function`.

**1c. Implement** — in `src/app/useDocumentTabs.ts`, after the `editsRef`/`writeEdits` block (after line 25), add:
```ts
  // Per-path pub/sub over editsRef so the few LIVE consumers (the bottom bar's word-count/dirty) can
  // subscribe to a keystroke without App re-rendering. writeEditsLive is the keystroke path: ref +
  // notify, NO setEdits. writeEdits stays the EXTERNAL path (ref + setEdits) so the controlled editor's
  // `text` prop re-syncs on reopen/conflict/restore/save.
  const editsSubsRef = useRef<Map<string, Set<() => void>>>(new Map());
  const subscribeEdits = useCallback((path: string, cb: () => void) => {
    let set = editsSubsRef.current.get(path);
    if (!set) {
      set = new Set();
      editsSubsRef.current.set(path, set);
    }
    set.add(cb);
    return () => {
      set.delete(cb);
      if (set.size === 0) editsSubsRef.current.delete(path);
    };
  }, []);
  const getEditSnapshot = useCallback((path: string) => editsRef.current[path], []);
  const writeEditsLive = useCallback((path: string, text: string) => {
    editsRef.current = { ...editsRef.current, [path]: text };
    editsSubsRef.current.get(path)?.forEach((cb) => cb());
  }, []);
```
Then also notify on external `writeEdits` (so a subscriber sees external changes too). Replace the body of `writeEdits` (lines 18-25) with:
```ts
  const writeEdits = useCallback((updater: (prev: Record<string, string>) => Record<string, string>) => {
    const prev = editsRef.current;
    editsRef.current = updater(prev);
    for (const path of editsSubsRef.current.keys()) {
      if (editsRef.current[path] !== prev[path]) editsSubsRef.current.get(path)?.forEach((cb) => cb());
    }
    if (editsFlushRef.current != null) window.clearTimeout(editsFlushRef.current);
    editsFlushRef.current = window.setTimeout(() => {
      editsFlushRef.current = null;
      setEdits(editsRef.current);
    }, 150);
  }, []);
```
> NOTE: `editsSubsRef` is declared *after* `writeEdits` textually but both are in the same render scope; `writeEdits`'s body only reads `editsSubsRef.current` at call time, so hoisting is not required. If the linter objects to use-before-declare, move the `editsSubsRef`/`subscribeEdits`/`getEditSnapshot`/`writeEditsLive` block ABOVE `writeEdits`.

Add the three to the return object (after `writeEdits,` on line 65):
```ts
    writeEdits,
    writeEditsLive,
    subscribeEdits,
    getEditSnapshot,
```
**1d. Run, expect green:** `npx vitest run src/app/useDocumentTabs.test.ts` → all pass.

### Task 2 — App reads `editsRef` (live) for the editor's controlled value
**2a.** In `src/app/App.tsx`, change line 203 and line 655 from `edits[...]` to `editsRef.current[...]`:
- Line 203: `const activeText = active ? (editsRef.current[active.path] ?? active.content) : "";`
- Line 655: `const dText = editsRef.current[doc.path] ?? doc.content;`

`editsRef` is already returned by the tabs hook; add it to App's destructure of the tabs result if not already present (grep `editsRef` in App — it is referenced via `docs`/`tabs`; bind `const { editsRef } = tabs;` near the other tab bindings if absent).
**2b. Verify build:** `npx tsc --noEmit` → exit 0. (No behavior change yet — `edits` state still bumps via external `writeEdits`, and keystrokes still call `writeEdits` until Task 3.)

### Task 3 — Keystroke path uses `writeEditsLive`
**3a.** In `src/app/useDocuments.ts`, `onTxtChange` (line 492-505): change line 494 from
```ts
      writeEdits((e) => ({ ...e, [path]: text }));
```
to
```ts
      writeEditsLive(path, text);
```
and update the hook destructure to pull `writeEditsLive` from `deps.tabs` (line 74) and the `useCallback` dep array (line 505) from `[writeEdits]` to `[writeEditsLive]`. Leave the draft-persistence lines (496-503) unchanged.
**3b. Run:** `npx vitest run src/app/App.test.tsx src/app/useDocuments` — must stay green (save/dirty/draft tests read `editsRef`, which `writeEditsLive` still updates).

### Task 4 — Bottom bar subscribes to the live edit (word count + dirty)
**4a. Failing test (CONCRETE — lead with this)** — new file `src/app/DocActionBar.test.tsx`, unit-test the bar against a hand-rolled store so it's deterministic (no CodeMirror driving needed):
```tsx
// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DocumentBottomBar } from "./DocActionBar";
import type { LoadedDocument } from "../documents/types";

function makeStore(initial: Record<string, string>) {
  const vals = { ...initial };
  const subs = new Map<string, Set<() => void>>();
  return {
    subscribeEdits: (p: string, cb: () => void) => {
      const s = subs.get(p) ?? new Set(); s.add(cb); subs.set(p, s);
      return () => s.delete(cb);
    },
    getEditSnapshot: (p: string) => vals[p],
    set: (p: string, t: string) => { vals[p] = t; subs.get(p)?.forEach((cb) => cb()); },
  };
}

describe("DocumentBottomBar live edit subscription", () => {
  const doc = { path: "/t/a.md", displayName: "a", format: "md", content: "one two" } as LoadedDocument;

  it("recomputes word count + dirty from the live store value, not a prop", () => {
    const store = makeStore({ "/t/a.md": "one two" });
    render(
      <DocumentBottomBar
        doc={doc}
        isDirty={(d) => (store.getEditSnapshot(d.path) ?? d.content) !== d.content}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
        nonTextDirty={false}
        onSave={vi.fn()}
        onClose={vi.fn()}
        docxMenu={null}
      />,
    );
    expect(screen.getByText(/2 words/)).toBeInTheDocument();
    expect(screen.queryByText("unsaved")).toBeNull();

    act(() => store.set("/t/a.md", "one two three")); // simulate a keystroke flush
    expect(screen.getByText(/3 words/)).toBeInTheDocument();
    expect(screen.getByText("unsaved")).toBeInTheDocument();
  });
});
```
> `documentStats` must yield a node matching `/N words/` for md — confirm the exact stat string in `DocActionBar.tsx` and adjust the matcher if the format differs (e.g. "words: 3"). This is the authoritative behavior test; the App-level render-count check (Task 5) is a weaker, manual/DevTools confirmation.

**4b.** In `src/app/DocActionBar.tsx`, import `useSyncExternalStore` from `react` and change `DocumentBottomBarImpl` to subscribe. Replace its prop type + the `text`/`dirty` usage:
```ts
function DocumentBottomBarImpl({
  doc,
  isDirty,
  subscribeEdits,
  getEditSnapshot,
  nonTextDirty,
  onSave,
  onClose,
  onEditImageExternal,
  docxMenu,
}: {
  doc: LoadedDocument;
  isDirty: (doc: LoadedDocument) => boolean;
  subscribeEdits: (path: string, cb: () => void) => () => void;
  getEditSnapshot: (path: string) => string | undefined;
  nonTextDirty: boolean;
  onSave: () => void;
  onClose: () => void;
  onEditImageExternal?: () => void;
  docxMenu: DocxMenuApi | null;
}) {
  const subscribe = useCallback((cb: () => void) => subscribeEdits(doc.path, cb), [subscribeEdits, doc.path]);
  const snapshot = useSyncExternalStore(subscribe, () => getEditSnapshot(doc.path));
  const liveText = snapshot ?? doc.content;
  const isDocx = doc.format === "docx";
  const isImage = doc.format === "image";
  const cap = capabilitiesFor(doc.format);
  const dirty = isDocx || isImage ? nonTextDirty : isDirty(doc);
  const showSave = isDocx ? !!docxMenu : isImage ? dirty : cap.canEdit;
  const save = isDocx ? docxMenu?.save : onSave;
  const stats = documentStats(doc, liveText);
  // ...unchanged JSX (uses `dirty`, `stats`, `showSave`, `save`)...
}
```
Add `useCallback` to the `react` import in `DocActionBar.tsx`.
**4c.** In `src/app/App.tsx`, replace the `DocumentBottomBar` render (lines ~728-735) with:
```tsx
          <DocumentBottomBar
            doc={active}
            isDirty={isDirty}
            subscribeEdits={subscribeEdits}
            getEditSnapshot={getEditSnapshot}
            nonTextDirty={active.format === "docx" ? docxDirty.has(active.path) : active.format === "image" ? imageDirty.has(active.path) : false}
            onSave={bottomBarSave}
            onClose={bottomBarClose}
            onEditImageExternal={bottomBarEditExternal}
            docxMenu={active.format === "docx" ? docxMenu : null}
          />
```
Bind `subscribeEdits`/`getEditSnapshot` from the tabs hook and confirm `docxDirty`/`imageDirty` sets are in scope (they are — used by `isDirty`). Remove the now-unused `activeText`/`activeDirty` *only if* nothing else reads them (the command palette reads `activeText` — keep it; it now reads `editsRef` live via Task 2).
**4d. Run, expect green:** `npx vitest run src/app/App.test.tsx src/app/Toolbar.test.tsx src/app/Sidebar.test.tsx`.

### Task 5 — Confirm App no longer re-renders on a keystroke
**5a.** Add a render-counter test (unit, `App.test.tsx` or a focused harness): wrap a probe that counts App renders (e.g., a `useEffect(() => { renders++ })` injected via a test-only marker, or assert the memoized `Sidebar`'s render fn isn't called). Type N chars → assert App render count is unchanged from baseline; switch tabs → assert it increments. If a clean render-count probe isn't feasible, assert the weaker invariant from Task 1 (writeEditsLive doesn't bump `edits`) + Task 4 (bottom bar updates) and document that DevTools profiling is the manual confirmation.

### Task 6 — Regression: external edits still re-sync the editor
**6a. Test** — reopen-closed and conflict-reload still push text into the editor. In `App.test.tsx`: open `/t/a.md`, type (writeEditsLive), close it, `press("T")` (reopen) → assert the editor shows the typed text (writeEdits on reopen + setEdits → dText from editsRef → editor re-syncs). Then simulate a conflict-reload (the existing applyReload path) → assert the editor content updates.
**6b. Run:** `npx vitest run src/app/App.test.tsx`.

### Task 7 — Full gate
`pnpm verify` → 433+ tests green, regression guards pass, vite build, rust, audit. Fix any guard that pins the old `writeEdits`/bottom-bar prop shape (update the guard to the new contract, as we did for the corner guards).

## Self-review notes
- **Spec coverage:** dirty (Task 4 via `isDirty`/`nonTextDirty`), save (unchanged — reads `editsRef`), reopen/drafts (Task 6 + draft lines untouched), format detection (untouched), keep-alive (untouched — DocumentRouter memo unchanged). ✓
- **html sub-page dirty:** `isDirty(doc)` (called live in the bar after a notify) already folds in `htmlPagesRef` sub-page dirtiness — but sub-page edits go through `writeHtmlPages`, which does NOT notify `editsSubsRef`. If the bottom-bar dirty must update live while editing an HTML *sub-page* source, add a `notify` for the entry path inside `writeHtmlPages` too. Flagged as a follow-up sub-task if html sub-page live-dirty matters.
- **Type consistency:** `subscribeEdits(path, cb) => () => void`, `getEditSnapshot(path) => string | undefined`, `writeEditsLive(path, text)` — identical across useDocumentTabs, useDocuments, App, DocActionBar. ✓
- **Placeholder scan:** Task 4a/5a note a harness-dependent assertion path explicitly rather than leaving it vague.

## Jury-mandated revisions (NEEDS-REVISION → addressed)

**R1 — Kill switch (staged rollout for a high-blast-radius change).** Add a single const gate so reverting is a one-line flip, not a code revert:
```ts
// useDocumentTabs.ts — flip to false to instantly restore the old per-keystroke setEdits behavior.
export const LIVE_EDITS = true;
```
`onTxtChange` routes on it: `if (LIVE_EDITS) writeEditsLive(path, text); else writeEdits((e) => ({ ...e, [path]: text }));`. Ship behind it; if any save/dirty/draft regression surfaces in dogfood, flip to `false` (instant, no rebuild-of-logic) while diagnosing. Remove the gate after a clean dogfood pass.

**R2 — HTML sub-page dirty (promoted from follow-up to a task).** In `useDocumentTabs.ts`, after `writeHtmlPages` mutates `htmlPagesRef`, notify the entry path's subscribers so the bottom bar's `isDirty(htmlDoc)` (which folds in sub-page dirtiness) re-evaluates live:
```ts
const writeHtmlPages = useCallback((updater) => {
  htmlPagesRef.current = updater(htmlPagesRef.current);
  for (const entryPath of Object.keys(htmlPagesRef.current)) editsSubsRef.current.get(entryPath)?.forEach((cb) => cb());
  setHtmlPages(htmlPagesRef.current);
}, []);
```
Test: edit an HTML sub-page → assert the bottom-bar shows "unsaved" without a tab switch.

**R3 — Audit every `edits` consumer (prevents dangling-ref runtime errors).** The `useReducer` bump (Task 0) removes the `edits` export. Before that lands, run `rg -n "\.edits\b|\bedits\b" src/app src/documents src/settings` and migrate EACH reader to `editsRef.current` or the store. Known readers: App.tsx:203/655 (Task 2). Confirm `useViewState`, `useSearchController`, `useDocumentRuntimeEffects`, and `*.test.ts` don't read `tabs.edits`. `tsc --noEmit` must pass with the export gone (it will flag any miss).

**R4 — Update CI/regression guards.** `scripts/check-regression-guards.mjs` and any test pinning `writeEdits`'s signature, the `edits` export, or the `DocumentBottomBar` `text`/`dirty` prop shape must move to the new contract (same as the corner-guard sync we already did). Part of Task 7; `pnpm verify` surfaces them.

**R5 — Lock the sole-funnel invariant.** Add a regression guard entry asserting `writeEditsLive` is referenced ONLY in `onTxtChange` (grep-based, like the existing guards), so a future keystroke path can't silently re-couple App. Add to `check-regression-guards.mjs`.

**Success signal (jury: "no metrics").** Primary: the Task-4 `DocumentBottomBar` unit test (live word-count/dirty) + Task-6 external-resync test both green. Secondary (manual): React DevTools Profiler shows zero App/Sidebar renders across a burst of typing. There is no runtime metric to monitor — this is a client render-path change.

### Critical Files for Implementation
- src/app/useDocumentTabs.ts
- src/app/useDocuments.ts
- src/app/App.tsx
- src/app/DocActionBar.tsx
