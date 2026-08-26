// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, type MutableRefObject } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);
import type { HtmlSafeBlockEditorHandle } from "./HtmlSafeBlockEditor";
import { HtmlRichEditToolbar } from "./HtmlRichEditToolbar";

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

function setup(options?: { anchorHref?: string; anchorSrc?: string; attachHandle?: boolean }) {
  const handle = makeHandle();
  const handleRef = createRef<HtmlSafeBlockEditorHandle>();
  const onRichOp = vi.fn();
  render(
    <HtmlRichEditToolbar
      handleRef={handleRef}
      anchorHref={options?.anchorHref}
      anchorSrc={options?.anchorSrc}
      onRichOp={onRichOp}
    />,
  );
  // HtmlDocument attaches the editor ref in the same commit the toolbar mounts;
  // mirror that by assigning after render unless the test wants the late-ref window.
  if (options?.attachHandle !== false) {
    (handleRef as MutableRefObject<HtmlSafeBlockEditorHandle | null>).current =
      handle as unknown as HtmlSafeBlockEditorHandle;
  }
  return { handleRef, handle, onRichOp };
}

describe("HtmlRichEditToolbar (inline format bar)", () => {
  it("renders a toolbar with mark and session controls", () => {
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
    // Block-shape controls (Block type, +Insert, Move, More) live in HtmlBlockEditToolbar now.
    expect(screen.queryByRole("button", { name: "Block type" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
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

  it("renders planner-rejected operations as disabled rather than attempting a toast-only failure", () => {
    const canRichOp = vi.fn((op: { kind: string }) => op.kind !== "imageInsert");
    render(
      <HtmlRichEditToolbar
        handleRef={createRef<HtmlSafeBlockEditorHandle>()}
        canRichOp={canRichOp as (op: import("./htmlOperationPlanner").RichBlockOp) => boolean}
      />,
    );
    expect(screen.getByRole("button", { name: "Insert image" })).toBeDisabled();
    expect(canRichOp).toHaveBeenCalledWith({ kind: "imageInsert", src: "image.png", position: "end" });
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
