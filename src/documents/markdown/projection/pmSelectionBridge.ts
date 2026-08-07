/**
 * Selection bridge between a PM doc and the Markdown core.
 *
 * Maps a PM selection's anchor/head to logical-source offsets and
 * posts a {@link MarkdownSelectionHint} on the core. The bridge
 * never mutates PM state; callers dispatch their own selection
 * transactions.
 */

import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { Selection } from "prosemirror-state";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import type { MarkdownSelectionHint } from "../core/MarkdownDocumentTypes";

/**
 * Compute the logical-source offset of a PM position.
 *
 * The bridge walks the doc's top-level blocks and accumulates
 * logical-source ranges. A position inside a block maps to its
 * block's `sourceFrom + intra-block offset`.
 */
export function pmPositionToLogicalSource(
  doc: ProseMirrorNode,
  pos: number,
): { offset: number; blockId: string | null } {
  let blockIndex = 0;
  const acc = 0;
  let result = { offset: 0, blockId: null as string | null };
  doc.forEach((node, _offset, index) => {
    if (index < blockIndex) return;
    const sourceFrom = Number(node.attrs.sourceFrom ?? -1);
    const sourceTo = Number(node.attrs.sourceTo ?? -1);
    const length = sourceTo - sourceFrom;
    if (pos >= _offset && pos <= _offset + node.nodeSize) {
      const intra = pos - _offset - 1;
      const within = Math.min(intra, length);
      result = {
        offset: sourceFrom + Math.max(0, within),
        blockId: String(node.attrs.blockId ?? "") || null,
      };
    }
    blockIndex++;
    void acc;
  });
  return result;
}

/**
 * Build and post a {@link MarkdownSelectionHint} on `core` for the
 * supplied PM selection.
 */
export function postPmSelectionToCore(
  core: MarkdownDocumentCore,
  doc: ProseMirrorNode,
  selection: Selection,
): MarkdownSelectionHint | null {
  const mapped = pmPositionToLogicalSource(doc, selection.head);
  const hint: MarkdownSelectionHint = {
    surface: "prosemirror",
    nodeId: mapped.blockId as MarkdownSelectionHint["nodeId"],
    anchor: mapped.offset,
    head: mapped.offset,
    assoc: -1,
  };
  core.postSelectionHint(hint);
  return hint;
}

/**
 * Inverse: map a logical-source offset back to a PM position. Used
 * by the source editor when it receives a hint that originated in
 * PM.
 */
export function logicalSourceToPmPosition(doc: ProseMirrorNode, offset: number): number {
  let result = 0;
  doc.forEach((node, _offset) => {
    const sourceFrom = Number(node.attrs.sourceFrom ?? -1);
    const sourceTo = Number(node.attrs.sourceTo ?? -1);
    if (sourceFrom <= offset && offset < sourceTo) {
      result = _offset + Math.min(node.nodeSize - 1, offset - sourceFrom + 1);
    }
  });
  return result;
}
