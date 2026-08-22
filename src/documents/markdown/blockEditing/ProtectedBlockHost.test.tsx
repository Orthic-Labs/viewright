// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { ProtectedBlockHost } from "./ProtectedBlockHost";

afterEach(() => cleanup());

describe("ProtectedBlockHost", () => {
  it("renders the table editor for kind=table", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "| A | B |\n| --- | --- |\n",
    });
    const { container } = render(
      <ProtectedBlockHost core={core} kind="table" range={{ from: 0, to: 21 }} />,
    );
    expect(container.querySelector('[data-testid="markdown-table-editor"]')).toBeTruthy();
  });

  it("renders the code editor for kind=code-raw-fallback", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "```ts\nx\n```\n",
    });
    const { container } = render(
      <ProtectedBlockHost core={core} kind="code-raw-fallback" range={{ from: 0, to: 12 }} />,
    );
    expect(container.querySelector('[data-testid="markdown-code-editor"]')).toBeTruthy();
  });

  it("renders the math editor for kind=math", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "$$x$$",
    });
    const { container } = render(
      <ProtectedBlockHost core={core} kind="math" range={{ from: 0, to: 5 }} />,
    );
    expect(container.querySelector('[data-testid="markdown-math-editor"]')).toBeTruthy();
  });

  it("returns null for kinds without a shell", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "[^1]: footnote",
    });
    const { container } = render(
      <ProtectedBlockHost core={core} kind="footnote-def" range={{ from: 0, to: 14 }} />,
    );
    expect(container.innerHTML).toBe("");
  });
});
