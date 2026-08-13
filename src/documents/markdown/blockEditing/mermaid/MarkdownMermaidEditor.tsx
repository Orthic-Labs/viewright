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
import { useMarkdownBlockDraft } from "../useMarkdownBlockDraft";
import { MarkdownBlockDraftStatus } from "../MarkdownBlockDraftStatus";

export interface MarkdownMermaidEditorProps {
  readonly core: MarkdownDocumentCore;
  readonly range: { from: number; to: number };
  readonly onClose?: () => void;
}

/**
 * Render the Mermaid editor shell. Validation runs through the
 * `validateMermaid` validator in `validateMarkdown.ts` (Packet 05)
 * but the editor commits optimistically and re-renders on failure.
 */
export function MarkdownMermaidEditor({
  core,
  range,
  onClose,
}: MarkdownMermaidEditorProps): ReactNode {
  const initial = useMemo(() => {
    const snap = core.snapshot();
    return parseMarkdownMermaid(snap.logicalSource, range.from, range.to);
  }, [core, range.from, range.to]);

  const [model, setModel] = useState<MarkdownMermaidModel | null>(initial);
  const draft = useMarkdownBlockDraft(core, "mermaid", range);
  const discard = async () => {
    const result = await draft.discard();
    if (result.outcome === "discarded" || result.outcome === "missing") onClose?.();
  };
  const done = async () => {
    const result = await draft.done();
    if (result.outcome === "done") onClose?.();
  };

  if (!model) {
    return <div data-testid="markdown-mermaid-editor-invalid">Not a valid mermaid block.</div>;
  }

  const commit = (next: MarkdownMermaidModel): void => {
    const serialized = stringifyMarkdownMermaid(next);
    draft.update(serialized);
    setModel(next);
  };

  const onContentChange = (content: string): void => {
    commit(setMermaidContent(model, content));
  };

  return (
    <div data-testid="markdown-mermaid-editor">
      <MarkdownBlockDraftStatus snapshot={draft.snapshot} />
      <textarea
        value={model.content}
        onChange={(e) => onContentChange(e.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            void discard();
          }
        }}
        spellCheck={false}
        data-testid="md-mermaid-content"
      />
      <button type="button" onClick={() => void done()} data-testid="md-mermaid-done">
        Done
      </button>
      <button type="button" onClick={() => void discard()} data-testid="md-mermaid-cancel">
        Cancel
      </button>
    </div>
  );
}
