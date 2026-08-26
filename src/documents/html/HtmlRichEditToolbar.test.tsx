// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, type MutableRefObject } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);
import type { BlockDraftSnapshot } from "../../app/blockDrafts";
import type { HtmlSafeBlockEditorHandle } from "./HtmlSafeBlockEditor";
import { HtmlRichEditToolbar } from "./HtmlRichEditToolbar";

function makeSnapshot(overrides?: Partial<BlockDraftSnapshot>): BlockDraftSnapshot {
  return {
    identity: { documentPath: "/tmp/doc.html", pagePath: "doc.html" },
    blockKind: "html:p",
    originalRevision: "r1",
    originalText: "Hello",
    currentText: "Hello",
    status: "modified",
    ...overrides,
  };
}

function makeHandle() {
  return {
    focus: vi.fn(),
    changeBlockType: vi.fn(),
    toggleMark: vi.fn(),
    applyTextStyle: vi.fn(),
    requestAddLink: vi.fn(),
    requestEditLink: vi.fn(),
    requestReplaceImage: vi.fn(),
    requestInsertImage: vi.fn(),
    requestProperties: vi.fn(),
    done: vi.fn(),
    cancel: vi.fn(),
  };
}

function setup(options?: {
  snapshot?: BlockDraftSnapshot;
  anchorHref?: string;
  anchorSrc?: string;
  attachHandle?: boolean;
}) {
  const handle = makeHandle();
  const handleRef = createRef<HtmlSafeBlockEditorHandle>();
  const onRichOp = vi.fn();
  const onStructuralOp = vi.fn();
  const onEditSource = vi.fn();
  render(
    <HtmlRichEditToolbar
      handleRef={handleRef}
      snapshot={options?.snapshot ?? makeSnapshot()}
      anchorHref={options?.anchorHref}
      anchorSrc={options?.anchorSrc}
      onRichOp={onRichOp}
      onStructuralOp={onStructuralOp}
      onEditSource={onEditSource}
    />,
  );
  // HtmlDocument attaches the editor ref in the same commit the toolbar mounts;
  // mirror that by assigning after render unless the test wants the late-ref window.
  if (options?.attachHandle !== false) {
    (handleRef as MutableRefObject<HtmlSafeBlockEditorHandle | null>).current =
      handle as unknown as HtmlSafeBlockEditorHandle;
  }
  return { handleRef, handle, onRichOp, onStructuralOp, onEditSource };
}

describe("HtmlRichEditToolbar", () => {
  it("renders a toolbar with mark, block, and session controls for ordinary blocks", () => {
    setup();
    const toolbar = screen.getByRole("toolbar", { name: "HTML rich edit" });
    expect(toolbar).toBeInTheDocument();
    for (const name of [
      "Bold",
      "Italic",
      "Inline code",
      "Strikethrough",
      "Underline",
      "Insert image",
      "Add link",
      "Cancel",
      "Done",
    ]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Block type" })).toHaveTextContent("<p>");
  });

  it("routes mark toggles and link add through the editor handle", () => {
    const { handle } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(handle.toggleMark).toHaveBeenCalledWith("strong");
    fireEvent.click(screen.getByRole("button", { name: "Italic" }));
    expect(handle.toggleMark).toHaveBeenCalledWith("em");
    fireEvent.click(screen.getByRole("button", { name: "Inline code" }));
    expect(handle.toggleMark).toHaveBeenCalledWith("code");
    fireEvent.click(screen.getByRole("button", { name: "Strikethrough" }));
    expect(handle.toggleMark).toHaveBeenCalledWith("strike");
    fireEvent.click(screen.getByRole("button", { name: "Underline" }));
    expect(handle.toggleMark).toHaveBeenCalledWith("underline");
    fireEvent.click(screen.getByRole("button", { name: "Add link" }));
    expect(handle.requestAddLink).toHaveBeenCalledTimes(1);
  });

  it("routes font, size, text color, and highlight through the editor handle", () => {
    const { handle } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Font family" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Arial" }));
    expect(handle.applyTextStyle).toHaveBeenCalledWith("fontFamily", "Arial");
    fireEvent.click(screen.getByRole("button", { name: "Font size" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "18" }));
    expect(handle.applyTextStyle).toHaveBeenCalledWith("fontSize", "18pt");
    fireEvent.click(screen.getByRole("button", { name: "Text color" }));
    fireEvent.mouseDown(screen.getByRole("button", { name: "Red" }));
    expect(handle.applyTextStyle).toHaveBeenCalledWith("color", "#E5484D");
    fireEvent.click(screen.getByRole("button", { name: "Highlight" }));
    fireEvent.mouseDown(screen.getByRole("button", { name: "Yellow" }));
    expect(handle.applyTextStyle).toHaveBeenCalledWith("backgroundColor", "#FFFF00");
  });

  it("routes wrap/unwrap/delete through the rich-op callback and Properties through the handle", () => {
    const { handle, onRichOp, onEditSource } = setup();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Wrap block" }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Unwrap block" }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete block" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "wrap" });
    expect(onRichOp).toHaveBeenCalledWith({ kind: "unwrap" });
    expect(onRichOp).toHaveBeenCalledWith({ kind: "deleteNode" });
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Properties" }));
    expect(handle.requestProperties).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit source" }));
    expect(onEditSource).toHaveBeenCalledTimes(1);
  });

  it("routes the + Insert menu's block types through the rich-op callback", () => {
    const { onRichOp } = setup();
    fireEvent.click(screen.getByRole("button", { name: "+ Insert" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Quote" }));
    expect(onRichOp).toHaveBeenCalledWith({
      kind: "insertSibling",
      tag: "blockquote",
      position: "after",
    });
    fireEvent.click(screen.getByRole("button", { name: "+ Insert" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Divider" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "insertSibling", tag: "hr", position: "after" });
  });

  it("routes the + Insert menu's Image entry through the existing per-block image handle", () => {
    const { handle } = setup();
    fireEvent.click(screen.getByRole("button", { name: "+ Insert" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Image" }));
    expect(handle.requestInsertImage).toHaveBeenCalledTimes(1);
  });

  it("renders planner-rejected operations as disabled rather than attempting a toast-only failure", () => {
    const canRichOp = vi.fn((op: { kind: string }) => op.kind !== "unwrap");
    render(
      <HtmlRichEditToolbar
        handleRef={createRef<HtmlSafeBlockEditorHandle>()}
        snapshot={makeSnapshot()}
        canRichOp={canRichOp as (op: import("./htmlOperationPlanner").RichBlockOp) => boolean}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menuitem", { name: "Unwrap block" })).toBeDisabled();
    expect(canRichOp).toHaveBeenCalledWith({ kind: "unwrap" });
  });

  it("renames the block through the handle via the block-type select", () => {
    const { handle } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Block type" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "<h2>" }));
    expect(handle.changeBlockType).toHaveBeenCalledWith("h2");
  });

  it("reflects the draft targetTag in the block-type select", () => {
    setup({ snapshot: makeSnapshot({ targetTag: "html:h2" }) });
    expect(screen.getByRole("button", { name: "Block type" })).toHaveTextContent("<h2>");
  });

  it("renders table structural actions plus Properties for table cells", () => {
    const { onStructuralOp } = setup({ snapshot: makeSnapshot({ blockKind: "html:td" }) });
    expect(screen.getByRole("button", { name: "Column" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Row" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Item" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Column" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Insert table column" }));
    expect(onStructuralOp).toHaveBeenCalledWith("table", "insertColumn");
  });

  it("renders list structural actions plus Properties for list items", () => {
    const { onStructuralOp } = setup({ snapshot: makeSnapshot({ blockKind: "html:li" }) });
    expect(screen.getByRole("button", { name: "Item" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Column" })).toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Item" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Insert list item" }));
    expect(onStructuralOp).toHaveBeenCalledWith("list", "insertItem");
  });

  it("does not render structural actions for ordinary blocks", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Insert table row below" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Insert list item" })).toBeNull();
  });

  it("renders link controls when the selection landed on an anchor and routes remove/edit", () => {
    const { handle, onRichOp } = setup({ anchorHref: "https://example.com" });
    fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
    expect(onRichOp).toHaveBeenCalledWith({ kind: "removeLink" });
    fireEvent.click(screen.getByRole("button", { name: "Edit link" }));
    expect(handle.requestEditLink).toHaveBeenCalledWith("https://example.com");
  });

  it("renders an image control when the selection landed on an image and routes replace", () => {
    const { handle } = setup({ anchorSrc: "old.png" });
    fireEvent.click(screen.getByRole("button", { name: "Replace image" }));
    expect(handle.requestReplaceImage).toHaveBeenCalledWith("old.png");
  });

  it("routes image insertion through the editor prompt", () => {
    const { handle } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Insert image" }));
    expect(handle.requestInsertImage).toHaveBeenCalledTimes(1);
  });

  it("routes Done and Cancel through the editor handle", () => {
    const { handle } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(handle.done).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(handle.cancel).toHaveBeenCalledTimes(1);
  });

  it("treats handle-driven clicks as no-ops while the editor handle is not attached yet", () => {
    const { handleRef } = setup({ attachHandle: false });
    expect(handleRef.current).toBeNull();
    // The toolbar can mount one render pass before the editor attaches the ref;
    // handle-driven controls must degrade to silent no-ops instead of throwing.
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    fireEvent.click(screen.getByRole("button", { name: "Add link" }));
    expect(handleRef.current).toBeNull();
  });
});
