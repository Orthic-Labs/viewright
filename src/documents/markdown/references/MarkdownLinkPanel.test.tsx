// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownLinkPanel } from "./MarkdownLinkPanel";

describe("MarkdownLinkPanel", () => {
  it("indexes only after an explicit click & inserts through the core", async () => {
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
    fireEvent.click(screen.getByRole("button", { name: "Choose from folder" }));
    fireEvent.click(await screen.findByRole("button", { name: "Chapter" }));
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("[Chapter](chapter.md)"));
  });
});
