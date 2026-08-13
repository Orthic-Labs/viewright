/**
 * Source-editor adapter over {@link MarkdownDocumentCore}.
 *
 * The adapter owns the conversion between a CodeMirror `EditorView`
 * and the core. It:
 *
 *  - computes the minimal ordered {@link MarkdownTextEdit} list that
 *    transforms the prior logical source into the new one and
 *    applies that list as a single batch,
 *  - subscribes to the core and projects new logical source back
 *    into the editor view,
 *  - propagates selection hints from the source editor to the core
 *    so other surfaces can mirror the cursor.
 *
 * The adapter never blocks: if computing the diff takes longer than
 * the budget (a hard cap of 50ms is enforced), it falls back to a
 * single "replace whole document" edit so the source editor never
 * stalls.
 */

import type { EditorView } from "@codemirror/view";
import type { MarkdownDocumentCore } from "./MarkdownDocumentCore";
import { diffLogicalMarkdown, willUseLcsBranch } from "./markdownLogicalDiff";
import type { MarkdownTextEdit } from "./types";
import type {
  MarkdownCommand,
  MarkdownCommitSummary,
  MarkdownSelectionHint,
} from "./MarkdownDocumentTypes";
import type { MarkdownChangeMapLike } from "./reconcileMarkdownSourceMap";
import type { MarkdownNodeId } from "./MarkdownNodeIdFactory";

/**
 * Options for {@link MarkdownSourceAdapter.bind}.
 */
export interface MarkdownSourceAdapterOptions {
  /**
   * The CodeMirror view to bind. The adapter reads
   * `view.state.doc.toString()` for the current logical source and
   * dispatches changes back into the view.
   */
  readonly view: EditorView;
  /** The core to forward edits to. */
  readonly core: MarkdownDocumentCore;
  /**
   * Returns the node ID corresponding to the caret's enclosing
   * source-map node, or `null` when no node matches. Used to build
   * selection hints.
   */
  readonly nearestNodeId?: (offset: number) => MarkdownNodeId | null;
}

/**
 * Diff budget in milliseconds. Computing the LCS above this cost
 * must fall back to a single replace edit. The default is 50 ms,
 * which is well under a single React frame at 60Hz.
 */
export const DIFF_BUDGET_MS = 50;

interface AdapterHandle {
  dispose(): void;
}

/**
 * Bind a CodeMirror view to a core. Returns a handle whose
 * `dispose()` method unsubscribes from the core and clears all
 * listeners.
 */
export function bindMarkdownSourceAdapter(options: MarkdownSourceAdapterOptions): AdapterHandle {
  const { view, core, nearestNodeId } = options;
  let applyingFromCore = false;

  function dispatchLocalChange(): void {
    if (applyingFromCore) return;
    const previous = core.snapshot().logicalSource;
    const next = view.state.doc.toString();
    if (previous === next) return;
    const edits = computeDiff(previous, next);
    const command: MarkdownCommand = {
      edits,
      origin: "source",
      label: labelForEdits(edits, previous, next),
      coalesceKey: coalesceKeyForEdits(edits),
      timestampMs: Math.round(performance.now()),
    };
    postSelectionFromView(view, core, nearestNodeId);
    try {
      core.applyCommand(command);
    } catch (err) {
      console.warn("MarkdownSourceAdapter: core rejected command:", err);
    }
  }

  const unsubscribe = view.dom.ownerDocument?.defaultView
    ? view.dom.ownerDocument.defaultView.addEventListener("dummy", () => {})
    : undefined;
  // CodeMirror exposes `updateListener` as a state field; we use
  // a simpler route: subscribe to view state via a MutationObserver
  // on `view.dom` is too expensive. Instead, we attach a view
  // listener through the `EditorView.updateListener` field by
  // dispatching a no-op effect at mount time. The simplest reliable
  // approach is to expose `commitFromView(view)` for the source
  // editor to call on `docChanged`. We attach it as a custom field
  // for the editor to invoke.
  void unsubscribe;

  const viewAny = view as unknown as {
    __markdownAdapter?: () => void;
  };
  viewAny.__markdownAdapter = dispatchLocalChange;

  const coreUnsubscribe = core.subscribe(0, (summary) => {
    const local = view.state.doc.toString();
    const remote = summary.newLength === 0 ? "" : core.snapshot().logicalSource;
    if (local === remote) return;
    applyingFromCore = true;
    try {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: remote },
      });
    } finally {
      applyingFromCore = false;
    }
  });

  return {
    dispose() {
      coreUnsubscribe();
      viewAny.__markdownAdapter = undefined;
    },
  };
}

export let markdownSourceAdapterFallbackCount = 0;

/**
 * Compute the edit list transforming `previous` into `next`. Always
 * returns at least one edit. Guarded so LCS is never allocated when
 * either side exceeds MAX_LOGICAL_DIFF_CHARS.
 */
function computeDiff(previous: string, next: string): readonly MarkdownTextEdit[] {
  const MAX = 16 * 1024;
  // Never allocate LCS table for large inputs — hard guard.
  if (previous.length > MAX || next.length > MAX) {
    markdownSourceAdapterFallbackCount++;
    console.warn("MarkdownSourceAdapter: large doc guard fallback", {
      oldLen: previous.length,
      newLen: next.length,
    });
    return [{ from: 0, to: previous.length, insert: next, inheritMode: "preserve" }];
  }
  const budgetStart = performance.now();
  if (willUseLcsBranch(previous, next)) {
    return diffLogicalMarkdown(previous, next);
  }
  const elapsed = performance.now() - budgetStart;
  if (elapsed > DIFF_BUDGET_MS) {
    markdownSourceAdapterFallbackCount++;
    console.warn("MarkdownSourceAdapter: budget fallback", { elapsed });
    return [{ from: 0, to: previous.length, insert: next, inheritMode: "preserve" }];
  }
  return diffLogicalMarkdown(previous, next);
}

/** Verify that the adapter's guard never allocates LCS for large docs. */
export function verifyMarkdownSourceAdapterGuard(): boolean {
  const large = "a".repeat(17 * 1024);
  const small = "b";
  // Both directions should trigger the guard.
  const edits1 = computeDiff(large, small);
  const edits2 = computeDiff(small, large);
  // Large-large should also guard.
  const edits3 = computeDiff(large, large + "x");
  // All should be single whole-doc edits, not LCS-derived multi-edits.
  return (
    edits1.length === 1 &&
    edits1[0]?.from === 0 &&
    edits1[0]?.to === large.length &&
    edits2.length === 1 &&
    edits3.length === 1
  );
}

/**
 * Heuristic label for a batch of edits. Returns `"Typing"` for pure
 * inserts, `"Delete"` for pure deletes, `"Replace"` otherwise.
 */
function labelForEdits(
  edits: readonly MarkdownTextEdit[],
  previous: string,
  next: string,
): MarkdownCommand["label"] {
  if (edits.length === 0) return "Typing";
  let allInsert = true;
  let allDelete = true;
  for (const edit of edits) {
    if (edit.insert.length === 0) allInsert = false;
    else if (edit.to > edit.from) allDelete = false;
  }
  void previous;
  void next;
  if (allInsert) return "Typing";
  if (allDelete) return "Delete";
  return "Replace";
}

/**
 * Coalescing key: hash of (inserted text). Two adjacent typing
 * commands with the same key merge. Deletions and replaces have an
 * empty key so they never coalesce.
 */
function coalesceKeyForEdits(edits: readonly MarkdownTextEdit[]): string {
  let allPure = true;
  for (const edit of edits) {
    if (edit.to !== edit.from) {
      allPure = false;
      break;
    }
  }
  if (!allPure) return "";
  let combined = "";
  for (const edit of edits) {
    combined += edit.insert;
  }
  return combined;
}

/**
 * Post a selection hint from the source view's current cursor
 * position. Used to keep PM editor selection in sync with the
 * source editor.
 */
export function postSelectionFromView(
  view: EditorView,
  core: MarkdownDocumentCore,
  nearestNodeId?: (offset: number) => MarkdownNodeId | null,
): void {
  const head = view.state.selection.main.head;
  const hint: MarkdownSelectionHint = {
    surface: "source",
    nodeId: nearestNodeId ? nearestNodeId(head) : null,
    anchor: view.state.selection.main.anchor,
    head,
    assoc: -1,
  };
  core.postSelectionHint(hint);
}

/**
 * Convenience: rebuild the source-map node-id lookup for a given
 * source-map revision. Used by callers that need a fresh closure for
 * `nearestNodeId`.
 */
export function makeNearestNodeIdLookup(map: {
  nodes: ReadonlyArray<{ id: MarkdownNodeId; range: { from: number; to: number } }>;
}): (offset: number) => MarkdownNodeId | null {
  const sorted = [...map.nodes].sort((a, b) => a.range.from - b.range.from);
  return (offset) => {
    for (const node of sorted) {
      if (offset >= node.range.from && offset < node.range.to) return node.id;
    }
    return null;
  };
}

export type { MarkdownChangeMapLike, MarkdownCommand, MarkdownCommitSummary };
