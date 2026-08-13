// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownLinkPanel } from "./MarkdownLinkPanel";

afterEach(cleanup);

describe("MarkdownLinkPanel", () => {
  it("opens URL-first controls & indexes local files only after an explicit click", async () => {
    const index = vi.fn(async (_path: string, _recursive: boolean, consent: true) => {
      expect(consent).toBe(true);
      return [
        {
          absolutePath: "/docs/chapter.md",
          relativePath: "chapter.md",
          byteLength: 10,
          title: "Chapter",
        },
      ];
    });
    const core = MarkdownDocumentCore.create({
      documentId: "/docs/readme.md",
      initialLogicalSource: "# Readme\n\n",
    });
    render(
      <MarkdownLinkPanel
        core={core}
        documentPath="/docs/readme.md"
        getInsertAt={() => core.snapshot().logicalSource.length}
        client={{ index }}
      />,
    );
    expect(index).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Choose local file" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Chapter/ }));
    expect(screen.getByRole("textbox", { name: "Address" })).toHaveValue("chapter.md");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(core.snapshot().logicalSource).toContain("[chapter.md](chapter.md)"),
    );
  });

  it("applies a URL to selected text without a document path", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "untitled",
      initialLogicalSource: "Read this",
    });
    render(
      <MarkdownLinkPanel core={core} selection={{ anchor: 0, head: 4 }} getInsertAt={() => 0} />,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Address" }), {
      target: { value: "https://example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(core.snapshot().logicalSource).toBe("[Read](https://example.com) this");
    expect(screen.getByRole("button", { name: "Choose local file" })).toBeDisabled();
  });
});
