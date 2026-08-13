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
  pmListToMarkdown,
  pmTableToMarkdown,
} from "../markdownHybridMarkdown";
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
 * Default block-to-markdown serializer. Mirrors the v1 serializer's
 * output for the supported block types (`paragraph`, `heading`,
 * `bullet_list`, `ordered_list`, `blockquote`, `raw_block`).
 */
export function serializeBlockToMarkdown(node: ProseMirrorNode): string {
  const name = node.type.name;
  if (name === "raw_block") return String(node.attrs.rawSource ?? "");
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
