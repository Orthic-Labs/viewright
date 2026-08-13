// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentRouterTable } from "./DocumentRouterTable";
import { liveDocumentPaths, tabMountCounters } from "./tabMountPolicy";
import { percentile } from "../documents/markdown/performance/markdownPerformanceProbe";

const mounts = new Map<string, number>();
const unmounts = new Map<string, number>();

vi.mock("../documents/DocumentRouter", () => ({
  DocumentRouter: ({ doc, view }: { doc: { path: string }; view: string }) => {
    useEffect(() => {
      mounts.set(doc.path, (mounts.get(doc.path) ?? 0) + 1);
      return () => unmounts.set(doc.path, (unmounts.get(doc.path) ?? 0) + 1);
    }, [doc.path]);
    return <iframe data-testid={doc.path} data-view={view} title={doc.path} />;
  },
}));

const docs = [
  { path: "/one.md", content: "one", format: "md", displayName: "one.md" },
  { path: "/two.md", content: "two", format: "md", displayName: "two.md" },
  { path: "/three.md", content: "three", format: "md", displayName: "three.md" },
] as const;

function heapUsageBytes(): number | null {
  const browserHeap = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory
    ?.usedJSHeapSize;
  if (typeof browserHeap === "number") return browserHeap;
  return typeof process === "undefined" ? null : process.memoryUsage().heapUsed;
}

function props(
  activePath: string,
  format: "md" | "html" = "md",
  livePaths = new Set(docs.map((doc) => doc.path)),
  mountedDocs = docs.map((doc) => ({ ...doc, format })),
  views = {},
) {
  return {
    mountedDocs,
    activePath,
    livePaths,
    renderedPaths: new Set(mountedDocs.map((doc) => doc.path)),
    views,
    contentScrollRef: { current: null },
    onContentScroll: vi.fn(),
    onDocumentWheel: vi.fn(),
    subscribeEdits: vi.fn(() => () => {}),
    getEditSnapshot: vi.fn(),
    onTxtChange: vi.fn(),
    onSave: vi.fn(),
    onDocxSaveAs: vi.fn(),
    onDocxSave: vi.fn(),
    onDocxChange: vi.fn(),
    docxSaver: { current: null },
    imageSaver: { current: null },
    docxSaversRef: { current: new Map() },
    imageSaversRef: { current: new Map() },
    setDocxMenu: vi.fn(),
    setPdfPrint: vi.fn(),
    setMarkdownExport: vi.fn(),
    onImageChange: vi.fn(),
    openImageSibling: vi.fn(),
    registerSearchProviderFor: vi.fn(() => vi.fn()),
    onPdfViewState: vi.fn(),
    findBarEl: null,
    onChangeView: vi.fn(),
    openFind: vi.fn(),
    onOpenPath: vi.fn(),
    trackMdxGrant: vi.fn(),
    htmlPropsFor: vi.fn(),
  };
}

describe("DocumentRouterTable", () => {
  afterEach(cleanup);

  it("keeps only the previous Markdown pane paint-warm without remounting", () => {
    mounts.clear();
    const { container, rerender } = render(
      <DocumentRouterTable {...(props("/one.md") as never)} />,
    );
    const [one, two, three] = [...container.querySelectorAll(".absolute")];
    expect(one).toHaveAttribute("data-vr-pane-state", "active");
    expect(one).not.toHaveAttribute("aria-hidden");
    expect(one).not.toHaveAttribute("inert");
    expect(one).toHaveStyle({
      contentVisibility: "visible",
      visibility: "visible",
      opacity: "1",
      willChange: "opacity",
      zIndex: "1",
    });
    expect(two).toHaveStyle({
      contentVisibility: "hidden",
      visibility: "hidden",
      pointerEvents: "none",
      zIndex: "0",
    });
    expect(three).toHaveStyle({
      contentVisibility: "hidden",
      visibility: "hidden",
      pointerEvents: "none",
      zIndex: "0",
    });
    rerender(<DocumentRouterTable {...(props("/two.md") as never)} />);
    expect(mounts).toEqual(
      new Map([
        ["/one.md", 1],
        ["/two.md", 1],
        ["/three.md", 1],
      ]),
    );
    expect(one).toHaveAttribute("data-vr-pane-state", "warm");
    expect(one).toHaveAttribute("aria-hidden", "true");
    expect(one).toHaveAttribute("inert");
    expect(one).toHaveStyle({
      contentVisibility: "visible",
      visibility: "visible",
      opacity: "0",
      willChange: "opacity",
      pointerEvents: "none",
      zIndex: "0",
    });
    expect(two).toHaveAttribute("data-vr-pane-state", "active");
    expect(two).toHaveStyle({
      contentVisibility: "visible",
      visibility: "visible",
      opacity: "1",
      zIndex: "1",
    });
    expect(three).toHaveStyle({
      contentVisibility: "hidden",
      visibility: "hidden",
      pointerEvents: "none",
      zIndex: "0",
    });
    expect(three).toHaveAttribute("data-vr-pane-state", "cold");
    rerender(<DocumentRouterTable {...(props("/three.md") as never)} />);
    rerender(<DocumentRouterTable {...(props("/one.md") as never)} />);
    expect(mounts).toEqual(
      new Map([
        ["/one.md", 1],
        ["/two.md", 1],
        ["/three.md", 1],
      ]),
    );
    expect(three).toHaveStyle({ contentVisibility: "visible", visibility: "visible" });
  });

  it("keeps only the previous HTML pane paint-warm without remounting", () => {
    mounts.clear();
    const { container, rerender } = render(
      <DocumentRouterTable {...(props("/one.md", "html") as never)} />,
    );
    rerender(<DocumentRouterTable {...(props("/two.md", "html") as never)} />);
    rerender(<DocumentRouterTable {...(props("/three.md", "html") as never)} />);
    rerender(<DocumentRouterTable {...(props("/one.md", "html") as never)} />);
    expect(mounts).toEqual(
      new Map([
        ["/one.md", 1],
        ["/two.md", 1],
        ["/three.md", 1],
      ]),
    );
    const panes = [...container.querySelectorAll(".absolute")];
    expect(panes[1]).toHaveStyle({ contentVisibility: "hidden", visibility: "hidden" });
    expect(panes[2]).toHaveStyle({
      contentVisibility: "visible",
      visibility: "visible",
      opacity: "0",
    });
  });

  it("hides inactive panes during resize, then restores only the previous pane", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(
      <DocumentRouterTable {...(props("/one.md") as never)} />,
    );
    rerender(<DocumentRouterTable {...(props("/two.md") as never)} />);
    const [one, , three] = [...container.querySelectorAll(".absolute")];
    act(() => window.dispatchEvent(new Event("resize")));
    expect(one).toHaveStyle({ contentVisibility: "hidden" });
    expect(three).toHaveStyle({ contentVisibility: "hidden" });
    expect(one).toHaveAttribute("inert");
    expect(three).toHaveAttribute("inert");
    act(() => vi.advanceTimersByTime(120));
    expect(one).toHaveStyle({ contentVisibility: "hidden" });
    act(() => vi.advanceTimersByTime(16));
    expect(one).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "0" });
    expect(three).toHaveStyle({ contentVisibility: "hidden", visibility: "hidden" });
    vi.useRealTimers();
  });

  it("plateaus 50 mixed-tab routers at active plus MRU, then remounts evicted shells", () => {
    mounts.clear();
    unmounts.clear();
    const stressDocs = Array.from({ length: 50 }, (_, index) => ({
      path: `/stress-${index}.md`,
      content: String(index),
      format: (index % 2 === 0 ? "md" : "html") as "md" | "html",
      displayName: `stress-${index}.${index % 2 === 0 ? "md" : "html"}`,
    }));
    let previous: string | null = null;
    let active = stressDocs[0].path;
    const heapBefore = heapUsageBytes();
    const switchLatencyMs: number[] = [];
    let peakLiveRouters = 0;
    const { container, rerender } = render(
      <DocumentRouterTable
        {...(props(stressDocs[0].path, "md", new Set([stressDocs[0].path]), stressDocs) as never)}
      />,
    );
    for (const doc of [...stressDocs.slice(1), stressDocs[0]]) {
      previous = active;
      active = doc.path;
      const livePaths = liveDocumentPaths({
        activePath: active,
        previousActivePath: previous,
        protectedPaths: new Set(),
      });
      const switchStart = performance.now();
      rerender(<DocumentRouterTable {...(props(active, "md", livePaths, stressDocs) as never)} />);
      switchLatencyMs.push(performance.now() - switchStart);
      const counters = tabMountCounters(
        stressDocs.map((entry) => entry.path),
        livePaths,
        new Set(),
      );
      peakLiveRouters = Math.max(peakLiveRouters, counters.liveCount);
      expect(counters.liveCount).toBeLessThanOrEqual(counters.ordinaryLiveLimit);
      expect(counters.shellCount + counters.liveCount).toBe(stressDocs.length);
      expect(container.querySelectorAll("iframe")).toHaveLength(counters.liveCount);
    }
    expect(unmounts.get(stressDocs[0].path)).toBe(1);
    expect(peakLiveRouters).toBe(2);
    rerender(
      <DocumentRouterTable
        {...(props(active, "md", new Set([active, previous!]), stressDocs, {
          [stressDocs[0].path]: "source",
        }) as never)}
      />,
    );
    expect(mounts.get(stressDocs[0].path)).toBe(2);
    expect(container.querySelector(`[data-testid="${stressDocs[0].path}"]`)).toHaveAttribute(
      "data-view",
      "source",
    );
    const heapAfter = heapUsageBytes();
    process.stdout.write(
      `${JSON.stringify({
        event: "tab-mount-stress",
        switchLatencyMs: {
          p50: percentile(switchLatencyMs, 0.5),
          p95: percentile(switchLatencyMs, 0.95),
          max: Math.max(...switchLatencyMs),
        },
        heapDeltaBytes: heapBefore === null || heapAfter === null ? null : heapAfter - heapBefore,
        liveResourcePlateau: peakLiveRouters,
        remounts: mounts.get(stressDocs[0].path),
      })}\n`,
    );
  });

  it("commits a cold tab shell before deferred reconciliation mounts its router", () => {
    mounts.clear();
    const coldLive = new Set(["/one.md", "/two.md"]);
    const { container, rerender } = render(
      <DocumentRouterTable {...(props("/two.md", "md", coldLive) as never)} />,
    );
    rerender(<DocumentRouterTable {...(props("/three.md", "md", coldLive) as never)} />);
    const panes = [...container.querySelectorAll(".absolute")];
    expect(panes[2]).toHaveAttribute("data-vr-router-state", "shell");
    expect(container.querySelector('[data-testid="/three.md"]')).toBeNull();
    expect(container.querySelector('[data-testid="/two.md"]')).not.toBeNull();

    rerender(
      <DocumentRouterTable
        {...(props("/three.md", "md", new Set(["/two.md", "/three.md"])) as never)}
      />,
    );
    expect(panes[2]).toHaveAttribute("data-vr-router-state", "live");
    expect(container.querySelector('[data-testid="/three.md"]')).not.toBeNull();
  });

  it("retains protected paths beyond ordinary active plus MRU limit", () => {
    const protectedPaths = new Set(["/one.md", "/three.md"]);
    const live = liveDocumentPaths({
      activePath: "/two.md",
      previousActivePath: "/one.md",
      protectedPaths,
    });
    expect(live).toEqual(new Set(["/one.md", "/two.md", "/three.md"]));
    expect(
      tabMountCounters(
        docs.map((doc) => doc.path),
        live,
        protectedPaths,
      ),
    ).toMatchObject({
      liveCount: 3,
      protectedLiveCount: 2,
      ordinaryLiveLimit: 2,
    });
  });
});
