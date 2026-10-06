// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, type MutableRefObject } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);
import type { BlockDraftSnapshot } from "../../app/blockDrafts";
import type { HtmlSafeBlockEditorHandle } from "./HtmlSafeBlockEditor";
import { HtmlBlockEditToolbar } from "./HtmlBlockEditToolbar";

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

function setup(options?: { snapshot?: BlockDraftSnapshot; attachHandle?: boolean }) {
  const handle = makeHandle();
  const handleRef = createRef<HtmlSafeBlockEditorHandle>();
  const onRichOp = vi.fn();
  const onStructuralOp = vi.fn();
  const onEditSource = vi.fn();
  render(
    <HtmlBlockEditToolbar
      handleRef={handleRef}
      snapshot={options?.snapshot ?? makeSnapshot()}
      onRichOp={onRichOp}
      onStructuralOp={onStructuralOp}
      onEditSource={onEditSource}
    />,
  );
  if (options?.attachHandle !== false) {
    (handleRef as MutableRefObject<HtmlSafeBlockEditorHandle | null>).current =
      handle as unknown as HtmlSafeBlockEditorHandle;
  }
  return { handleRef, handle, onRichOp, onStructuralOp, onEditSource };
}

describe("HtmlBlockEditToolbar (contextual block bar)", () => {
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

  it("renders planner-rejected operations as disabled rather than attempting a toast-only failure", () => {
    const canRichOp = vi.fn((op: { kind: string }) => op.kind !== "unwrap");
    render(
      <HtmlBlockEditToolbar
        handleRef={createRef<HtmlSafeBlockEditorHandle>()}
        snapshot={makeSnapshot()}
        canRichOp={canRichOp as (op: import("./htmlOperationPlanner").RichBlockOp) => boolean}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menuitem", { name: "Unwrap block" })).toBeDisabled();
    expect(canRichOp).toHaveBeenCalledWith({ kind: "unwrap" });
  });

  it("does not render structural actions for ordinary blocks", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Insert table row below" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Insert list item" })).toBeNull();
  });

  it("treats handle-driven clicks as no-ops while the editor handle is not attached yet", () => {
    const { handleRef } = setup({ attachHandle: false });
    expect(handleRef.current).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Block type" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "<h2>" }));
    expect(handleRef.current).toBeNull();
  });
});
