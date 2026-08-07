/**
 * Mermaid editor shell.
 *
 * Composes {@link parseMarkdownMermaid} and
 * {@link stringifyMarkdownMermaid}. Renders a `<textarea>` for the
 * diagram source. No HTML security lowering (Packet 10 §20.5).
 */

import { useMemo, useState, type ReactNode } from "react";
import {
  parseMarkdownMermaid,
  stringifyMarkdownMermaid,
  setMermaidContent,
  type MarkdownMermaidModel,
} from "../../editors/mermaidModel";
import type { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import type { MarkdownTextEdit } from "../../core/types";

export interface MarkdownMermaidEditorProps {
  readonly core: MarkdownDocumentCore;
  readonly range: { from: number; to: number };
}

/**
 * Render the Mermaid editor shell. Validation runs through the
 * `validateMermaid` validator in `validateMarkdown.ts` (Packet 05)
 * but the editor commits optimistically and re-renders on failure.
 */
export function MarkdownMermaidEditor({ core, range }: MarkdownMermaidEditorProps): ReactNode {
  const initial = useMemo(() => {
    const snap = core.snapshot();
    return parseMarkdownMermaid(snap.logicalSource, range.from, range.to);
  }, [core, range.from, range.to]);

  const [model, setModel] = useState<MarkdownMermaidModel | null>(initial);

  if (!model) {
    return <div data-testid="markdown-mermaid-editor-invalid">Not a valid mermaid block.</div>;
  }

  const commit = (next: MarkdownMermaidModel): void => {
    const serialized = stringifyMarkdownMermaid(next);
    const edit: MarkdownTextEdit = {
      from: range.from,
      to: range.to,
      insert: serialized,
      inheritMode: "preserve",
    };
    core.applyCommand({
      edits: [edit],
      origin: "block-editor",
      label: "Format",
      isolateHistory: true,
      timestampMs: Math.round(performance.now()),
    });
    setModel(next);
  };

  const onContentChange = (content: string): void => {
    commit(setMermaidContent(model, content));
  };

  return (
    <div data-testid="markdown-mermaid-editor">
      <textarea
        value={model.content}
        onChange={(e) => onContentChange(e.target.value)}
        spellCheck={false}
        data-testid="md-mermaid-content"
      />
    </div>
  );
}
