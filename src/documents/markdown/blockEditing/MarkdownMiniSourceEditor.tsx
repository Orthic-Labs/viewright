/**
 * Generic markdown mini source editor.
 *
 * Renders a `<textarea>` bound to a {@link BlockDraft}. On
 * commit, the host reads `draft.text` and applies it through
 * {@link draftToEdit}.
 */

import { useEffect, useRef, type ReactNode } from "react";
import type { BlockDraft } from "./types";
import { updateDraftText, shouldCommitDraft } from "./blockDraft";

export interface MarkdownMiniSourceEditorProps {
  readonly draft: BlockDraft;
  readonly placeholder?: string;
  readonly autoFocus?: boolean;
  readonly onDraftChange?: (text: string, cursor: number) => void;
  readonly onCommitRequest?: () => void;
  readonly onRollbackRequest?: () => void;
  readonly commitKey?: "Escape" | "Enter+Meta" | "Enter+Control";
}

/**
 * Render the mini source editor. Returns a focused `<textarea>`
 * by default. The textarea is uncontrolled: the draft text is the
 * source of truth; React renders the field via `key` to reset on
 * external changes.
 */
export function MarkdownMiniSourceEditor({
  draft,
  placeholder,
  autoFocus = true,
  onDraftChange,
  onCommitRequest,
  onRollbackRequest,
  commitKey = "Enter+Meta",
}: MarkdownMiniSourceEditorProps): ReactNode {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(draft.cursor, draft.cursor);
  }, [autoFocus, draft.cursor]);
  void draft.id;

  const onInput = (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
    const text = e.currentTarget.value;
    const cursor = e.currentTarget.selectionStart ?? text.length;
    const accepted = updateDraftText(draft, text, cursor);
    if (accepted) onDraftChange?.(text, cursor);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (matchesCommit(e, commitKey)) {
      if (shouldCommitDraft(draft)) {
        e.preventDefault();
        onCommitRequest?.();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      onRollbackRequest?.();
    }
  };

  return (
    <textarea
      ref={ref}
      data-testid="markdown-mini-source-editor"
      value={draft.text}
      placeholder={placeholder}
      onChange={onInput}
      onKeyDown={onKeyDown}
      spellCheck={false}
    />
  );
}

function matchesCommit(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  commitKey: MarkdownMiniSourceEditorProps["commitKey"],
): boolean {
  switch (commitKey) {
    case "Escape":
      return e.key === "Escape";
    case "Enter+Meta":
      return e.key === "Enter" && e.metaKey;
    case "Enter+Control":
      return e.key === "Enter" && e.ctrlKey;
    default:
      return false;
  }
}
