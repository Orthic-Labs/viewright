/**
 * Markdown insertion menu.
 *
 * Accessible from the source toolbar and from `/` typed at the
 * start of an otherwise empty direct paragraph. Selecting a
 * template inserts the snippet at the cursor and routes the edit
 * through `core.applyCommand`.
 */

import type { ReactNode } from "react";
import { MARKDOWN_INSERT_TEMPLATES, type MarkdownInsertTemplate } from "./markdownInsertTemplates";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import type { MarkdownTextEdit } from "../core/types";

export interface MarkdownInsertMenuProps {
  readonly core: MarkdownDocumentCore;
  readonly insertAt: number;
  readonly onAfterInsert?: (newCaret: number) => void;
  readonly onClose?: () => void;
}

/**
 * Render the insert menu. Each entry is a button; selecting one
 * applies the snippet via a single edit and closes the menu.
 */
export function MarkdownInsertMenu({
  core,
  insertAt,
  onAfterInsert,
  onClose,
}: MarkdownInsertMenuProps): ReactNode {
  const onSelect = (template: MarkdownInsertTemplate): void => {
    const edit: MarkdownTextEdit = {
      from: insertAt,
      to: insertAt,
      insert: template.snippet,
      inheritMode: "preserve",
    };
    core.applyCommand({
      edits: [edit],
      expectedRevision: core.snapshot().revision,
      origin: "block-editor",
      label: "Format",
      isolateHistory: true,
      timestampMs: Math.round(performance.now()),
    });
    onAfterInsert?.(insertAt + template.cursorOffset);
    onClose?.();
  };

  return (
    <div data-testid="markdown-insert-menu" role="menu">
      {MARKDOWN_INSERT_TEMPLATES.map((template) => (
        <button
          type="button"
          key={template.kind}
          role="menuitem"
          onClick={() => onSelect(template)}
          data-testid={`md-insert-${template.kind}`}
        >
          {template.label}
        </button>
      ))}
    </div>
  );
}
