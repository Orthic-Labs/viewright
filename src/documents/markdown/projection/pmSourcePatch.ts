/**
 * Source-patch a single PM block back into its logical source range.
 *
 * When the ProseMirror editor edits one block (e.g. a heading), the
 * rest of the document's source must stay byte-identical. This
 * module:
 *
 *  - reads the block's `sourceFrom` / `sourceTo` / `prefixFrom` /
 *    `prefixTo` attrs,
 *  - serializes the block back to Markdown via
 *    {@link serializeBlockToMarkdown},
 *  - emits a single edit replacing `[prefixFrom, sourceTo)` with
 *    `prefix + serialized block`.
 *
 * Callers feed the edit to {@link MarkdownDocumentCore.applyCommand}
 * with `origin: "hybrid"` and `label: "BlockEdit"`.
 */

import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { MarkdownTextEdit } from "../core/types";
import {
  canPreservePmRaw,
  pmBlockToMarkdown,
  pmCodeFenceToMarkdown,
  pmListToMarkdown,
  pmTableToMarkdown,
} from "../markdownHybridMarkdown";
import { longestFenceRun, parseCodeFenceSource, codeFenceInfoString } from "../codeFenceModel";
import { computeMarkdownTableSourcePatch } from "../tables/markdownTableSourcePatch";

/**
 * Range fields attached to a PM block per the v2 schema.
 */
export interface PmBlockRangeAttrs {
  readonly sourceFrom: number;
  readonly sourceTo: number;
  readonly prefixFrom: number;
  readonly prefixTo: number;
}

/**
 * Read the v2 range attrs from a PM block. Returns `null` when the
 * node does not carry the v2 attrs.
 */
export function readPmBlockRangeAttrs(node: ProseMirrorNode): PmBlockRangeAttrs | null {
  if (typeof node.attrs.sourceFrom !== "number") return null;
  if (typeof node.attrs.sourceTo !== "number") return null;
  if (typeof node.attrs.prefixFrom !== "number") return null;
  if (typeof node.attrs.prefixTo !== "number") return null;
  if (node.attrs.sourceFrom < 0 || node.attrs.sourceTo < 0) return null;
  return {
    sourceFrom: node.attrs.sourceFrom,
    sourceTo: node.attrs.sourceTo,
    prefixFrom: node.attrs.prefixFrom,
    prefixTo: node.attrs.prefixTo,
  };
}

/**
 * Compute the source-patch edit for `node`. The replacement span
 * is `[prefixFrom, sourceTo)`; the inserted text is
 * `prefix + serialize(node)`.
 */
export function computePmSourcePatch(
  node: ProseMirrorNode,
  prefix: string,
  serialize: (node: ProseMirrorNode) => string,
): MarkdownTextEdit | null {
  if (node.type.name === "code_fence") {
    const fencePatch = computeCodeFenceSourcePatch(node);
    // A content/info fast patch wins. Structural or fence-safety changes fall back to
    // a bounded WHOLE-fence regeneration (contract 14 §5.2): the full block range is
    // replaced by the freshly serialized fence, so a widened fence round-trips exactly.
    if (fencePatch) return fencePatch;
    const range = readPmBlockRangeAttrs(node);
    if (!range) return null;
    return {
      from: range.prefixFrom,
      to: range.sourceTo,
      insert: prefix + serialize(node),
      inheritMode: "preserve",
    };
  }
  if (node.type.name === "table") {
    const tablePatch = computeMarkdownTableSourcePatch(node, serialize(node));
    return tablePatch ? { ...tablePatch, inheritMode: "preserve" } : null;
  }
  const range = readPmBlockRangeAttrs(node);
  if (!range) return null;
  const before = String(node.attrs.rawSource ?? "");
  const after = serialize(node);
  if (before.length === range.sourceTo - range.sourceFrom) {
    let start = 0;
    while (start < before.length && before[start] === after[start]) start++;
    let end = 0;
    while (
      end < before.length - start &&
      end < after.length - start &&
      before[before.length - 1 - end] === after[after.length - 1 - end]
    )
      end++;
    return {
      from: range.sourceFrom + start,
      to: range.sourceTo - end,
      insert: after.slice(start, after.length - end),
      inheritMode: "preserve",
    };
  }
  return {
    from: range.prefixFrom,
    to: range.sourceTo,
    insert: prefix + after,
    inheritMode: "preserve",
  };
}

/**
 * Code-fence fast path (contract 14 §5.2.1): a transaction inside one
 * `code_fence` content region must not serialize the whole fence to discover a
 * one-character change. This maps the changed content directly through the
 * node's `contentFrom`/`contentTo` provenance.
 *
 * - Content-only edits → one narrowed edit over the content range.
 * - Info-string (language/meta) edits → one edit over the info range.
 * - Fence-safety or malformed-mapping cases → `null` (caller falls back to the
 *   bounded whole-fence regeneration path).
 */
function computeCodeFenceSourcePatch(node: ProseMirrorNode): MarkdownTextEdit | null {
  const range = readPmBlockRangeAttrs(node);
  if (!range) return null;

  // The fast path is O(changed-range), not O(block-size): content/info ranges are
  // stored as node attrs from projection, so we never parse or serialize the whole
  // fence to discover a one-character edit (contract 14 §5.2.1).
  const contentFrom = Number(node.attrs.contentFrom ?? -1);
  const contentTo = Number(node.attrs.contentTo ?? -1);
  const infoFrom = Number(node.attrs.infoFrom ?? -1);
  const infoTo = Number(node.attrs.infoTo ?? -1);
  if (
    !Number.isInteger(contentFrom) ||
    !Number.isInteger(contentTo) ||
    contentFrom < 0 ||
    contentTo < contentFrom
  ) {
    return null;
  }

  const newContent = node.textContent;
  const oldContent = String(node.attrs.rawText ?? "");

  // Content edit only: narrow the content range by common prefix/suffix. This is
  // the per-keystroke hot path — O(changed-range), never parses the whole fence.
  if (newContent !== oldContent) {
    // Compute changed range first — O(changed-range) prefix/suffix scan, no whole-fence parsing.
    let start = 0;
    while (start < oldContent.length && start < newContent.length && oldContent[start] === newContent[start])
      start++;
    let end = 0;
    while (
      end < oldContent.length - start &&
      end < newContent.length - start &&
      oldContent[oldContent.length - 1 - end] === newContent[newContent.length - 1 - end]
    )
      end++;
    const fenceChar = String(node.attrs.fenceChar ?? "`");
    const fenceLength = Math.max(Number(node.attrs.fenceLength ?? 3), 3);
    // Fence safety: O(changed-range) — only scan changed line(s) ± fenceLength window.
    // Widening to a longer fence is deferred to the bounded whole-fence fallback (return null).
    // Expanding to line boundaries + fenceLength catches merged runs like "``" + "`" → "```".
    const changedStart = start;
    const changedEnd = newContent.length - end;
    const lineStart = newContent.lastIndexOf("\n", changedStart - 1) + 1;
    const nextNewline = newContent.indexOf("\n", changedEnd);
    const lineEnd = nextNewline === -1 ? newContent.length : nextNewline;
    const windowStart = Math.max(0, Math.min(lineStart, changedStart - fenceLength));
    const windowEnd = Math.min(newContent.length, Math.max(lineEnd, changedEnd + fenceLength));
    const windowSlice = newContent.slice(windowStart, windowEnd);
    if (longestFenceRun(windowSlice, fenceChar) >= fenceLength) return null;
    return {
      from: range.sourceFrom + contentFrom + start,
      to: range.sourceFrom + contentTo - end,
      insert: newContent.slice(start, newContent.length - end),
      inheritMode: "preserve",
    };
  }

  // Info-string change only (language/meta attrs edited via a compact control).
  // This is a discrete toolbar action, not the typing hot path, so parsing the
  // pre-edit raw source to learn the old language/meta is acceptable.
  if (Number.isInteger(infoFrom) && Number.isInteger(infoTo) && infoFrom >= 0 && infoTo >= infoFrom) {
    const rawBefore = String(node.attrs.rawSource ?? "");
    const parsed = parseCodeFenceSource(rawBefore);
    if (parsed && parsed.content === oldContent) {
      const oldLanguage = parsed.language;
      const oldMeta = parsed.meta;
      const newLanguage = String(node.attrs.language ?? "");
      const newMeta = String(node.attrs.meta ?? "");
      if (newLanguage !== oldLanguage || newMeta !== oldMeta) {
        return {
          from: range.sourceFrom + infoFrom,
          to: range.sourceFrom + infoTo,
          insert: codeFenceInfoString(newLanguage, newMeta),
          inheritMode: "preserve",
        };
      }
    }
  }

  return null;
}

/**
 * Default block-to-markdown serializer. Mirrors the v1 serializer's
 * output for the supported block types (`paragraph`, `heading`,
 * `bullet_list`, `ordered_list`, `blockquote`, `raw_block`).
 */
export function serializeBlockToMarkdown(node: ProseMirrorNode): string {
  const name = node.type.name;
  if (name === "raw_block") return String(node.attrs.rawSource ?? "");
  if (name === "code_fence") return pmCodeFenceToMarkdown(node);
  if (name === "table") return pmTableToMarkdown(node);
  const raw = String(node.attrs.rawSource ?? "");
  if (raw && canPreservePmRaw(node)) {
    return raw;
  }
  if (name === "heading" || name === "blockquote" || name === "paragraph") {
    return pmBlockToMarkdown(node, false);
  }
  if (name === "bullet_list") {
    return pmListToMarkdown(node);
  }
  if (name === "ordered_list") {
    return pmListToMarkdown(node);
  }
  return node.textContent;
}
