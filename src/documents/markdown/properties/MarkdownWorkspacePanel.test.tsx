// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import * as markdownAnalysis from "../analysis/analyzeMarkdown";
import { MarkdownWorkspacePanel } from "./MarkdownWorkspacePanel";

describe("MarkdownWorkspacePanel", () => {
  it("uses a docked toolbar with a closed-by-default inspector", () => {
    const analyze = vi.spyOn(markdownAnalysis, "analyzeMarkdown");
    const core = MarkdownDocumentCore.create({
      documentId: "workspace",
      initialLogicalSource: "---\ntitle: Test\n---\n\n# One\n\n###### Six\n",
    });
    const jump = vi.fn();
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={jump}
        getInsertAt={() => 0}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    expect(screen.getByRole("toolbar", { name: "Markdown tools" })).toBeInTheDocument();
    expect(screen.getByTestId("markdown-canvas")).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();
    expect(analyze).not.toHaveBeenCalled();

    const toolbar = screen.getByRole("toolbar", { name: "Markdown tools" });
    fireEvent.click(within(toolbar).getByRole("button", { name: "Issues" }));
    expect(analyze).toHaveBeenCalled();
    fireEvent.click(within(toolbar).getByRole("button", { name: "Outline" }));
    expect(screen.getByRole("complementary", { name: "Markdown inspector" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "H1 One" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "H6 Six" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "H1 One" }));
    expect(jump).toHaveBeenCalledTimes(1);

    fireEvent.click(within(toolbar).getByRole("button", { name: "Properties" }));
    expect(screen.getByLabelText("title")).toHaveValue("Test");

    fireEvent.click(within(toolbar).getByRole("button", { name: "Insert" }));
    expect(screen.getAllByRole("group")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "Close Markdown inspector" }));
    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();
  });
});
