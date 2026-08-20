import type { RefObject } from "react";
import type { BlockDraftSnapshot } from "../../app/blockDrafts";
import type { RichBlockOp, StructuralAction, StructuralSurface } from "./htmlOperationPlanner";
import type { HtmlSafeBlockEditorHandle } from "./HtmlSafeBlockEditor";

// Must stay identical to the renameable tag set the visual schema can round-trip
// (the list the block editor itself accepted before the controls moved here).
const BLOCK_TYPES = [
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "div",
  "section",
  "article",
  "blockquote",
  "pre",
] as const;

/**
 * Rich-edit controls for an active HTML block session, rendered in the
 * document top toolbar (PreviewChrome). Every control either drives the
 * transient ProseMirror session through the narrow HtmlSafeBlockEditorHandle
 * or routes a source-level op through the document's plan engine callbacks.
 * The handle ref is dereferenced at event time because the editor mounts in
 * the same render pass that first shows this toolbar.
 */
export function HtmlRichEditToolbar({
  handleRef,
  snapshot,
  anchorHref,
  anchorSrc,
  onRichOp,
  onStructuralOp,
}: {
  handleRef: RefObject<HtmlSafeBlockEditorHandle | null>;
  snapshot: BlockDraftSnapshot;
  anchorHref?: string;
  anchorSrc?: string;
  onRichOp?: (op: RichBlockOp) => void;
  onStructuralOp?: (surface: StructuralSurface, action: StructuralAction) => void;
}) {
  const tag = (snapshot.targetTag ?? snapshot.blockKind).replace(/^html:/, "") || "p";
  const renameable = tag !== "li" && tag !== "td" && tag !== "th" && tag !== "tr";
  const tableCell = tag === "td" || tag === "th";
  const listItem = tag === "li";
  const structural = (action: StructuralAction) =>
    onStructuralOp?.(tableCell ? "table" : "list", action);
  const btn = "vr-press rounded border border-line px-2 py-1";
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();
  return (
    <div
      role="toolbar"
      aria-label="HTML rich edit"
      className="flex min-w-0 shrink items-center gap-1 overflow-x-auto text-xs"
    >
      <span className="shrink-0 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-muted">
        HTML
      </span>
      {renameable && (
        <select
          aria-label="Block type"
          title="Rename this block's tag"
          className="vr-press max-w-28 rounded border border-line bg-panel-2 px-1 py-1"
          value={tag}
          onMouseDown={keepFocus}
          onClick={(event) => event.currentTarget.showPicker()}
          onChange={(event) => handleRef.current?.changeBlockType(event.target.value)}
        >
          {BLOCK_TYPES.map((option) => (
            <option key={option} value={option}>{`<${option}>`}</option>
          ))}
        </select>
      )}
      <button
        type="button"
        aria-label="Bold"
        title="Bold"
        className={btn}
        onMouseDown={keepFocus}
        onClick={() => handleRef.current?.toggleMark("strong")}
      >
        B
      </button>
      <button
        type="button"
        aria-label="Italic"
        title="Italic"
        className={btn}
        onMouseDown={keepFocus}
        onClick={() => handleRef.current?.toggleMark("em")}
      >
        I
      </button>
      <button
        type="button"
        aria-label="Inline code"
        title="Inline code"
        className={btn}
        onMouseDown={keepFocus}
        onClick={() => handleRef.current?.toggleMark("code")}
      >
        {"</>"}
      </button>
      <button
        type="button"
        aria-label="Strikethrough"
        title="Strikethrough"
        className={btn}
        onMouseDown={keepFocus}
        onClick={() => handleRef.current?.toggleMark("strike")}
      >
        S
      </button>
      <button
        type="button"
        aria-label="Add link"
        title="Wrap the selected text in a link"
        className={`${btn} underline`}
        onMouseDown={keepFocus}
        onClick={() => handleRef.current?.requestAddLink()}
      >
        Add link
      </button>
      {anchorHref && (
        <>
          <button
            type="button"
            aria-label="Edit link"
            title="Change the link URL"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => handleRef.current?.requestEditLink(anchorHref)}
          >
            Edit link
          </button>
          <button
            type="button"
            aria-label="Remove link"
            title="Remove the link but keep its text"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => onRichOp?.({ kind: "removeLink" })}
          >
            Remove link
          </button>
        </>
      )}
      {anchorSrc && (
        <button
          type="button"
          aria-label="Replace image"
          title="Replace the image src"
          className={btn}
          onMouseDown={keepFocus}
          onClick={() => handleRef.current?.requestReplaceImage(anchorSrc)}
        >
          Replace image
        </button>
      )}
      {!tableCell && !listItem && (
        <>
          <button
            type="button"
            aria-label="Edit attribute"
            title="Set an attribute (name=value)"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => handleRef.current?.requestEditAttribute()}
          >
            Attr
          </button>
          <button
            type="button"
            aria-label="Wrap block"
            title="Wrap this block in a div"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => onRichOp?.({ kind: "wrap" })}
          >
            Wrap
          </button>
          <button
            type="button"
            aria-label="Unwrap block"
            title="Replace this block with its children"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => onRichOp?.({ kind: "unwrap" })}
          >
            Unwrap
          </button>
          <button
            type="button"
            aria-label="Delete block"
            title="Delete this block"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => onRichOp?.({ kind: "deleteNode" })}
          >
            Delete
          </button>
        </>
      )}
      {tableCell && (
        <>
          <button
            type="button"
            aria-label="Insert table row below"
            title="Insert a row below"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => structural("insertRow")}
          >
            Row below
          </button>
          <button
            type="button"
            aria-label="Delete table row"
            title="Delete this row"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => structural("deleteRow")}
          >
            Delete row
          </button>
          <button
            type="button"
            aria-label="Insert table column"
            title="Insert a column after"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => structural("insertColumn")}
          >
            Column after
          </button>
          <button
            type="button"
            aria-label="Delete table column"
            title="Delete this column"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => structural("deleteColumn")}
          >
            Delete column
          </button>
        </>
      )}
      {listItem && (
        <>
          <button
            type="button"
            aria-label="Insert list item"
            title="Insert a list item after"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => structural("insertItem")}
          >
            Item after
          </button>
          <button
            type="button"
            aria-label="Delete list item"
            title="Delete this list item"
            className={btn}
            onMouseDown={keepFocus}
            onClick={() => structural("deleteItem")}
          >
            Delete item
          </button>
        </>
      )}
      <button
        type="button"
        aria-label="Cancel"
        title="Discard changes and close"
        className={btn}
        onMouseDown={keepFocus}
        onClick={() => void handleRef.current?.cancel()}
      >
        Cancel
      </button>
      <button
        type="button"
        aria-label="Done"
        title="Commit changes and close"
        className={`${btn} border-accent`}
        onMouseDown={keepFocus}
        onClick={() => void handleRef.current?.done()}
      >
        Done
      </button>
    </div>
  );
}
