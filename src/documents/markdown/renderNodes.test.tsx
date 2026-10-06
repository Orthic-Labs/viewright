// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseToTree } from "./parseMarkdown";
import { MarkdownLinkContext, renderNodes } from "./renderNodes";
import { grantRelativeFile, openExternal, readRelativeAsset } from "../../state/tauriBridge";

vi.mock("../../state/tauriBridge", () => ({
  grantRelativeFile: vi.fn(),
  openExternal: vi.fn(),
  readRelativeAsset: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
});

function renderMarkdown(
  source: string,
  linkContext?: { documentPath?: string; onOpenPath?: (path: string) => void },
) {
  const tree = parseToTree(source);
  render(
    <MarkdownLinkContext.Provider value={linkContext ?? null}>
      {renderNodes(tree.children)}
    </MarkdownLinkContext.Provider>,
  );
}

describe("renderNodes", () => {
  it("sizes headings relative to the reading font so preview zoom scales them", () => {
    renderMarkdown("# Title\n\nBody");
    // jsdom 30 resolves relative units in getComputedStyle to px; inspect inline
    // declaration so this remains a unit-preserving contract.
    expect(screen.getByRole("heading", { level: 1, name: /title/i }).style.fontSize).toBe("1.5em");
  });

  it("inlines relative markdown images through the broker", async () => {
    vi.mocked(readRelativeAsset).mockResolvedValue({
      mime: "image/svg+xml",
      base64: "PHN2Zy8+",
    });

    renderMarkdown("![diagram](./image.svg)", { documentPath: "D:/notes/current.md" });

    await waitFor(() =>
      expect(readRelativeAsset).toHaveBeenCalledWith("D:/notes/current.md", "./image.svg"),
    );
    expect(screen.getByAltText("diagram")).toHaveAttribute(
      "src",
      "data:image/svg+xml;base64,PHN2Zy8+",
    );
  });

  it("resolves relative markdown links through the broker before opening a tab", async () => {
    vi.mocked(grantRelativeFile).mockResolvedValue("D:/notes/next.md");
    const onOpenPath = vi.fn();

    renderMarkdown("[next](./next.md)", { documentPath: "D:/notes/current.md", onOpenPath });
    fireEvent.click(screen.getByRole("link", { name: "next" }), { ctrlKey: true });

    await waitFor(() =>
      expect(grantRelativeFile).toHaveBeenCalledWith("D:/notes/current.md", "./next.md"),
    );
    expect(onOpenPath).toHaveBeenCalledWith("D:/notes/next.md");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("opens followed web links as ViewRight web tabs", async () => {
    renderMarkdown("[docs](https://example.com/docs)");
    const opened: string[] = [];
    const on = (e: Event) => opened.push((e as CustomEvent<string>).detail);
    window.addEventListener("viewright:open-url-tab", on);

    fireEvent.click(screen.getByRole("link", { name: "docs" }), { ctrlKey: true });

    window.removeEventListener("viewright:open-url-tab", on);
    expect(opened).toEqual(["https://example.com/docs"]);
    expect(openExternal).not.toHaveBeenCalled();
  });
});
