/**
 * Bidirectional sync helpers between a ProseMirror doc and the
 * Markdown document core.
 *
 * The sync is **call-site-driven**: the editor calls
 * {@link applyCoreCommitToPm} after every commit notification, and
 * calls {@link commitPmTransactionToCore} for transactions whose
 * `docChanged` is true.
 *
 * The module never touches ProseMirror or the core's lifecycle
 * directly; it operates on plain objects the caller already holds.
 */

import type { Node as ProseMirrorNode, Schema } from "prosemirror-model";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import type { MarkdownCommitSummary, MarkdownCommand } from "../core/MarkdownDocumentTypes";
import { projectMarkdownToPm } from "./MarkdownProjection";
import {
  computePmSourcePatch,
  readPmBlockRangeAttrs,
  serializeBlockToMarkdown,
} from "./pmSourcePatch";
import type { MarkdownTextEdit } from "../core/types";

/**
 * Replace a PM document's blocks with the core's current logical
 * source. Returns the new doc; the caller dispatches the
 * replacement transaction.
 */
export function applyCoreCommitToPm(core: MarkdownDocumentCore, schema: Schema): ProseMirrorNode {
  return projectMarkdownToPm(core, schema);
}

/**
 * Inspect a PM transaction. If exactly one block's content
 * changed, return a single-block source patch; otherwise return
 * the supplied `fallback` (typically a `markdownToPmDoc` rebuild +
 * full-source replace).
 */
export function commitPmTransactionToCore(
  core: MarkdownDocumentCore,
  before: ProseMirrorNode,
  after: ProseMirrorNode,
  transactionMeta: {
    origin: MarkdownCommand["origin"];
    label: MarkdownCommand["label"];
    coalesceKey?: string;
    timestampMs?: number;
    expectedRevision?: number;
    fallbackSource?: string;
    isolateHistory?: boolean;
  },
): MarkdownCommitSummary {
  let edits: readonly MarkdownTextEdit[] = collectEditsFromBlocks(before, after);
  const currentSource = core.snapshot().logicalSource;
  if (
    edits.length > 0 &&
    transactionMeta.fallbackSource !== undefined &&
    applyLogicalEdits(currentSource, edits) !== transactionMeta.fallbackSource
  ) {
    edits = MarkdownDocumentCore.diff(currentSource, transactionMeta.fallbackSource);
  }
  if (edits.length === 0) {
    if (transactionMeta.fallbackSource !== undefined) {
      return core.applyCommand({
        edits: MarkdownDocumentCore.diff(
          core.snapshot().logicalSource,
          transactionMeta.fallbackSource,
        ),
        origin: transactionMeta.origin,
        label: transactionMeta.label,
        coalesceKey: transactionMeta.coalesceKey,
        isolateHistory: transactionMeta.isolateHistory,
        timestampMs: transactionMeta.timestampMs,
        expectedRevision: transactionMeta.expectedRevision,
      });
    }
    return core.applyCommand({
      edits: [{ from: 0, to: 0, insert: "", inheritMode: "preserve" }],
      origin: "selection-only",
      label: "Unknown",
      expectedRevision: transactionMeta.expectedRevision,
    });
  }
  return core.applyCommand({
    edits,
    origin: transactionMeta.origin,
    label: transactionMeta.label,
    coalesceKey: transactionMeta.coalesceKey,
    isolateHistory: transactionMeta.isolateHistory,
    timestampMs: transactionMeta.timestampMs,
    expectedRevision: transactionMeta.expectedRevision,
  });
}

function applyLogicalEdits(
  source: string,
  edits: readonly MarkdownTextEdit[],
): string | null {
  const sorted = edits
    .map((edit, index) => ({ edit, index }))
    .sort((a, b) => a.edit.from - b.edit.from || a.edit.to - b.edit.to || a.index - b.index);
  let cursor = 0;
  let output = "";
  for (const { edit } of sorted) {
    if (edit.from < cursor || edit.from < 0 || edit.to < edit.from || edit.to > source.length) {
      return null;
    }
    output += source.slice(cursor, edit.from) + edit.insert;
    cursor = edit.to;
  }
  return output + source.slice(cursor);
}

function collectEditsFromBlocks(
  before: ProseMirrorNode,
  after: ProseMirrorNode,
): MarkdownTextEdit[] {
  const out: MarkdownTextEdit[] = [];
  const beforeBlocks: ProseMirrorNode[] = [];
  const afterBlocks: ProseMirrorNode[] = [];
  before.forEach((node) => beforeBlocks.push(node));
  after.forEach((node) => afterBlocks.push(node));
  // A top-level structural edit has no stable one-to-one block range.
  // Returning no local edits makes the caller use its full-source fallback.
  if (beforeBlocks.length !== afterBlocks.length) return [];
  const max = Math.max(beforeBlocks.length, afterBlocks.length);
  for (let i = 0; i < max; i++) {
    const a = beforeBlocks[i];
    const b = afterBlocks[i];
    if (!a || !b) continue;
    if (a.eq(b)) continue;
    const range = readPmBlockRangeAttrs(a);
    if (!range) continue;
    const prefix = String(b.attrs.prefix ?? "");
    const edit = computePmSourcePatch(b, prefix, serializeBlockToMarkdown);
    if (edit) out.push(edit);
  }
  return out;
}
