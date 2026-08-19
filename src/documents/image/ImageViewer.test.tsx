// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../types";
import { ImageViewer } from "./ImageViewer";
import { resetImageEditStoreForTests } from "./imageEditStore";

// documentPrinting.ts statically imports pdfjs-dist for the PDF print path; its canvas module
// references DOMMatrix at eval time, which jsdom doesn't provide. This test never prints a PDF, so a
// bare mock is enough.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

const bridge = vi.hoisted(() => ({
  listSiblingImages: vi.fn(async () => [
    "D:\\ViewRight QA\\first.png",
    "D:\\ViewRight QA\\image.png",
    "D:\\ViewRight QA\\third.png",
  ]),
}));

vi.mock("../../state/tauriBridge", () => bridge);

vi.mock("./ImageViewerToolbar", () => ({
  ImageViewerToolbar: ({ onTool }: { onTool: (tool: "text") => void }) => (
    <div>
      <button type="button" onClick={() => onTool("text")}>
        text
      </button>
      <input aria-label="Toolbar text input" />
    </div>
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

describe("ImageViewer text keyboard deletion", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    resetImageEditStoreForTests();
  });

  it("deletes the selected text layer when Delete is pressed outside a text input", async () => {
    render(<ImageViewer doc={imageDoc} onChange={vi.fn()} registerSave={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "text" }));
    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"),
    );

    fireEvent.keyDown(window, { key: "Delete" });

    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "0"),
    );
  });

  it("lets Delete edit focused toolbar text instead of removing the selected layer", async () => {
    render(<ImageViewer doc={imageDoc} onChange={vi.fn()} registerSave={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "text" }));
    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"),
    );

    fireEvent.keyDown(screen.getByLabelText("Toolbar text input"), { key: "Delete" });

    expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1");
  });

  it("adds another text layer when the text tool is clicked again", async () => {
    render(<ImageViewer doc={imageDoc} onChange={vi.fn()} registerSave={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "text" }));
    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"),
    );

    fireEvent.click(screen.getByRole("button", { name: "text" }));

    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "2"),
    );
  });

  it("ignores global Delete and Arrow keys while mounted inactive", async () => {
    const onOpenSibling = vi.fn();
    render(
      <ImageViewer
        doc={imageDoc}
        active={false}
        onChange={vi.fn()}
        registerSave={vi.fn()}
        onOpenSibling={onOpenSibling}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "text" }));
    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"),
    );
    await waitFor(() => expect(bridge.listSiblingImages).toHaveBeenCalled());

    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1");
    expect(onOpenSibling).not.toHaveBeenCalled();
  });
});
