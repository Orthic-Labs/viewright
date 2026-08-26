/**
 * "Turn into" block-type transforms for the Markdown Hybrid editor.
 *
 * Every transform here is exactly one ProseMirror structural edit,
 * dispatched as a normal transaction through the same EditorView the
 * rest of the editor uses — the identical mechanism the existing
 * heading-level toolbar buttons already use
 * (`setBlockType(heading, attrs)(view.state, view.dispatch, view)`
 * in `MarkdownWorkspacePanel.tsx`). `MarkdownEditor.tsx`'s
 * `dispatchTransaction` already turns *any* PM transaction into a
 * single core commit (one undo step, selection preserved by PM
 * itself, source patched via `pmSourcePatch.ts` with a whole-document
 * fallback when a node's structure changed too much to patch
 * locally). Nothing here is a parallel edit path — it only decides
 * *which* standard `prosemirror-commands` transaction to build.
 *
 * Scope is intentionally the minimum set that can be expressed as a
 * single, lossless structural edit without discarding content:
 *
 *   paragraph  <-> heading (any level)
 *   paragraph   -> blockquote            blockquote -> paragraph
 *   paragraph   -> bulleted/numbered list  list -> paragraph
 *   bulleted list <-> numbered list (in place)
 *
 * A blockquote or list is only a valid *source* when it holds
 * exactly one paragraph (no sibling items, no nested blocks) — an
 * unambiguous singular block. Turning a 3-item list or a
 * multi-paragraph blockquote into a heading/paragraph would discard
 * every item but one, so those cases are deliberately left
 * unsupported (`markdownTurnIntoIsAvailable` returns `false`) rather
 * than shipped as a lossy transform. Cross-container combinations not
 * routed through paragraph (e.g. blockquote -> list directly) are
 * likewise out of scope — go through paragraph in two steps instead.
 */

import { lift, setBlockType, wrapIn } from "prosemirror-commands";
import type { EditorState, Transaction } from "prosemirror-state";

export type MarkdownTurnIntoKind =
  | "paragraph"
  | "heading-1"
  | "heading-2"
  | "heading-3"
  | "heading-4"
  | "heading-5"
  | "heading-6"
  | "blockquote"
  | "bulleted-list"
  | "numbered-list";

export const MARKDOWN_TURN_INTO_KINDS: readonly MarkdownTurnIntoKind[] = [
  "paragraph",
  "heading-1",
  "heading-2",
  "heading-3",
  "heading-4",
  "heading-5",
  "heading-6",
  "blockquote",
  "bulleted-list",
  "numbered-list",
];

type BlockAncestorKind = "paragraph" | "heading" | "blockquote" | "bulleted-list" | "numbered-list";

interface BlockAncestor {
  readonly kind: BlockAncestorKind;
  /** Depth (in `state.doc`) of the ancestor node itself. */
  readonly depth: number;
}

/**
 * Walks up from the selection to the nearest node this module knows how
 * to transform. A `paragraph` only counts when it is a direct child of
 * `doc` — a paragraph nested in a blockquote/list is reported via that
 * container instead, matching the "singular container" scope above.
 */
function findBlockAncestor(state: EditorState): BlockAncestor | null {
  const $from = state.selection.$from;
  for (let depth = $from.depth; depth >= 0; depth--) {
    const node = $from.node(depth);
    const name = node.type.name;
    if (name === "heading") return { kind: "heading", depth };
    if (name === "blockquote") return { kind: "blockquote", depth };
    if (name === "bullet_list") return { kind: "bulleted-list", depth };
    if (name === "ordered_list") return { kind: "numbered-list", depth };
    if (name === "paragraph") {
      const parent = depth > 0 ? $from.node(depth - 1) : null;
      if (!parent || parent.type.name === "doc") return { kind: "paragraph", depth };
    }
  }
  return null;
}

/** The "turn into" kind that already describes the block at the selection, or `null`. */
export function currentMarkdownTurnIntoKind(state: EditorState): MarkdownTurnIntoKind | null {
  const ancestor = findBlockAncestor(state);
  if (!ancestor) return null;
  if (ancestor.kind === "heading") {
    const level = Number(state.selection.$from.node(ancestor.depth).attrs.level);
    return level >= 1 && level <= 6 ? (`heading-${level}` as MarkdownTurnIntoKind) : null;
  }
  return ancestor.kind;
}

/** A singular blockquote/list source: exactly one item, one paragraph, no nesting. */
function isSingularContainer(state: EditorState, ancestor: BlockAncestor): boolean {
  const node = state.selection.$from.node(ancestor.depth);
  if (ancestor.kind === "blockquote") {
    return node.childCount === 1 && node.firstChild?.type.name === "paragraph";
  }
  if (ancestor.kind === "bulleted-list" || ancestor.kind === "numbered-list") {
    if (node.childCount !== 1) return false;
    const item = node.firstChild;
    return !!item && item.childCount === 1 && item.firstChild?.type.name === "paragraph";
  }
  return true;
}

/**
 * Whether `kind` is a supported, lossless transform for the block at the
 * selection. Governs both the toolbar's enabled options and is
 * re-checked inside {@link turnMarkdownBlockInto} as a hard backstop.
 */
export function markdownTurnIntoIsAvailable(state: EditorState, kind: MarkdownTurnIntoKind): boolean {
  const ancestor = findBlockAncestor(state);
  if (!ancestor) return false;
  if (currentMarkdownTurnIntoKind(state) === kind) return false;
  if (ancestor.kind === "paragraph") return true;
  if (ancestor.kind === "heading") return kind.startsWith("heading-") || kind === "paragraph";
  const isListToggle =
    (ancestor.kind === "bulleted-list" && kind === "numbered-list") ||
    (ancestor.kind === "numbered-list" && kind === "bulleted-list");
  // Toggling a list's own container type (bulleted <-> numbered) never touches its
  // items' content, so it is safe regardless of item count — no singular-container
  // requirement. Every other blockquote/list target requires lifting the sole inner
  // paragraph out, which is only lossless for a singular container (see module doc).
  if (isListToggle) return true;
  if (kind === "paragraph") return isSingularContainer(state, ancestor);
  return false;
}

/**
 * Builds a ProseMirror command that turns the selection's block into
 * `kind`. Returns a standard `(state, dispatch?) => boolean` command —
 * call it exactly like any `prosemirror-commands` function, including
 * from a keymap or a toolbar button via `command(view.state, view.dispatch, view)`.
 */
export function turnMarkdownBlockInto(
  kind: MarkdownTurnIntoKind,
): (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean {
  return (state, dispatch) => {
    const ancestor = findBlockAncestor(state);
    if (!ancestor || !markdownTurnIntoIsAvailable(state, kind)) return false;
    const schema = state.schema;

    if (kind.startsWith("heading-")) {
      const level = Number(kind.slice("heading-".length));
      const current = state.selection.$from.node(ancestor.depth);
      const attrs = { ...current.attrs, level, rawSource: "", rawText: current.textContent };
      return setBlockType(schema.nodes.heading, attrs)(state, dispatch);
    }
    if (kind === "paragraph") {
      if (ancestor.kind === "heading") {
        const current = state.selection.$from.node(ancestor.depth);
        const attrs = { ...current.attrs, rawSource: "", rawText: current.textContent };
        return setBlockType(schema.nodes.paragraph, attrs)(state, dispatch);
      }
      // blockquote / list -> paragraph: lift the sole inner paragraph out. `lift` already
      // computes the maximal valid target depth (e.g. straight out of a single-item list's
      // list_item *and* bullet_list in one step, since `doc` accepts a bare paragraph).
      return lift(state, dispatch);
    }
    if (kind === "blockquote") {
      return wrapIn(schema.nodes.blockquote)(state, dispatch);
    }
    if (kind === "bulleted-list" || kind === "numbered-list") {
      const targetListType = kind === "bulleted-list" ? "bullet_list" : "ordered_list";
      if (ancestor.kind === "bulleted-list" || ancestor.kind === "numbered-list") {
        // Already a singular list: toggle the container's own type/attrs in place, no
        // wrapping/lifting needed — a minimal, safe node-type swap.
        const pos = state.selection.$from.before(ancestor.depth);
        if (dispatch) dispatch(state.tr.setNodeMarkup(pos, schema.nodes[targetListType], {}));
        return true;
      }
      // `wrapIn` uses `findWrapping`, which computes the schema-required wrapper chain
      // itself (bullet_list requires "list_item+" content, so it inserts list_item too).
      return wrapIn(schema.nodes[targetListType])(state, dispatch);
    }
    return false;
  };
}
