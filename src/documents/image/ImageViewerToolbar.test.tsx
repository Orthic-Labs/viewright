// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageViewerToolbar } from "./ImageViewerToolbar";

afterEach(() => cleanup());

function renderToolbar(overrides: Partial<ComponentProps<typeof ImageViewerToolbar>> = {}) {
  const props: ComponentProps<typeof ImageViewerToolbar> = {
    tool: "view",
    zoomLabel: "87%",
    fitActive: true,
    actualActive: false,
    disabled: false,
    edited: false,
    canUndo: false,
    canRedo: false,
    flippedX: false,
    flippedY: false,
    adjustments: { brightness: 100, contrast: 100, saturation: 100, grayscale: 0, sepia: 0 },
    resize: { mode: "original" },
    cropRatio: null,
    selectedText: null,
    onTool: vi.fn(),
    onFit: vi.fn(),
    onActual: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onZoomPreset: vi.fn(),
    onRotateLeft: vi.fn(),
    onRotateRight: vi.fn(),
    onFlipX: vi.fn(),
    onFlipY: vi.fn(),
    onReset: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onCropRatio: vi.fn(),
    onCropApply: vi.fn(),
    onCropCancel: vi.fn(),
    onCropClear: vi.fn(),
    onAddText: vi.fn(),
    onTextPatch: vi.fn(),
    onTextDelete: vi.fn(),
    onAdjustment: vi.fn(),
    onResize: vi.fn(),
    ...overrides,
  };
  render(<ImageViewerToolbar {...props} />);
  return props;
}

describe("ImageViewerToolbar", () => {
  it("offers a structured zoom percent selector", () => {
    const props = renderToolbar();

    const zoom = screen.getByRole("combobox", { name: "Zoom percent" });
    expect(zoom).toHaveValue("87");

    fireEvent.change(zoom, { target: { value: "150" } });

    expect(props.onZoomPreset).toHaveBeenCalledWith(150);
  });
});
