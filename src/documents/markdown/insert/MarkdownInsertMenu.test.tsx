// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownInsertMenu } from "./MarkdownInsertMenu";

afterEach(() => cleanup());

describe("MarkdownInsertMenu", () => {
  it("renders a button per template", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "",
    });
    const { container } = render(<MarkdownInsertMenu core={core} insertAt={0} />);
    const buttons = container.querySelectorAll('[data-testid^="md-insert-"]');
    expect(buttons.length).toBeGreaterThan(0);
  });

  it("inserts the snippet when a template is clicked", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "",
    });
    let caret = -1;
    let closed = false;
    const { getByTestId } = render(
      <MarkdownInsertMenu
        core={core}
        insertAt={0}
        onAfterInsert={(c) => (caret = c)}
        onClose={() => (closed = true)}
      />,
    );
    fireEvent.click(getByTestId("md-insert-table"));
    expect(core.snapshot().logicalSource).toContain("Column A");
    expect(caret).toBeGreaterThan(0);
    expect(closed).toBe(true);
  });

  it("offers an image template with editable alt text", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "",
    });
    let caret = -1;
    const { getByTestId } = render(
      <MarkdownInsertMenu core={core} insertAt={0} onAfterInsert={(next) => (caret = next)} />,
    );

    fireEvent.click(getByTestId("md-insert-image"));

    expect(core.snapshot().logicalSource).toBe("![alt text](image-path-or-url)");
    expect(caret).toBe(2);
  });
});
