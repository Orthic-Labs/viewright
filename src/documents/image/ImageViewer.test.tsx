// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../types";
import { ImageViewer } from "./ImageViewer";
import { getImageEditSnapshot, resetImageEditStoreForTests } from "./imageEditStore";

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
  ImageViewerToolbar: ({ onTool }: { onTool: (tool: "text" | "view") => void }) => (
    <div>
      <button type="button" onClick={() => onTool("text")}>
        text
      </button>
      <button type="button" onClick={() => onTool("view")}>
        view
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

const firstDoc: LoadedDocument = {
  path: "D:\\ViewRight QA\\first.png",
  displayName: "first.png",
  format: "image",
  assetUrl: "asset://first",
  content: "data:image/png;base64,first",
};

const siblingDocs: Record<string, LoadedDocument> = {
  [firstDoc.path]: firstDoc,
  [imageDoc.path]: { ...imageDoc, assetUrl: "asset://image" },
};

const originalDecode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");

function SameMountedPagingHarness() {
  const [doc, setDoc] = useState(firstDoc);
  return (
    <ImageViewer
      doc={doc}
      onChange={vi.fn()}
      registerSave={vi.fn()}
      onOpenSibling={(_, targetPath) => setDoc(siblingDocs[targetPath] ?? firstDoc)}
    />
  );
}

describe("ImageViewer text keyboard deletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetImageEditStoreForTests();
    Object.defineProperty(HTMLImageElement.prototype, "decode", {
      configurable: true,
      writable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });
  });

  afterEach(() => {
    cleanup();
    if (originalDecode) Object.defineProperty(HTMLImageElement.prototype, "decode", originalDecode);
    else delete (HTMLImageElement.prototype as HTMLImageElement & { decode?: unknown }).decode;
  });

  it("notifies parent outside render & records each text edit once", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    function Harness() {
      const [changes, setChanges] = useState(0);
      return (
        <>
          <output data-testid="changes">{changes}</output>
          <ImageViewer
            doc={imageDoc}
            onChange={() => setChanges((value) => value + 1)}
            registerSave={vi.fn()}
          />
        </>
      );
    }
    try {
      render(<Harness />);
      fireEvent.click(screen.getByRole("button", { name: "text" }));
      await waitFor(() =>
        expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"),
      );
      fireEvent.keyDown(window, { key: "Delete" });
      await waitFor(() =>
        expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "0"),
      );
      expect(screen.getByTestId("changes")).toHaveTextContent("2");
      expect(getImageEditSnapshot(imageDoc.path)?.undo).toHaveLength(2);
      expect(
        errors.mock.calls.some((args) => args.join(" ").includes("Cannot update a component")),
      ).toBe(false);
    } finally {
      errors.mockRestore();
    }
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

  it("preserves each sibling edit and history across same-mounted A-to-B-to-A paging", async () => {
    render(<SameMountedPagingHarness />);

    await waitFor(() => expect(bridge.listSiblingImages).toHaveBeenCalledWith(firstDoc.path));
    fireEvent.click(screen.getByRole("button", { name: "text" }));
    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"),
    );

    fireEvent.click(screen.getByRole("button", { name: "view" }));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await waitFor(() => expect(bridge.listSiblingImages).toHaveBeenCalledWith(imageDoc.path));
    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "0"),
    );
    fireEvent.click(screen.getByRole("button", { name: "text" }));
    fireEvent.click(screen.getByRole("button", { name: "text" }));
    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "2"),
    );

    fireEvent.click(screen.getByRole("button", { name: "view" }));
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await waitFor(() => expect(bridge.listSiblingImages).toHaveBeenCalledWith(firstDoc.path));
    await waitFor(() =>
      expect(screen.getByTestId("stage")).toHaveAttribute("data-text-count", "1"),
    );

    expect(getImageEditSnapshot(firstDoc.path)?.edit.text).toHaveLength(1);
    expect(getImageEditSnapshot(firstDoc.path)?.undo).toHaveLength(1);
    expect(getImageEditSnapshot(imageDoc.path)?.edit.text).toHaveLength(2);
    expect(getImageEditSnapshot(imageDoc.path)?.undo).toHaveLength(2);
  });
});
