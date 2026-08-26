import type { RefObject } from "react";
import { ColorGrid, Dropdown, Group, Item, Sep, TBtn } from "../toolbarPrimitives";
import { DocumentToolbarShell } from "../DocumentToolbarShell";
import type { BlockDraftSnapshot } from "../../app/blockDrafts";
import type { RichBlockOp, StructuralAction, StructuralSurface } from "./htmlOperationPlanner";
import type { HtmlEditorToolbarState, HtmlSafeBlockEditorHandle } from "./HtmlSafeBlockEditor";
import {
  HTML_HIGHLIGHT_COLORS,
  HTML_RICH_FONTS,
  HTML_RICH_SIZES,
  HTML_TEXT_COLORS,
} from "./htmlTextStyle";

// The "+" block inserter — each entry names the tag `insertSiblingPlan` inserts (Gutenberg's "+"
// menu, sans drag-and-drop). "Heading" defaults to h2, matching the markdown block-insert
// convention; "Image" delegates to the existing per-block image flow rather than duplicating it,
// since a bare inserted <img> outside any container is not valid block content on its own.
const INSERT_BLOCK_TYPES: ReadonlyArray<{ label: string; tag: string }> = [
  { label: "Paragraph", tag: "p" },
  { label: "Heading", tag: "h2" },
  { label: "Bulleted list", tag: "ul" },
  { label: "Quote", tag: "blockquote" },
  { label: "Code block", tag: "pre" },
  { label: "Divider", tag: "hr" },
  { label: "Table", tag: "table" },
];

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
  canRichOp,
  canStructuralOp,
  formatting,
  onEditSource,
}: {
  handleRef: RefObject<HtmlSafeBlockEditorHandle | null>;
  snapshot: BlockDraftSnapshot;
  anchorHref?: string;
  anchorSrc?: string;
  onRichOp?: (op: RichBlockOp) => void;
  onStructuralOp?: (surface: StructuralSurface, action: StructuralAction) => void;
  /** Planner-backed applicability supplied by HtmlDocument; never duplicate HTML rules here. */
  canRichOp?: (op: RichBlockOp) => boolean;
  /** Planner-backed structural applicability supplied by HtmlDocument. */
  canStructuralOp?: (surface: StructuralSurface, action: StructuralAction) => boolean;
  /** Derived from current transient PM state, not copied into HTML source semantics. */
  formatting?: HtmlEditorToolbarState;
  /** Discards this session before routing to existing HTML Source surface. */
  onEditSource?: () => void | Promise<void>;
}) {
  const tag = (snapshot.targetTag ?? snapshot.blockKind).replace(/^html:/, "") || "p";
  const renameable = tag !== "li" && tag !== "td" && tag !== "th" && tag !== "tr";
  const tableCell = tag === "td" || tag === "th";
  const listItem = tag === "li";
  const structural = (surface: StructuralSurface, action: StructuralAction) =>
    onStructuralOp?.(surface, action);
  const runRich = (op: RichBlockOp) => onRichOp?.(op);
  const richEnabled = (op: RichBlockOp) => canRichOp?.(op) ?? true;
  const structuralEnabled = (surface: StructuralSurface, action: StructuralAction) =>
    canStructuralOp?.(surface, action) ?? true;
  const runHandle = (fn: (handle: HtmlSafeBlockEditorHandle) => void) => {
    const handle = handleRef.current;
    if (handle) fn(handle);
  };
  const closeAfter = (close: () => void, fn: () => void) => {
    fn();
    close();
  };

  return (
    <DocumentToolbarShell
      ariaLabel="HTML rich edit"
      variant="scroll"
      className="text-xs"
      onEscape={() => runHandle((handle) => void handle.cancel())}
    >
      <span className="shrink-0 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-muted">
        HTML
      </span>

      <Dropdown label="+ Insert" title="+ Insert" minWidth={72} panelWidth={168}>
        {(close) => (
          <>
            {INSERT_BLOCK_TYPES.map(({ label, tag }) => (
              <Item
                key={tag}
                disabled={!richEnabled({ kind: "insertSibling", tag, position: "after" })}
                onRun={() =>
                  closeAfter(close, () => runRich({ kind: "insertSibling", tag, position: "after" }))
                }
              >
                {label}
              </Item>
            ))}
            <Item onRun={() => closeAfter(close, () => runHandle((handle) => handle.requestInsertImage()))}>
              Image
            </Item>
          </>
        )}
      </Dropdown>

      <Sep />

      {renameable && (
        <Dropdown label={`<${tag}>`} title="Block type" minWidth={88} panelWidth={132}>
          {(close) => (
            <>
              {BLOCK_TYPES.map((option) => (
                <Item
                  key={option}
                  active={option === tag}
                  onRun={() =>
                    closeAfter(close, () => runHandle((handle) => handle.changeBlockType(option)))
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
      <Dropdown
        label={
          formatting?.textStyle.fontFamily.mixed
            ? "Mixed"
            : (formatting?.textStyle.fontFamily.value ?? "Font")
        }
        title="Font family"
        minWidth={104}
        panelWidth={150}
      >
        {(close) => (
          <>
            {HTML_RICH_FONTS.map((name) => (
              <Item
                key={name}
                active={formatting?.textStyle.fontFamily.value === name}
                onRun={() =>
                  closeAfter(close, () =>
                    runHandle((handle) => handle.applyTextStyle("fontFamily", name)),
                  )
                }
                style={{ fontFamily: name }}
              >
                {name}
              </Item>
            ))}
            <Item
              onRun={() =>
                closeAfter(close, () =>
                  runHandle((handle) => handle.applyTextStyle("fontFamily", null)),
                )
              }
            >
              Clear font
            </Item>
          </>
        )}
      </Dropdown>
      <Dropdown
        label={
          formatting?.textStyle.fontSize.mixed
            ? "Mixed"
            : (formatting?.textStyle.fontSize.value?.replace(/pt$/i, "") ?? "Size")
        }
        title="Font size"
        minWidth={56}
        panelWidth={72}
      >
        {(close) => (
          <>
            {HTML_RICH_SIZES.map((size) => (
              <Item
                key={size}
                active={formatting?.textStyle.fontSize.value === `${size}pt`}
                onRun={() =>
                  closeAfter(close, () =>
                    runHandle((handle) => handle.applyTextStyle("fontSize", `${size}pt`)),
                  )
                }
              >
                {size}
              </Item>
            ))}
            <Item
              onRun={() =>
                closeAfter(close, () =>
                  runHandle((handle) => handle.applyTextStyle("fontSize", null)),
                )
              }
            >
              Clear size
            </Item>
          </>
        )}
      </Dropdown>

      <Sep />
      <Group>
        <TBtn
          label="B"
          ariaLabel="Bold"
          title="Bold"
          bold
          active={formatting?.marks.strong.active}
          disabled={formatting ? !formatting.marks.strong.enabled : false}
          onRun={() => runHandle((handle) => handle.toggleMark("strong"))}
        />
        <TBtn
          label="I"
          ariaLabel="Italic"
          title="Italic"
          italic
          active={formatting?.marks.em.active}
          disabled={formatting ? !formatting.marks.em.enabled : false}
          onRun={() => runHandle((handle) => handle.toggleMark("em"))}
        />
        <TBtn
          label="</>"
          ariaLabel="Inline code"
          title="Inline code"
          width={36}
          active={formatting?.marks.code.active}
          disabled={formatting ? !formatting.marks.code.enabled : false}
          onRun={() => runHandle((handle) => handle.toggleMark("code"))}
        />
        <TBtn
          label="S"
          ariaLabel="Strikethrough"
          title="Strikethrough"
          strike
          active={formatting?.marks.strike.active}
          disabled={formatting ? !formatting.marks.strike.enabled : false}
          onRun={() => runHandle((handle) => handle.toggleMark("strike"))}
        />
        <TBtn
          label="U"
          ariaLabel="Underline"
          title="Underline"
          underline
          active={formatting?.marks.underline.active}
          disabled={formatting ? !formatting.marks.underline.enabled : false}
          onRun={() => runHandle((handle) => handle.toggleMark("underline"))}
        />
      </Group>

      <Sep />
      <Group>
        <Dropdown label="Text color" title="Text color" minWidth={76} panelWidth={188}>
          {(close) => (
            <ColorGrid
              colors={[...HTML_TEXT_COLORS]}
              onPick={(hex) =>
                closeAfter(close, () =>
                  runHandle((handle) => handle.applyTextStyle("color", `#${hex}`)),
                )
              }
              onClear={() =>
                closeAfter(close, () => runHandle((handle) => handle.applyTextStyle("color", null)))
              }
              clearLabel="Automatic color"
            />
          )}
        </Dropdown>
        <Dropdown label="Highlight" title="Highlight" minWidth={70} panelWidth={188}>
          {(close) => (
            <ColorGrid
              colors={[...HTML_HIGHLIGHT_COLORS]}
              onPick={(hex) =>
                closeAfter(close, () =>
                  runHandle((handle) => handle.applyTextStyle("backgroundColor", `#${hex}`)),
                )
              }
              onClear={() =>
                closeAfter(close, () =>
                  runHandle((handle) => handle.applyTextStyle("backgroundColor", null)),
                )
              }
              clearLabel="No highlight"
            />
          )}
        </Dropdown>
      </Group>

      <Sep />
      <Group>
        <TBtn
          label="Insert image"
          ariaLabel="Insert image"
          title="Insert an image at the end of this block"
          width={80}
          disabled={!richEnabled({ kind: "imageInsert", src: "image.png", position: "end" })}
          onRun={() => runHandle((handle) => handle.requestInsertImage())}
        />
        <TBtn
          label="Add link"
          ariaLabel="Add link"
          title="Wrap the selected text in a link"
          width={64}
          underline
          disabled={formatting ? !formatting.canAddLink : false}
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
      <Group>
        <TBtn
          label="↑"
          ariaLabel="Move block up"
          title="Move this block before its previous sibling"
          width={28}
          disabled={!richEnabled({ kind: "moveUp" })}
          onRun={() => runRich({ kind: "moveUp" })}
        />
        <TBtn
          label="↓"
          ariaLabel="Move block down"
          title="Move this block after its next sibling"
          width={28}
          disabled={!richEnabled({ kind: "moveDown" })}
          onRun={() => runRich({ kind: "moveDown" })}
        />
      </Group>

      <Sep />
      {tableCell && (
        <>
          <Dropdown label="Row" title="Row" minWidth={58} panelWidth={164}>
            {(close) => (
              <>
                <Item
                  disabled={!structuralEnabled("table", "insertRow")}
                  onRun={() => closeAfter(close, () => structural("table", "insertRow"))}
                >
                  Insert table row below
                </Item>
                <Item
                  disabled={!structuralEnabled("table", "deleteRow")}
                  onRun={() => closeAfter(close, () => structural("table", "deleteRow"))}
                >
                  Delete table row
                </Item>
              </>
            )}
          </Dropdown>
          <Dropdown label="Column" title="Column" minWidth={70} panelWidth={164}>
            {(close) => (
              <>
                <Item
                  disabled={!structuralEnabled("table", "insertColumn")}
                  onRun={() => closeAfter(close, () => structural("table", "insertColumn"))}
                >
                  Insert table column
                </Item>
                <Item
                  disabled={!structuralEnabled("table", "deleteColumn")}
                  onRun={() => closeAfter(close, () => structural("table", "deleteColumn"))}
                >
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
              <Item
                disabled={!structuralEnabled("list", "insertItem")}
                onRun={() => closeAfter(close, () => structural("list", "insertItem"))}
              >
                Insert list item
              </Item>
              <Item
                disabled={!structuralEnabled("list", "deleteItem")}
                onRun={() => closeAfter(close, () => structural("list", "deleteItem"))}
              >
                Delete list item
              </Item>
            </>
          )}
        </Dropdown>
      )}
      <Dropdown label="More" title="More" minWidth={64} panelWidth={156}>
        {(close) => (
          <>
            <Item
              onRun={() =>
                closeAfter(close, () => runHandle((handle) => handle.requestProperties()))
              }
            >
              Properties
            </Item>
            <Item onRun={() => closeAfter(close, () => void onEditSource?.())}>Edit source</Item>
            {!tableCell && !listItem && (
              <>
                <Item
                  disabled={!richEnabled({ kind: "wrap" })}
                  onRun={() => closeAfter(close, () => runRich({ kind: "wrap" }))}
                >
                  Wrap block
                </Item>
                <Item
                  disabled={!richEnabled({ kind: "unwrap" })}
                  onRun={() => closeAfter(close, () => runRich({ kind: "unwrap" }))}
                >
                  Unwrap block
                </Item>
                <Item
                  disabled={!richEnabled({ kind: "deleteNode" })}
                  onRun={() => closeAfter(close, () => runRich({ kind: "deleteNode" }))}
                >
                  Delete block
                </Item>
              </>
            )}
          </>
        )}
      </Dropdown>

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
    </DocumentToolbarShell>
  );
}

// HtmlCommandAdapter — thin adapter that owns HTML toolbar controls via the
// shared DocumentToolbarShell (shell = geometry/a11y/overflow/sticky;
// adapter = format-local commands). Proves consistency without merging
// correctness models. Re-exported for §7 adapter wiring.
export const HtmlCommandAdapter = HtmlRichEditToolbar;
