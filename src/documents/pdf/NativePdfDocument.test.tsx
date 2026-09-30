// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MacPdfReadPaneProps } from "./MacPdfReadPane";
import type { ComponentProps } from "react";
import type { PdfViewer } from "./PdfViewer";

const mocks = vi.hoisted(() => ({
  mac: true,
  nativeProps: null as MacPdfReadPaneProps | null,
  legacyProps: null as ComponentProps<typeof PdfViewer> | null,
  nativeMounts: 0,
  legacyMounts: 0,
}));
vi.mock("../../platform", () => ({ isMac: () => mocks.mac }));
vi.mock("../../state/diagnostics", () => ({ logError: vi.fn() }));
vi.mock("./MacPdfReadPane", async () => {
  const { useEffect } = await import("react");
  return {
    MacPdfReadPane: (props: MacPdfReadPaneProps) => {
      mocks.nativeProps = props;
      useEffect(() => {
        mocks.nativeMounts += 1;
      }, []);
      return <div>Native reading</div>;
    },
  };
});
vi.mock("./PdfViewer", async () => {
  const { useEffect } = await import("react");
  return {
    PdfViewer: (props: ComponentProps<typeof PdfViewer>) => {
      mocks.legacyProps = props;
      useEffect(() => {
        mocks.legacyMounts += 1;
      }, []);
      return <div>PDF editing</div>;
    },
  };
});
import { NativePdfDocument } from "./NativePdfDocument";

beforeEach(() => {
  mocks.mac = true;
  mocks.nativeProps = null;
  mocks.legacyProps = null;
  mocks.nativeMounts = 0;
  mocks.legacyMounts = 0;
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
});
afterEach(() => {
  cleanup();
  delete (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

describe("NativePdfDocument", () => {
  it("mounts only native reading until an explicit action, preserving page & editor lifetime", async () => {
    const props = { documentPath: "/scan.pdf", url: "viewright-stream://pdf", active: true };
    const { rerender } = render(<NativePdfDocument {...props} />);
    await screen.findByText("Native reading");
    expect(mocks.legacyMounts).toBe(0);
    const view = { page: 50, scale: 1.75, fit: null, rotation: 90 } as const;
    await act(async () =>
      mocks.nativeProps?.onRequestEditing({ kind: "annotation", mode: "ink" }, view),
    );
    await screen.findByText("PDF editing");
    expect(mocks.legacyProps?.initialView).toEqual(view);
    expect(mocks.legacyProps?.initialEditingAction).toEqual({ kind: "annotation", mode: "ink" });
    rerender(<NativePdfDocument {...props} active={false} />);
    rerender(<NativePdfDocument {...props} url="viewright-stream://reloaded" />);
    await waitFor(() => expect(mocks.legacyProps?.url).toBe("viewright-stream://reloaded"));
    expect(mocks.legacyMounts).toBe(1);
    expect(mocks.nativeMounts).toBe(1);
  });

  it("uses existing PDF viewer on Windows", async () => {
    mocks.mac = false;
    render(<NativePdfDocument documentPath="C:\\scan.pdf" url="test.pdf" />);
    await screen.findByText("PDF editing");
    expect(mocks.nativeMounts).toBe(0);
  });

  it("preserves last native view on fallback without starting editing", async () => {
    render(<NativePdfDocument documentPath="/scan.pdf" url="test.pdf" />);
    await screen.findByText("Native reading");
    await act(async () => {
      mocks.nativeProps?.onViewState?.({ page: 3, scale: 2 });
      mocks.nativeProps?.onRequestFallback(new Error("native open failed"));
    });
    await screen.findByText("PDF editing");
    expect(mocks.legacyProps?.initialView).toEqual({ page: 3, scale: 2 });
    expect(mocks.legacyProps?.initialEditingAction).toBeUndefined();
  });
});
