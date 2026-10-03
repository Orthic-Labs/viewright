// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfToolbar } from "./PdfToolbar";

afterEach(cleanup);

function props() {
  return {
    panel: null,
    hasOutline: false,
    current: 1,
    numPages: 1,
    pageDraft: null,
    pageShake: false,
    scaleDraft: "100",
    fitMode: null,
    onTogglePanel: vi.fn(),
    onPageDraftChange: vi.fn(),
    onCommitPageDraft: vi.fn(),
    onZoom: vi.fn(),
    onScaleDraftChange: vi.fn(),
    onCommitScaleDraft: vi.fn(),
    onSetFit: vi.fn(),
    onRotate: vi.fn(),
    editorMode: "freeText" as const,
    editorReady: true,
    editorDirty: false,
    onSetEditorMode: vi.fn(),
    freeTextSize: 18,
    onFreeTextSizeChange: vi.fn(),
  };
}

describe("PdfToolbar", () => {
  it("exposes pdf.js FreeText size & publishes changes", () => {
    const input = props();
    render(<PdfToolbar {...input} />);
    const size = screen.getByRole("spinbutton", { name: "Added text size" });
    expect(size).toHaveValue(18);
    fireEvent.change(size, { target: { value: "24" } });
    expect(input.onFreeTextSizeChange).toHaveBeenCalledWith(24);
  });

  it("offers whole-document OCR with live completed/total progress", () => {
    const input = {
      ...props(),
      numPages: 3,
      ocrAvailable: true,
      documentOcrState: {
        status: "running" as const,
        completed: 1,
        total: 3,
        scanned: 1,
        skipped: 0,
        failed: 0,
      },
      onRecognizeDocument: vi.fn(),
    };
    render(<PdfToolbar {...input} />);
    expect(
      screen.getByRole("button", { name: "Live Text — recognizing scanned pages" }),
    ).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("1/3");
  });

  it("dispatches whole-document OCR for a single-page document", () => {
    const input = {
      ...props(),
      ocrAvailable: true,
      documentOcrState: {
        status: "idle" as const,
        completed: 0,
        total: 0,
        scanned: 0,
        skipped: 0,
        failed: 0,
      },
      onRecognizeDocument: vi.fn(),
    };
    render(<PdfToolbar {...input} />);
    fireEvent.click(screen.getByRole("button", { name: "Live Text" }));
    expect(input.onRecognizeDocument).toHaveBeenCalledOnce();
  });

  it("keeps Live Text available in Read mode, where Markup tools are hidden", () => {
    const input = {
      ...props(),
      readOnly: true,
      ocrAvailable: true,
      documentOcrState: {
        status: "idle" as const,
        completed: 0,
        total: 0,
        scanned: 0,
        skipped: 0,
        failed: 0,
      },
      onRecognizeDocument: vi.fn(),
      onToggleTextEdit: vi.fn(),
    };
    render(<PdfToolbar {...input} />);
    expect(screen.queryByRole("button", { name: "Edit PDF text" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Live Text" }));
    expect(input.onRecognizeDocument).toHaveBeenCalledOnce();
  });

  it("labels text editing without offering scanned-text rewriting", () => {
    render(<PdfToolbar {...props()} onToggleTextEdit={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Edit PDF text" })).toHaveAttribute(
      "title",
      "Edit existing PDF text",
    );
  });
});
