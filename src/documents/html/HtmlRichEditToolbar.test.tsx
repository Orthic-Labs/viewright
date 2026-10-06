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
  it("renders planner-rejected operations as disabled rather than attempting a toast-only failure", () => {
    const canRichOp = vi.fn((op: { kind: string }) => op.kind !== "imageInsert");
    render(
      <HtmlRichEditToolbar
        handleRef={createRef<HtmlSafeBlockEditorHandle>()}
        canRichOp={canRichOp as (op: import("./htmlOperationPlanner").RichBlockOp) => boolean}
      />,
    );
    expect(screen.getByRole("button", { name: "Insert image" })).toBeDisabled();
    expect(canRichOp).toHaveBeenCalledWith({
      kind: "imageInsert",
      src: "image.png",
      position: "end",
    });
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
