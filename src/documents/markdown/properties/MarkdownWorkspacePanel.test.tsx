// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockDraftProvider } from "../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../app/blockDrafts";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import * as markdownAnalysis from "../analysis/analyzeMarkdown";
import { MarkdownWorkspacePanel } from "./MarkdownWorkspacePanel";

afterEach(() => {
  cleanup();
});

describe("MarkdownWorkspacePanel", () => {
  it("keeps a bounded toolbar in a fixed hero above document scrolling", () => {
    const analyze = vi.spyOn(markdownAnalysis, "analyzeMarkdown");
    const core = MarkdownDocumentCore.create({
      documentId: "workspace",
      initialLogicalSource: "---\ntitle: Test\n---\n\n# One\n\n###### Six\n",
    });
    const jump = vi.fn();
    const scrollContainerRef = createRef<HTMLDivElement>();
    const onScroll = vi.fn();
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={jump}
        getInsertAt={() => 0}
        scrollContainerRef={scrollContainerRef}
        onScroll={onScroll}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    expect(screen.getByRole("toolbar", { name: "Markdown tools" })).toBeInTheDocument();
    expect(screen.getByTestId("markdown-canvas")).toBeInTheDocument();
    expect(screen.getByTestId("markdown-canvas").parentElement).toHaveClass(
      "min-h-0",
      "flex-1",
      "overflow-y-auto",
    );
    expect(scrollContainerRef.current).toBe(screen.getByTestId("markdown-canvas").parentElement);
    fireEvent.scroll(scrollContainerRef.current!);
    expect(onScroll).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();
    expect(analyze).not.toHaveBeenCalled();

    const toolbar = screen.getByRole("toolbar", { name: "Markdown tools" });
    const toolbarShell = toolbar.parentElement!;
    const hero = toolbarShell.parentElement!;
    expect(toolbar).toHaveClass("flex-row", "flex-wrap");
    expect(toolbarShell).toHaveClass("w-fit", "max-w-full", "bg-panel-2");
    expect(toolbarShell).not.toHaveClass("backdrop-blur-sm");
    expect(hero).toHaveAttribute("data-vr-markdown-hero");
    expect(hero).toHaveClass("shrink-0", "bg-ink", "px-8");
    expect(hero).not.toHaveClass("sticky", "top-0");
    expect(hero).not.toHaveClass("h-0");
    fireEvent.click(within(toolbar).getByRole("button", { name: "Issues" }));
    expect(analyze).toHaveBeenCalled();
    fireEvent.click(within(toolbar).getByRole("button", { name: "Outline" }));
    expect(screen.getByRole("complementary", { name: "Markdown inspector" })).toHaveClass(
      "right-3",
      "top-16",
    );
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

  it("closes the open panel on Escape and restores focus to its trigger button", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "workspace-escape",
      initialLogicalSource: "# One\n",
    });
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 0}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    const toolbar = screen.getByRole("toolbar", { name: "Markdown tools" });
    const outlineButton = within(toolbar).getByRole("button", { name: "Outline" });
    fireEvent.click(outlineButton);
    expect(screen.getByRole("complementary", { name: "Markdown inspector" })).toBeInTheDocument();

    const escapeEvent = fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();
    expect(escapeEvent).toBe(false); // preventDefault() was called
    expect(outlineButton).toHaveFocus();
  });

  it("does not intercept Escape when no panel is open", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "workspace-escape-noop",
      initialLogicalSource: "# One\n",
    });
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 0}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();

    const escapeEvent = fireEvent.keyDown(document, { key: "Escape" });
    expect(escapeEvent).toBe(true); // not preventDefault()'d — free to reach other handlers
  });

  it("opens link inspector from closed toolbar with Ctrl+K", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "workspace-link-shortcut",
      initialLogicalSource: "Selected text",
    });
    const captureSelection = vi.fn();
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 0}
        captureSelection={captureSelection}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(screen.getByRole("dialog", { name: "Add link" })).toBeInTheDocument();
    expect(captureSelection).toHaveBeenCalledTimes(1);
  });

  // VR toolbar-convergence: the formatting controls now render through the shared
  // toolbarPrimitives TBtn. These lock the three behaviours the migration must not change.
  const renderPanel = (props: Record<string, unknown> = {}) => {
    const core = MarkdownDocumentCore.create({
      documentId: `workspace-toolbar-${Math.random()}`,
      initialLogicalSource: "Hello world\n",
    });
    const utils = render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 0}
        {...props}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );
    return { core, ...utils };
  };

  it("formatting controls do not steal the editor selection on mousedown", () => {
    const captureSelection = vi.fn();
    renderPanel({ captureSelection });

    for (const name of ["Bold (Ctrl+B)", "Italic (Ctrl+I)", "Bullet list", "Fenced code block"]) {
      const btn = screen.getByRole("button", { name });
      // focusSafe() calls preventDefault(), so focus/DOM selection never moves to the
      // button — fireEvent returns false when preventDefault() was called.
      expect(fireEvent.mouseDown(btn), `${name} must preventDefault on mousedown`).toBe(false);
    }
    // Every apply* command captures the ProseMirror selection bookmark before mutating.
    expect(captureSelection).toHaveBeenCalled();
  });

  it("dispatches the same command payloads as before the primitive migration", () => {
    const { core } = renderPanel();

    fireEvent.mouseDown(screen.getByRole("button", { name: "Bullet list" }));
    expect(core.snapshot().logicalSource).toContain("- ");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Quote" }));
    expect(core.snapshot().logicalSource).toContain("> ");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Fenced code block" }));
    expect(core.snapshot().logicalSource).toContain("```");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Math block" }));
    expect(core.snapshot().logicalSource).toContain("$$");
  });

  it("surfaces the disabled reason as the control's title while keeping its accessible name stable, and blocks its command", () => {
    const registry = createBlockDraftRegistry();
    const documentId = "workspace-disabled-image";
    const identity = { documentPath: documentId, pagePath: documentId };
    registry.begin({
      identity,
      blockKind: "paragraph",
      originalRevision: "r1",
      originalText: "Hello world",
      commit: vi.fn(async () => ({ ok: true as const })),
      discard: vi.fn(),
    });
    registry.markStale(identity, "Block changed outside this editor.");

    const core = MarkdownDocumentCore.create({
      documentId,
      initialLogicalSource: "Hello world\n",
    });
    const onInsertImage = vi.fn();
    render(
      <BlockDraftProvider registry={registry}>
        <MarkdownWorkspacePanel
          core={core}
          caretOffset={0}
          safeHtml={false}
          onJumpToRange={vi.fn()}
          getInsertAt={() => 0}
          onInsertImage={onInsertImage}
        >
          <div data-testid="markdown-canvas" />
        </MarkdownWorkspacePanel>
      </BlockDraftProvider>,
    );

    const before = core.snapshot().logicalSource;
    const img = screen.getByRole("button", { name: "Image" });
    expect(img).toBeDisabled();
    expect(img).toHaveAttribute("title", "Block changed outside this editor.");

    fireEvent.mouseDown(img);
    fireEvent.click(img);
    expect(fireEvent.keyDown(img, { key: "Enter" })).toBe(true);

    expect(onInsertImage).not.toHaveBeenCalled();
    expect(core.snapshot().logicalSource).toBe(before);
  });
});
