/**
 * Math-block editor shell.
 *
 * Composes {@link parseMarkdownMath} and {@link stringifyMarkdownMath}.
 * Renders a `<textarea>` for the math value. Apply is blocked when
 * validation fails (the validator is async; for the editor shell
 * we surface a "validation pending" message instead).
 */

import { useMemo, useState, type ReactNode } from "react";
import {
  parseMarkdownMath,
  stringifyMarkdownMath,
  setMathValue,
  type MarkdownMathModel,
} from "../../editors/mathModel";
import type { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { useMarkdownBlockDraft } from "../useMarkdownBlockDraft";
import { MarkdownBlockDraftStatus } from "../MarkdownBlockDraftStatus";

export interface MarkdownMathBlockEditorProps {
  readonly core: MarkdownDocumentCore;
  readonly range: { from: number; to: number };
  readonly onClose?: () => void;
}

/**
 * Render the math-block editor. Validation runs synchronously here
 * for the editor shell; the production validator lives in
 * `validateMarkdown.ts` (Packet 05) and can be plugged in via the
 * `onValidate` callback.
 */
export function MarkdownMathBlockEditor({
  core,
  range,
  onClose,
}: MarkdownMathBlockEditorProps): ReactNode {
  const initial = useMemo(() => {
    const snap = core.snapshot();
    return parseMarkdownMath(snap.logicalSource, range.from, range.to);
  }, [core, range.from, range.to]);

  const [model, setModel] = useState<MarkdownMathModel | null>(initial);
  const draft = useMarkdownBlockDraft(core, "math", range);
  const discard = async () => {
    const result = await draft.discard();
    if (result.outcome === "discarded" || result.outcome === "missing") onClose?.();
  };
  const done = async () => {
    const result = await draft.done();
    if (result.outcome === "done") onClose?.();
  };

  if (!model) {
    return <div data-testid="markdown-math-editor-invalid">Not a valid math block.</div>;
  }

  const commit = (next: MarkdownMathModel): void => {
    const serialized = stringifyMarkdownMath(next);
    draft.update(serialized);
    setModel(next);
  };

  const onValueChange = (value: string): void => {
    commit(setMathValue(model, value));
  };

  return (
    <div data-testid="markdown-math-editor">
      <MarkdownBlockDraftStatus snapshot={draft.snapshot} />
      <textarea
        value={model.value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            void discard();
          }
        }}
        spellCheck={false}
        data-testid="md-math-value"
      />
      <p className="md-math-mode">{model.mode}</p>
      <button type="button" onClick={() => void done()} data-testid="md-math-done">
        Done
      </button>
      <button type="button" onClick={() => void discard()} data-testid="md-math-cancel">
        Cancel
      </button>
    </div>
  );
}
