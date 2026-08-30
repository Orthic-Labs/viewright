// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfOcrLayer } from "./PdfOcrLayer";
import { PdfViewerBody } from "./PdfViewerBody";

afterEach(cleanup);

const lines = [
  { text: "Scanned heading", rect: { x: 0.1, y: 0.2, width: 0.5, height: 0.04 }, confidence: null },
  { text: "Second line", rect: { x: 0.2, y: 0.4, width: 0.3, height: 0.03 }, confidence: 0.8 },
];

describe("PdfOcrLayer", () => {
  it("renders selectable transparent text at normalized percentage positions", () => {
    render(<PdfOcrLayer lines={lines} />);

    const text = screen.getByText("Scanned heading");
    expect(text).toHaveStyle({
      left: "10%",
      top: "20%",
      width: "50%",
      height: "4%",
      color: "rgba(0, 0, 0, 0)",
    });
    expect(text.style.userSelect).toBe("text");
    expect(text.parentElement).toHaveAttribute("aria-label", "Recognized text");
    expect(text.parentElement).toHaveAttribute("role", "group");
  });

  it("mounts the OCR layer inside the explicit relative page slot", () => {
    const slotRefs = { current: new Map() } as never;
    render(
      <PdfViewerBody
        panel={null}
        outline={null}
        pdfDoc={null}
        numPages={1}
        current={1}
        rotation={0}
        base={{ w: 100, h: 200 }}
        pageSizes={new Map()}
        scale={1}
        renderErrors={new Map()}
        ocrLinesByPage={new Map([[1, lines]])}
        scrollRef={{ current: null }}
        slotRefs={slotRefs}
        onSelectDestination={vi.fn()}
        onSelectPage={vi.fn()}
      />,
    );

    const layer = screen.getByLabelText("Recognized text");
    expect(layer.parentElement).toHaveClass("relative");
    expect(layer.parentElement).toHaveAttribute("data-page", "1");
  });

  it("keeps an oversized page's left edge inside horizontal scroll range", () => {
    render(
      <PdfViewerBody
        panel={null}
        outline={null}
        pdfDoc={null}
        numPages={1}
        current={1}
        rotation={0}
        base={{ w: 100, h: 200 }}
        pageSizes={new Map()}
        scale={2}
        renderErrors={new Map()}
        ocrLinesByPage={new Map()}
        scrollRef={{ current: null }}
        slotRefs={{ current: new Map() }}
        onSelectDestination={vi.fn()}
        onSelectPage={vi.fn()}
      />,
    );

    const scroller = screen.getByRole("region", { name: "PDF pages" });
    expect(scroller.firstElementChild).toHaveClass("min-w-full", "items-start");
    expect(scroller.querySelector("[data-page='1']")).toHaveClass("mx-auto");
  });
});
