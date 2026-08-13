// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { ProtectedBlockHost } from "../ProtectedBlockHost";
import { BlockDraftProvider } from "../../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../../app/blockDrafts";

afterEach(() => cleanup());

function setupCore(source: string) {
  return MarkdownDocumentCore.create({
    documentId: "semantic-test",
    initialLogicalSource: source,
  });
}

function renderHost(
  core: MarkdownDocumentCore,
  kind: "faq" | "stepper" | "comparison" | "richTable",
) {
  return render(
    <BlockDraftProvider registry={createBlockDraftRegistry()}>
      <ProtectedBlockHost
        core={core}
        kind={kind}
        range={{ from: 0, to: core.snapshot().logicalSource.length }}
      />
    </BlockDraftProvider>,
  );
}

describe("MarkdownSemanticEditors", () => {
  it("renders the FAQ editor and applies edits to the core", async () => {
    const core = setupCore("### Q: First?\n\nOne.\n\n### Q: Second?\n\nTwo.\n");
    renderHost(core, "faq");

    const input = screen.getAllByPlaceholderText("Question")[0];
    expect(input).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "Updated first?" } });

    expect(core.snapshot().logicalSource).not.toContain("Updated first?");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("### Q: Updated first?"));
    expect(core.snapshot().logicalSource).toContain("### Q: Second?");
  });

  it("renders the stepper editor and applies edits to the core", async () => {
    const core = setupCore("# Setup guide\n\n1. Install dependencies\n2. Run the build\n");
    renderHost(core, "stepper");

    const titleInput = screen.getByPlaceholderText("Title");
    expect(titleInput).toBeInTheDocument();

    fireEvent.change(titleInput, { target: { value: "Deployment guide" } });

    expect(core.snapshot().logicalSource).not.toContain("Deployment guide");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("# Deployment guide"));
    expect(core.snapshot().logicalSource).toContain("1. Install dependencies");
  });

  it("renders the comparison editor and applies edits to the core", async () => {
    const core = setupCore("# Pros\n- Fast\n- Simple\n\n# Cons\n- Limited\n- Brittle\n");
    renderHost(core, "comparison");

    const inputs = screen.getAllByDisplayValue("Pros");
    expect(inputs.length).toBeGreaterThan(0);

    fireEvent.change(inputs[0], { target: { value: "Advantages" } });

    expect(core.snapshot().logicalSource).not.toContain("Advantages");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("# Advantages"));
    expect(core.snapshot().logicalSource).toContain("# Cons");
  });

  it("renders the rich-table editor and applies edits to the core", async () => {
    const core = setupCore("| Name | Value |\n| --- | --- |\n| A | 1 |\n| B | 2 |\n");
    renderHost(core, "richTable");

    const headerInput = screen.getByDisplayValue("Name");
    expect(headerInput).toBeInTheDocument();

    fireEvent.change(headerInput, { target: { value: "Item" } });

    expect(core.snapshot().logicalSource).not.toContain("| Item | Value |");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("| Item | Value |"));
    expect(core.snapshot().logicalSource).toContain("| A | 1 |");
  });
});
