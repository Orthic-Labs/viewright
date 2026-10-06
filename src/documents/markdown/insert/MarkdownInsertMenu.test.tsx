// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownInsertMenu } from "./MarkdownInsertMenu";

afterEach(() => cleanup());

describe("MarkdownInsertMenu", () => {
  it("opens an accessible picker, then inserts the fallback snippet in source-only hosts", () => {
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
    expect(getByTestId("md-table-picker")).toBeInTheDocument();
    expect(getByTestId("md-table-cell-2-2")).toHaveAttribute("aria-label", "2 rows by 2 columns");
    fireEvent.click(getByTestId("md-table-cell-3-2"));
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
