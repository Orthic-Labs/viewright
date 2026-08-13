// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockDraftProvider } from "../../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../../app/blockDrafts";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownRawBlockEditor } from "./MarkdownRawBlockEditor";

afterEach(cleanup);

function setup() {
  const source = '<aside data-kind="note">Original</aside>';
  const core = MarkdownDocumentCore.create({ documentId: "raw.md", initialLogicalSource: source });
  const apply = vi.spyOn(core, "applyCommand");
  render(
    <BlockDraftProvider registry={createBlockDraftRegistry()}>
      <MarkdownRawBlockEditor core={core} range={{ from: 0, to: source.length }} />
    </BlockDraftProvider>,
  );
  return { core, apply, source };
}

describe("MarkdownRawBlockEditor", () => {
  it("keeps typing local & Cancel byte-identical", () => {
    const { core, apply, source } = setup();
    fireEvent.change(screen.getByRole("textbox", { name: "Protected Markdown source" }), {
      target: { value: "<aside>Changed</aside>" },
    });
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(core.snapshot().logicalSource).toBe(source);
    expect(apply).not.toHaveBeenCalled();
  });

  it("commits exactly once on Done", async () => {
    const { core, apply } = setup();
    fireEvent.change(screen.getByRole("textbox", { name: "Protected Markdown source" }), {
      target: { value: "<aside>Changed</aside>" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
    expect(core.snapshot().logicalSource).toBe("<aside>Changed</aside>");
  });
});
