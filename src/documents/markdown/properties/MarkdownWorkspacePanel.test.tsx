// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockDraftProvider } from "../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../app/blockDrafts";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownWorkspacePanel } from "./MarkdownWorkspacePanel";

afterEach(() => {
  cleanup();
});

describe("MarkdownWorkspacePanel", () => {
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

  it("dispatches the same command payloads as before the primitive migration", async () => {
    const { core } = renderPanel();

    fireEvent.mouseDown(screen.getByRole("button", { name: "Bullet list" }));
    expect(core.snapshot().logicalSource).toContain("- ");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Quote" }));
    expect(core.snapshot().logicalSource).toContain("> ");

    // Block inserts moved into the "+" Insert block menu.
    fireEvent.mouseDown(screen.getByRole("button", { name: "Insert block" }));
    fireEvent.mouseDown(await screen.findByRole("menuitem", { name: "Code block" }));
    expect(core.snapshot().logicalSource).toContain("```");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Insert block" }));
    fireEvent.mouseDown(await screen.findByRole("menuitem", { name: "Math block" }));
    expect(core.snapshot().logicalSource).toContain("$$");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Highlight" }));
    expect(core.snapshot().logicalSource).toContain("==text==");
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
