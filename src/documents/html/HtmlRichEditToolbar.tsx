import type { RefObject } from "react";
import { Dropdown, Group, Item, Sep, TBtn } from "../toolbarPrimitives";
import type { BlockDraftSnapshot } from "../../app/blockDrafts";
import type { RichBlockOp, StructuralAction, StructuralSurface } from "./htmlOperationPlanner";
import type { HtmlSafeBlockEditorHandle } from "./HtmlSafeBlockEditor";

// Must stay identical to the renameable tag set the visual schema can round-trip.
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

/** Rich-edit controls for an active HTML block session in the document top toolbar. */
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
  const structural = (surface: StructuralSurface, action: StructuralAction) =>
    onStructuralOp?.(surface, action);
  const runRich = (op: RichBlockOp) => onRichOp?.(op);
  const runHandle = (fn: (handle: HtmlSafeBlockEditorHandle) => void) => {
    const handle = handleRef.current;
    if (handle) fn(handle);
  };
  const closeAfter = (close: () => void, fn: () => void) => {
    fn();
    close();
  };

  return (
    <div
      role="toolbar"
      aria-label="HTML rich edit"
      className="flex min-w-0 shrink items-center gap-1 overflow-x-auto text-xs"
      onKeyDown={(event) => {
        // Dropdown's capture listener owns Escape while its menu is open. Otherwise the active
        // HTML session owns Escape even when focus is in this top toolbar.
        if (event.defaultPrevented || event.key !== "Escape") return;
        event.preventDefault();
        runHandle((handle) => void handle.cancel());
      }}
    >
      <span className="shrink-0 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-muted">
        HTML
      </span>

      {renameable && (
        <Dropdown label={`<${tag}>`} title="Block type" minWidth={88} panelWidth={132}>
          {(close) => (
            <>
              {BLOCK_TYPES.map((option) => (
                <Item
                  key={option}
                  active={option === tag}
                  onRun={() =>
                    closeAfter(close, () =>
                      runHandle((handle) => handle.changeBlockType(option)),
                    )
                  }
                >
                  {`<${option}>`}
                </Item>
              ))}
            </>
          )}
        </Dropdown>
      )}

      <Sep />
      <Group>
        <TBtn
          label="B"
          ariaLabel="Bold"
          title="Bold"
          bold
          onRun={() => runHandle((handle) => handle.toggleMark("strong"))}
        />
        <TBtn
          label="I"
          ariaLabel="Italic"
          title="Italic"
          italic
          onRun={() => runHandle((handle) => handle.toggleMark("em"))}
        />
        <TBtn
          label="</>"
          ariaLabel="Inline code"
          title="Inline code"
          width={36}
          onRun={() => runHandle((handle) => handle.toggleMark("code"))}
        />
        <TBtn
          label="S"
          ariaLabel="Strikethrough"
          title="Strikethrough"
          strike
          onRun={() => runHandle((handle) => handle.toggleMark("strike"))}
        />
      </Group>

      <Sep />
      <Group>
        <TBtn
          label="Add link"
          ariaLabel="Add link"
          title="Wrap the selected text in a link"
          width={64}
          underline
          onRun={() => runHandle((handle) => handle.requestAddLink())}
        />
        {anchorHref && (
          <>
            <TBtn
              label="Edit link"
              ariaLabel="Edit link"
              title="Change the link URL"
              width={64}
              onRun={() => runHandle((handle) => handle.requestEditLink(anchorHref))}
            />
            <TBtn
              label="Remove link"
              ariaLabel="Remove link"
              title="Remove the link but keep its text"
              width={76}
              onRun={() => runRich({ kind: "removeLink" })}
            />
          </>
        )}
        {anchorSrc && (
          <TBtn
            label="Replace image"
            ariaLabel="Replace image"
            title="Replace the image src"
            width={88}
            onRun={() => runHandle((handle) => handle.requestReplaceImage(anchorSrc))}
          />
        )}
      </Group>

      <Sep />
      {tableCell && (
        <>
          <Dropdown label="Row" title="Row" minWidth={58} panelWidth={164}>
            {(close) => (
              <>
                <Item onRun={() => closeAfter(close, () => structural("table", "insertRow"))}>
                  Insert table row below
                </Item>
                <Item onRun={() => closeAfter(close, () => structural("table", "deleteRow"))}>
                  Delete table row
                </Item>
              </>
            )}
          </Dropdown>
          <Dropdown label="Column" title="Column" minWidth={70} panelWidth={164}>
            {(close) => (
              <>
                <Item onRun={() => closeAfter(close, () => structural("table", "insertColumn"))}>
                  Insert table column
                </Item>
                <Item onRun={() => closeAfter(close, () => structural("table", "deleteColumn"))}>
                  Delete table column
                </Item>
              </>
            )}
          </Dropdown>
        </>
      )}
      {listItem && (
        <Dropdown label="Item" title="Item" minWidth={58} panelWidth={148}>
          {(close) => (
            <>
              <Item onRun={() => closeAfter(close, () => structural("list", "insertItem"))}>
                Insert list item
              </Item>
              <Item onRun={() => closeAfter(close, () => structural("list", "deleteItem"))}>
                Delete list item
              </Item>
            </>
          )}
        </Dropdown>
      )}
      {!tableCell && !listItem && (
        <Dropdown label="More" title="More" minWidth={64} panelWidth={156}>
          {(close) => (
            <>
              <Item onRun={() => closeAfter(close, () => runHandle((handle) => handle.requestEditAttribute()))}>
                Edit attribute
              </Item>
              <Item onRun={() => closeAfter(close, () => runRich({ kind: "wrap" }))}>
                Wrap block
              </Item>
              <Item onRun={() => closeAfter(close, () => runRich({ kind: "unwrap" }))}>
                Unwrap block
              </Item>
              <Item onRun={() => closeAfter(close, () => runRich({ kind: "deleteNode" }))}>
                Delete block
              </Item>
            </>
          )}
        </Dropdown>
      )}

      <Sep />
      <Group>
        <TBtn
          label="Cancel"
          ariaLabel="Cancel"
          title="Discard changes and close"
          width={56}
          onRun={() => runHandle((handle) => void handle.cancel())}
        />
        <TBtn
          label="Done"
          ariaLabel="Done"
          title="Commit changes and close"
          width={48}
          onRun={() => runHandle((handle) => void handle.done())}
        />
      </Group>
    </div>
  );
}
