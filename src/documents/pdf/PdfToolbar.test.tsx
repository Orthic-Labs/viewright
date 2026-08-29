// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PdfToolbar } from "./PdfToolbar";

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
});
