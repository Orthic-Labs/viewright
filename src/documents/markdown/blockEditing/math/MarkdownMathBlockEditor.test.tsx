// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownMathBlockEditor } from "./MarkdownMathBlockEditor";

afterEach(() => cleanup());

const SOURCE = "$x + y$";

describe("MarkdownMathBlockEditor", () => {
  it("renders the math editor", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(
      <MarkdownMathBlockEditor core={core} range={{ from: 0, to: SOURCE.length }} />,
    );
    expect(container.querySelector('[data-testid="markdown-math-editor"]')).toBeTruthy();
  });

  it("updates the math value", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(
      <MarkdownMathBlockEditor core={core} range={{ from: 0, to: SOURCE.length }} />,
    );
    const value = container.querySelector('[data-testid="md-math-value"]') as HTMLTextAreaElement;
    fireEvent.change(value, { target: { value: "x^2" } });
    expect(core.snapshot().logicalSource).toContain("$x^2$");
  });

  it("returns an error for invalid math", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "hello",
    });
    const { container } = render(
      <MarkdownMathBlockEditor core={core} range={{ from: 0, to: 5 }} />,
    );
    expect(container.querySelector('[data-testid="markdown-math-editor-invalid"]')).toBeTruthy();
  });
});
