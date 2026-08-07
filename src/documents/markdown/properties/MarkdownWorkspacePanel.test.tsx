// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownWorkspacePanel } from "./MarkdownWorkspacePanel";

describe("MarkdownWorkspacePanel", () => {
  it("exposes reachable properties, H1-H6 outline, & insertion surfaces", () => {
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
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "outline" }));
    expect(screen.getByRole("button", { name: "H1 One" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "H6 Six" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "H1 One" }));
    expect(jump).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("tab", { name: "properties" }));
    expect(screen.getByLabelText("title")).toHaveValue("Test");

    fireEvent.click(screen.getByRole("tab", { name: "insert" }));
    expect(screen.getByTestId("md-insert-table")).toBeInTheDocument();
  });
});
