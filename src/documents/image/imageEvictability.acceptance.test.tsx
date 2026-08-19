// @vitest-environment jsdom
/**
 * Acceptance harness for VR-P0-3 (externalize the image edit recipe).
 *
 * A dirty image tab currently cannot be cold-unmounted: `NativeImageEdit` and the undo/redo stacks
 * live in refs inside `ImageViewer`, so unmounting loses the edits. That makes an edited image
 * pane pinned — the unbounded protected-pane path the resource contract calls out.
 *
 * The first test pins today's behavior so it cannot regress unnoticed. The second is a tripwire:
 * `it.fails` PASSES while the assertion inside is false, so this file is green on main and turns
 * RED the moment the recipe is externalized. When that happens, flip `it.fails` to `it` — that
 * flip is the acceptance signal for the ticket, not a test failure to work around.
 *
 * See docs/format-architecture/tickets/VR-P0-3-image-edit-externalization.md
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../types";
import { ImageViewer } from "./ImageViewer";
import {
  documentHasPinnedState,
  getResourceCensus,
  resetResourceCensusForTests,
} from "../../app/resourceCensus";
import {
  getImageEditSnapshot,
  resetImageEditStoreForTests,
} from "./imageEditStore";

// documentPrinting.ts statically imports pdfjs-dist (see VR-P0-1b); its canvas module touches
// DOMMatrix at eval time, which jsdom lacks.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
vi.mock("../../state/tauriBridge", () => ({ listSiblingImages: vi.fn(async () => []) }));
vi.mock("./ImageViewerToolbar", () => ({
  ImageViewerToolbar: ({
    onTool,
    onUndo,
    onRedo,
  }: {
    onTool: (tool: "text") => void;
    onUndo: () => void;
    onRedo: () => void;
  }) => (
    <>
      <button type="button" onClick={() => onTool("text")}>
        text
      </button>
      <button type="button" onClick={onUndo}>
        undo
      </button>
      <button type="button" onClick={onRedo}>
        redo
      </button>
    </>
  ),
}));
vi.mock("./ImageViewerStage", () => ({
  ImageViewerStage: ({ edit }: { edit: { text: unknown[] } }) => (
    <div data-testid="stage" data-text-count={edit.text.length} />
  ),
}));

const imageDoc: LoadedDocument = {
  path: "D:\\ViewRight QA\\image.png",
  displayName: "image.png",
  format: "image",
  content: "data:image/png;base64,iVBORw0KGgo=",
};

/** Render, then make the image dirty by adding one text layer. */
async function renderDirtyImage() {
  const view = render(<ImageViewer doc={imageDoc} onChange={vi.fn()} registerSave={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "text" }));
  await waitFor(() => expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"));
  return view;
}

describe("image pane evictability", () => {
  beforeEach(() => {
    resetResourceCensusForTests();
    resetImageEditStoreForTests();
  });
  afterEach(cleanup);

  it("registers a live image-viewer resource while mounted and releases it on unmount", async () => {
    const view = await renderDirtyImage();
    expect(getResourceCensus().byKind["image-viewer"]).toBe(1);

    view.unmount();
    const census = getResourceCensus();
    expect(census.byKind["image-viewer"] ?? 0).toBe(0);
    expect(census.totals.acquired).toBe(census.totals.released);
  });

  it("reports an edited image as dirty", async () => {
    await renderDirtyImage();
    const image = getResourceCensus().byFormat.image;
    expect((image?.pinnedDirty ?? 0) + (image?.evictableDirty ?? 0)).toBe(1);
  });

  // TRIPWIRE — see file header. Passes while the image is still pinned; fails once VR-P0-3 lands.
  it("VR-P0-3: an edited image no longer pins its pane", async () => {
    await renderDirtyImage();

    expect(documentHasPinnedState(imageDoc.path)).toBe(false);
    expect(getResourceCensus().byFormat.image?.evictableDirty).toBe(1);
    expect(getResourceCensus().byFormat.image?.pinnedDirty).toBe(0);
  });

  it("restores the exact recipe and undo/redo history after unmount and remount", async () => {
    const first = await renderDirtyImage();
    // second edit gives undo depth 2
    fireEvent.click(screen.getByRole("button", { name: "text" }));
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "2"));

    const before = getImageEditSnapshot(imageDoc.path);
    expect(before?.edit.text.length).toBe(2);
    expect(before?.undo.length).toBe(2);
    expect(before?.redo.length).toBe(0);

    first.unmount();
    // Store survives eviction-style unmount
    const survived = getImageEditSnapshot(imageDoc.path);
    expect(survived?.edit.text.length).toBe(2);
    expect(survived?.undo.length).toBe(2);

    render(<ImageViewer doc={imageDoc} onChange={vi.fn()} registerSave={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "2"));

    // undo back through pre-unmount history
    fireEvent.click(screen.getByRole("button", { name: "undo" }));
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"));
    fireEvent.click(screen.getByRole("button", { name: "undo" }));
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "0"));

    // redo restores
    fireEvent.click(screen.getByRole("button", { name: "redo" }));
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"));
    fireEvent.click(screen.getByRole("button", { name: "redo" }));
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "2"));

    const afterRedo = getImageEditSnapshot(imageDoc.path);
    expect(afterRedo?.edit.text.length).toBe(2);
    expect(afterRedo?.undo.length).toBe(2);
    expect(afterRedo?.redo.length).toBe(0);
  });
});
