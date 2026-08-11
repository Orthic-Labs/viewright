// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentRouterTable } from "./DocumentRouterTable";

const mounts = new Map<string, number>();

vi.mock("../documents/DocumentRouter", () => ({
  DocumentRouter: ({ doc }: { doc: { path: string } }) => {
    useEffect(() => {
      mounts.set(doc.path, (mounts.get(doc.path) ?? 0) + 1);
    }, [doc.path]);
    return <iframe data-testid={doc.path} title={doc.path} />;
  },
}));

const docs = [
  { path: "/one.md", content: "one", format: "md", displayName: "one.md" },
  { path: "/two.md", content: "two", format: "md", displayName: "two.md" },
  { path: "/three.md", content: "three", format: "md", displayName: "three.md" },
] as const;

function props(activePath: string, format: "md" | "html" = "md") {
  const mountedDocs = docs.map((doc) => ({ ...doc, format }));
  return {
    mountedDocs,
    activePath,
    renderedPaths: new Set(mountedDocs.map((doc) => doc.path)),
    views: {}, contentScrollRef: { current: null }, onContentScroll: vi.fn(), onDocumentWheel: vi.fn(),
    subscribeEdits: vi.fn(() => () => {}), getEditSnapshot: vi.fn(), onTxtChange: vi.fn(), onSave: vi.fn(),
    onDocxSaveAs: vi.fn(), onDocxSave: vi.fn(), onDocxChange: vi.fn(), docxSaver: { current: null }, imageSaver: { current: null },
    docxSaversRef: { current: new Map() }, imageSaversRef: { current: new Map() }, setDocxMenu: vi.fn(), setPdfPrint: vi.fn(),
    setMarkdownExport: vi.fn(), onImageChange: vi.fn(), openImageSibling: vi.fn(), registerSearchProviderFor: vi.fn(() => vi.fn()),
    onPdfViewState: vi.fn(), findBarEl: null, onChangeView: vi.fn(), openFind: vi.fn(), onOpenPath: vi.fn(), trackMdxGrant: vi.fn(), htmlPropsFor: vi.fn(),
  };
}

describe("DocumentRouterTable", () => {
  afterEach(cleanup);

  it("prewarms inactive Markdown panes one at a time after active paint", async () => {
    const cold = props("/one.md");
    cold.renderedPaths = new Set(["/one.md"]);
    render(<DocumentRouterTable {...(cold as never)} />);
    expect(document.querySelector('[data-testid="/two.md"]')).toBeNull();
    await vi.waitFor(() => expect(document.querySelector('[data-testid="/two.md"]')).not.toBeNull());
    await vi.waitFor(() => expect(document.querySelector('[data-testid="/three.md"]')).not.toBeNull());
  });

  it("keeps every rendered Markdown pane paint-warm without remounting", () => {
    mounts.clear();
    const { container, rerender } = render(<DocumentRouterTable {...(props("/one.md") as never)} />);
    const [one, two, three] = [...container.querySelectorAll(".absolute")];
    expect(one).toHaveAttribute("data-vr-pane-state", "active");
    expect(one).not.toHaveAttribute("aria-hidden");
    expect(one).not.toHaveAttribute("inert");
    expect(one).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "1", willChange: "opacity", zIndex: "1" });
    expect(two).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "0", pointerEvents: "none", zIndex: "0" });
    expect(three).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "0", pointerEvents: "none", zIndex: "0" });
    rerender(<DocumentRouterTable {...(props("/two.md") as never)} />);
    expect(mounts).toEqual(new Map([["/one.md", 1], ["/two.md", 1], ["/three.md", 1]]));
    expect(one).toHaveAttribute("data-vr-pane-state", "warm");
    expect(one).toHaveAttribute("aria-hidden", "true");
    expect(one).toHaveAttribute("inert");
    expect(one).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "0", willChange: "opacity", pointerEvents: "none", zIndex: "0" });
    expect(two).toHaveAttribute("data-vr-pane-state", "active");
    expect(two).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "1", zIndex: "1" });
    expect(three).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "0", pointerEvents: "none", zIndex: "0" });
    expect(three).toHaveAttribute("data-vr-pane-state", "warm");
    rerender(<DocumentRouterTable {...(props("/three.md") as never)} />);
    rerender(<DocumentRouterTable {...(props("/one.md") as never)} />);
    expect(mounts).toEqual(new Map([["/one.md", 1], ["/two.md", 1], ["/three.md", 1]]));
    expect(three).toHaveStyle({ contentVisibility: "visible", visibility: "visible" });
  });

  it("keeps every rendered HTML pane paint-warm without remounting", () => {
    mounts.clear();
    const { container, rerender } = render(<DocumentRouterTable {...(props("/one.md", "html") as never)} />);
    rerender(<DocumentRouterTable {...(props("/two.md", "html") as never)} />);
    rerender(<DocumentRouterTable {...(props("/three.md", "html") as never)} />);
    rerender(<DocumentRouterTable {...(props("/one.md", "html") as never)} />);
    expect(mounts).toEqual(new Map([["/one.md", 1], ["/two.md", 1], ["/three.md", 1]]));
    const panes = [...container.querySelectorAll(".absolute")];
    expect(panes[1]).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "0" });
    expect(panes[2]).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "0" });
  });

  it("hides inactive panes during resize, then restores rendered Markdown panes", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<DocumentRouterTable {...(props("/one.md") as never)} />);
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
    expect(three).toHaveStyle({ contentVisibility: "visible", visibility: "visible", opacity: "0" });
    vi.useRealTimers();
  });
});
