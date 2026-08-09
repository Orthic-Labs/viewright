/**
 * Markdown insertion menu.
 *
 * Accessible from the source toolbar and from `/` typed at the
 * start of an otherwise empty direct paragraph. Selecting a
 * template inserts the snippet at the cursor and routes the edit
 * through `core.applyCommand`.
 */

import type { ReactNode } from "react";
import { Code } from "@phosphor-icons/react/dist/icons/Code";
import { FlowArrow } from "@phosphor-icons/react/dist/icons/FlowArrow";
import { Function as FunctionIcon } from "@phosphor-icons/react/dist/icons/Function";
import { Image } from "@phosphor-icons/react/dist/icons/Image";
import { ListChecks } from "@phosphor-icons/react/dist/icons/ListChecks";
import { NotePencil } from "@phosphor-icons/react/dist/icons/NotePencil";
import { Sigma } from "@phosphor-icons/react/dist/icons/Sigma";
import { Table } from "@phosphor-icons/react/dist/icons/Table";
import type { Icon } from "@phosphor-icons/react";
import { MARKDOWN_INSERT_TEMPLATES, type MarkdownInsertTemplate } from "./markdownInsertTemplates";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import type { MarkdownTextEdit } from "../core/types";

const INSERT_GROUPS = [
  { label: "Content", kinds: ["table", "task-list", "image"] },
  { label: "Code & diagrams", kinds: ["code", "mermaid"] },
  { label: "Math & notes", kinds: ["math-block", "math-inline", "footnote"] },
] as const;

const INSERT_META: Record<MarkdownInsertTemplate["kind"], { icon: Icon; description: string }> = {
  table: { icon: Table, description: "Columns with a header row" },
  "task-list": { icon: ListChecks, description: "Track checkable items" },
  image: { icon: Image, description: "Path, URL, or paste directly" },
  code: { icon: Code, description: "Fenced TypeScript example" },
  mermaid: { icon: FlowArrow, description: "Editable flow diagram" },
  "math-block": { icon: Sigma, description: "Display equation" },
  "math-inline": { icon: FunctionIcon, description: "Equation inside prose" },
  footnote: { icon: NotePencil, description: "Reference with note body" },
};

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
    <div data-testid="markdown-insert-menu" role="menu" className="p-3">
      <p className="mb-4 font-sans text-xs leading-5 text-muted-2">
        Add reusable Markdown blocks at your cursor.
      </p>
      {INSERT_GROUPS.map((group) => (
        <div key={group.label} role="group" aria-label={group.label} className="mb-4 last:mb-0">
          <div className="mb-1.5 px-1 font-sans text-[9px] uppercase tracking-[0.18em] text-muted-2">
            {group.label}
          </div>
          <div className="grid gap-1">
            {group.kinds.map((kind) => {
              const template = MARKDOWN_INSERT_TEMPLATES.find((item) => item.kind === kind);
              if (!template) return null;
              const meta = INSERT_META[kind];
              const MetaIcon = meta.icon;
              return (
                <button
                  type="button"
                  key={template.kind}
                  role="menuitem"
                  onClick={() => onSelect(template)}
                  data-testid={`md-insert-${template.kind}`}
                  className="vr-press vr-focus group flex w-full items-center gap-3 rounded-md border border-transparent px-2 py-2 text-left hover:border-line hover:bg-ink/60"
                >
                  <span className="grid h-8 w-9 shrink-0 place-items-center rounded border border-line bg-panel-2 text-muted group-hover:border-copper/60 group-hover:text-paper">
                    <MetaIcon size={16} weight="regular" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-sans text-xs font-semibold text-paper">
                      {template.label}
                    </span>
                    <span className="mt-0.5 block font-sans text-[11px] text-muted-2">
                      {meta.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
