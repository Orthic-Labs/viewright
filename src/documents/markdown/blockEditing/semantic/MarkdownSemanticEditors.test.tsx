// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { ProtectedBlockHost } from "../ProtectedBlockHost";

afterEach(() => cleanup());

function setupCore(source: string) {
  return MarkdownDocumentCore.create({
    documentId: "semantic-test",
    initialLogicalSource: source,
  });
}

describe("MarkdownSemanticEditors", () => {
  it("renders the FAQ editor and applies edits to the core", () => {
    const core = setupCore("### Q: First?\n\nOne.\n\n### Q: Second?\n\nTwo.\n");
    render(
      <ProtectedBlockHost
        core={core}
        kind="faq"
        range={{ from: 0, to: core.snapshot().logicalSource.length }}
      />,
    );

    const input = screen.getAllByPlaceholderText("Question")[0];
    expect(input).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "Updated first?" } });

    const source = core.snapshot().logicalSource;
    expect(source).toContain("### Q: Updated first?");
    expect(source).toContain("### Q: Second?");
  });

  it("renders the stepper editor and applies edits to the core", () => {
    const core = setupCore("# Setup guide\n\n1. Install dependencies\n2. Run the build\n");
    render(
      <ProtectedBlockHost
        core={core}
        kind="stepper"
        range={{ from: 0, to: core.snapshot().logicalSource.length }}
      />,
    );

    const titleInput = screen.getByPlaceholderText("Title");
    expect(titleInput).toBeInTheDocument();

    fireEvent.change(titleInput, { target: { value: "Deployment guide" } });

    const source = core.snapshot().logicalSource;
    expect(source).toContain("# Deployment guide");
    expect(source).toContain("1. Install dependencies");
  });

  it("renders the comparison editor and applies edits to the core", () => {
    const core = setupCore("# Pros\n- Fast\n- Simple\n\n# Cons\n- Limited\n- Brittle\n");
    render(
      <ProtectedBlockHost
        core={core}
        kind="comparison"
        range={{ from: 0, to: core.snapshot().logicalSource.length }}
      />,
    );

    const inputs = screen.getAllByDisplayValue("Pros");
    expect(inputs.length).toBeGreaterThan(0);

    fireEvent.change(inputs[0], { target: { value: "Advantages" } });

    const source = core.snapshot().logicalSource;
    expect(source).toContain("# Advantages");
    expect(source).toContain("# Cons");
  });

  it("renders the rich-table editor and applies edits to the core", () => {
    const core = setupCore("| Name | Value |\n| --- | --- |\n| A | 1 |\n| B | 2 |\n");
    render(
      <ProtectedBlockHost
        core={core}
        kind="richTable"
        range={{ from: 0, to: core.snapshot().logicalSource.length }}
      />,
    );

    const headerInput = screen.getByDisplayValue("Name");
    expect(headerInput).toBeInTheDocument();

    fireEvent.change(headerInput, { target: { value: "Item" } });

    const source = core.snapshot().logicalSource;
    expect(source).toContain("| Item | Value |");
    expect(source).toContain("| A | 1 |");
  });
});
