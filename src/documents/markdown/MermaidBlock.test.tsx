// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import mermaid from "mermaid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MermaidBlock } from "./MermaidBlock";
import {
  getMarkdownResourceCounters,
  resetMarkdownResourceLifecycleForTests,
} from "./markdownResourceLifecycle";
import {
  publishMarkdownDocumentActivity,
  resetMarkdownDocumentActivityForTests,
} from "./markdownDocumentActivity";

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(async () => ({ svg: '<svg viewBox="0 0 100 40"><text>ok</text></svg>' })),
  },
}));

describe("MermaidBlock", () => {
  let originalGetBBox: typeof SVGElement.prototype.getBBox | undefined;

  beforeEach(() => {
    resetMarkdownResourceLifecycleForTests();
    resetMarkdownDocumentActivityForTests();
    vi.mocked(mermaid.initialize).mockClear();
    vi.mocked(mermaid.render).mockClear();
    vi.mocked(mermaid.render).mockResolvedValue({
      svg: '<svg viewBox="0 0 100 40"><text>ok</text></svg>',
    });
    originalGetBBox = SVGElement.prototype.getBBox;
  });

  afterEach(() => {
    cleanup();
    if (originalGetBBox) {
      SVGElement.prototype.getBBox = originalGetBBox;
    } else {
      delete (SVGElement.prototype as Partial<typeof SVGElement.prototype>).getBBox;
    }
    vi.mocked(mermaid.render).mockResolvedValue({
      svg: '<svg viewBox="0 0 100 40"><text>ok</text></svg>',
    });
  });

  it("keeps Mermaid labels in strict SVG mode with enough flowchart padding for multiline labels", async () => {
    render(
      <MermaidBlock code={'flowchart LR\n  A["0.00-2.88<br/>target callout"] --> B["CTA"]'} />,
    );

    await waitFor(() => expect(mermaid.render).toHaveBeenCalled());
    expect(screen.getByText("ok")).toBeInTheDocument();
    expect(mermaid.initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        htmlLabels: false,
        securityLevel: "strict",
        flowchart: expect.objectContaining({ htmlLabels: false, padding: 18, useMaxWidth: false }),
      }),
    );
  });

  it("releases Mermaid & theme-observer resources when a cold tab unmounts", async () => {
    let resolveRender: (value: { svg: string }) => void = () => {};
    vi.mocked(mermaid.render).mockImplementationOnce(
      () =>
        new Promise<{ svg: string }>((resolve) => {
          resolveRender = resolve;
        }),
    );
    const mounted = render(<MermaidBlock code="flowchart TD\nA --> B" />);
    await waitFor(() => expect(mermaid.render).toHaveBeenCalled());
    expect(getMarkdownResourceCounters()).toMatchObject({
      mountedMermaid: 1,
      activeObservers: 1,
    });
    mounted.unmount();
    expect(getMarkdownResourceCounters()).toMatchObject({
      mountedMermaid: 0,
      activeObservers: 0,
      cancelledWork: 1,
    });
    resolveRender({ svg: '<svg viewBox="0 0 100 40"><text>late</text></svg>' });
  });

  it("cancels a pending render when its warm tab becomes inactive & restarts on activation", async () => {
    let resolveFirst: (value: { svg: string }) => void = () => {};
    vi.mocked(mermaid.render).mockImplementationOnce(
      () =>
        new Promise<{ svg: string }>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    publishMarkdownDocumentActivity("/notes/warm.md", true);
    render(<MermaidBlock code="flowchart TD\nA --> B" documentPath="/notes/warm.md" />);
    await waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(1));
    publishMarkdownDocumentActivity("/notes/warm.md", false);
    await waitFor(() => expect(getMarkdownResourceCounters().cancelledWork).toBe(1));
    resolveFirst({ svg: '<svg viewBox="0 0 100 40"><text>stale</text></svg>' });
    publishMarkdownDocumentActivity("/notes/warm.md", true);
    await waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(2));
  });

  it("keeps wide diagrams at natural measured size inside the scrollable wrapper", async () => {
    vi.mocked(mermaid.render).mockResolvedValue({
      svg: '<svg viewBox="0 0 100 40" width="100%" style="max-width: 100px;"><g><text>wide</text></g></svg>',
    });
    SVGElement.prototype.getBBox = vi.fn(
      () => ({ x: -5, y: -4, width: 220, height: 80 }) as DOMRect,
    );

    const { container } = render(
      <MermaidBlock code={'flowchart LR\n  A["wide"] --> B["diagram"]'} />,
    );

    const svg = await waitFor(() => {
      const node = container.querySelector("svg");
      expect(node).toBeInTheDocument();
      expect(node).toHaveAttribute("width", "256");
      return node as SVGSVGElement;
    });

    expect(svg).toHaveAttribute("height", "116");
    expect(svg).toHaveAttribute("viewBox", "-23 -22 256 116");
    expect(svg).toHaveAttribute("data-vr-mermaid-layout", "measured");
    expect(svg.style.maxWidth).toBe("none");
    expect(svg.style.overflow).toBe("visible");
  });

  it("falls back to the sanitized viewBox when browser layout cannot measure the SVG", async () => {
    vi.mocked(mermaid.render).mockResolvedValue({
      svg: '<svg viewBox="0 0 640 220" width="100%" style="max-width: 640px;"><g><text>fallback</text></g></svg>',
    });
    SVGElement.prototype.getBBox = vi.fn(() => {
      throw new Error("not laid out");
    });

    const { container } = render(
      <MermaidBlock code={'flowchart LR\n  A["wide"] --> B["diagram"]'} />,
    );

    const svg = await waitFor(() => {
      const node = container.querySelector("svg");
      expect(node).toBeInTheDocument();
      expect(node).toHaveAttribute("data-vr-mermaid-layout", "fallback");
      return node as SVGSVGElement;
    });

    expect(svg).toHaveAttribute("width", "640");
    expect(svg).toHaveAttribute("height", "220");
    expect(svg.style.maxWidth).toBe("none");
    expect(svg.style.overflow).toBe("visible");
  });

  it("leaves sanitized SVG dimensions intact when fallback bounds are malformed", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(mermaid.render).mockResolvedValue({
      svg: '<svg viewBox="0 0 -1 999999999" width="100%" style="max-width: 999999999px;"><g><text>bad</text></g></svg>',
    });
    SVGElement.prototype.getBBox = vi.fn(() => {
      throw new Error("not laid out");
    });

    const { container } = render(
      <MermaidBlock code={'flowchart LR\n  A["wide"] --> B["diagram"]'} />,
    );

    const svg = await waitFor(() => {
      const node = container.querySelector("svg");
      expect(node).toBeInTheDocument();
      expect(node).toHaveAttribute("data-vr-mermaid-layout", "unmeasured");
      return node as SVGSVGElement;
    });

    expect(svg).toHaveAttribute("width", "100%");
    expect(svg.style.maxWidth).toBe("none");
    expect(warnSpy).toHaveBeenCalledOnce();
    warnSpy.mockRestore();
  });

  it("re-renders with the active ViewRight theme tokens when the theme changes", async () => {
    vi.mocked(mermaid.initialize).mockClear();
    vi.mocked(mermaid.render).mockClear();
    const root = document.documentElement;
    root.setAttribute("data-theme", "light");
    root.style.setProperty("--reader-surface", "#f7f3ec");
    root.style.setProperty("--panel", "#fffdf8");
    root.style.setProperty("--paper", "#211c18");
    root.style.setProperty("--line", "#e2dad1");
    root.style.setProperty("--copper", "#0c6aa5");

    render(<MermaidBlock code={'flowchart LR\n  A["theme"] --> B["aware"]'} />);
    await waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(1));
    expect(mermaid.initialize).toHaveBeenLastCalledWith(
      expect.objectContaining({
        theme: "base",
        darkMode: false,
        themeVariables: expect.objectContaining({
          background: "#f7f3ec",
          primaryColor: "#fffdf8",
          primaryTextColor: "#211c18",
          primaryBorderColor: "#e2dad1",
          lineColor: "#0c6aa5",
        }),
      }),
    );

    root.setAttribute("data-theme", "dark");
    root.style.setProperty("--reader-surface", "#10131a");
    root.style.setProperty("--panel", "#1a1f2b");
    root.style.setProperty("--paper", "#f4f0e8");
    root.style.setProperty("--line", "#3c4658");
    root.style.setProperty("--copper", "#3fa3de");

    await waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(2));
    expect(mermaid.initialize).toHaveBeenLastCalledWith(
      expect.objectContaining({
        darkMode: true,
        themeVariables: expect.objectContaining({
          background: "#10131a",
          primaryColor: "#1a1f2b",
          primaryTextColor: "#f4f0e8",
          primaryBorderColor: "#3c4658",
          lineColor: "#3fa3de",
        }),
      }),
    );
  });
});
