// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownIssuesPanel } from "./MarkdownIssuesPanel";

describe("MarkdownIssuesPanel", () => {
  it("returns null when analysis is null", () => {
    const { container } = render(<MarkdownIssuesPanel analysis={null} core={undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows empty state when there are no issues", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "hello",
    });
    const analysis = {
      revision: 0,
      headings: [],
      references: [],
      footnoteReferences: [],
      footnoteDefinitions: [],
      syntaxIssues: [],
    };
    const { getByTestId } = render(<MarkdownIssuesPanel analysis={analysis} core={core} />);
    expect(getByTestId("issues-empty")).toBeTruthy();
  });

  it("applies a command quick-fix through the core", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n",
    });
    const analysis = {
      revision: 0,
      headings: [],
      references: [],
      footnoteReferences: [],
      footnoteDefinitions: [],
      syntaxIssues: [
        {
          id: "x",
          code: "md.heading.skipped-level",
          severity: "info",
          message: "msg",
          range: { from: 0, to: 0 },
          quickFixes: [
            {
              kind: "command",
              title: "Fix",
              label: "Replace",
              origin: "diagnostics-fix",
              edits: [
                {
                  from: 0,
                  to: 0,
                  insert: "## New heading\n",
                  inheritMode: "preserve",
                },
              ],
            },
          ],
        },
      ],
    };
    const { getAllByTestId } = render(<MarkdownIssuesPanel analysis={analysis} core={core} />);
    const before = core.snapshot().logicalSource;
    fireEvent.click(getAllByTestId("quickfix")[0]!);
    const after = core.snapshot().logicalSource;
    expect(after).not.toBe(before);
  });

  it("invokes onJumpToRange when the issue is clicked", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "hi",
    });
    const analysis = {
      revision: 0,
      headings: [],
      references: [],
      footnoteReferences: [],
      footnoteDefinitions: [],
      syntaxIssues: [
        {
          id: "x",
          code: "md.heading.skipped-level",
          severity: "info",
          message: "msg",
          range: { from: 2, to: 4 },
        },
      ],
    };
    let jumped: { from: number; to: number } | null = null;
    const { container } = render(
      <MarkdownIssuesPanel analysis={analysis} core={core} onJumpToRange={(r) => (jumped = r)} />,
    );
    const button = container.querySelector("[data-testid='issue-md.heading.skipped-level'] button");
    expect(button).toBeTruthy();
    fireEvent.click(button!);
    expect(jumped).toEqual({ from: 2, to: 4 });
  });
});
