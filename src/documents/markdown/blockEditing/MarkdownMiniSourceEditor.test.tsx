// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { createBlockDraft, activateDraft } from "./blockDraft";
import { MarkdownMiniSourceEditor } from "./MarkdownMiniSourceEditor";
import { afterEach } from "vitest";

afterEach(() => cleanup());

describe("MarkdownMiniSourceEditor", () => {
  const draft = createBlockDraft("n", "code-raw-fallback", { from: 0, to: 0 }, "");

  it("renders a textarea bound to the draft", () => {
    const { container } = render(<MarkdownMiniSourceEditor draft={draft} autoFocus={false} />);
    const ta = container.querySelector('textarea[data-testid="markdown-mini-source-editor"]');
    expect(ta?.tagName).toBe("TEXTAREA");
  });

  it("calls onDraftChange on input", () => {
    let captured = "";
    const onDraftChange = (text: string, cursor: number): void => {
      captured = `${text}:${cursor}`;
    };
    const { container } = render(
      <MarkdownMiniSourceEditor draft={draft} onDraftChange={onDraftChange} autoFocus={false} />,
    );
    const ta = container.querySelector(
      'textarea[data-testid="markdown-mini-source-editor"]',
    ) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: "hello" } });
    expect(captured).toBe("hello:5");
  });

  it("calls onCommitRequest on Cmd+Enter", () => {
    activateDraft(draft);
    let committed = false;
    const { container } = render(
      <MarkdownMiniSourceEditor
        draft={draft}
        onCommitRequest={() => (committed = true)}
        autoFocus={false}
      />,
    );
    const ta = container.querySelector(
      'textarea[data-testid="markdown-mini-source-editor"]',
    ) as HTMLTextAreaElement;
    fireEvent.keyDown(ta, { key: "Enter", metaKey: true });
    expect(committed).toBe(true);
  });

  it("calls onRollbackRequest on Escape", () => {
    let rolledBack = false;
    const { container } = render(
      <MarkdownMiniSourceEditor
        draft={draft}
        onRollbackRequest={() => (rolledBack = true)}
        autoFocus={false}
      />,
    );
    const ta = container.querySelector(
      'textarea[data-testid="markdown-mini-source-editor"]',
    ) as HTMLTextAreaElement;
    fireEvent.keyDown(ta, { key: "Escape" });
    expect(rolledBack).toBe(true);
  });
});
