import { useMemo, useState } from "react";
import type { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { useMarkdownBlockDraft } from "../useMarkdownBlockDraft";
import { MarkdownBlockDraftStatus } from "../MarkdownBlockDraftStatus";

export function MarkdownRawBlockEditor({
  core,
  range,
  onClose,
}: {
  core: MarkdownDocumentCore;
  range: { from: number; to: number };
  onClose?: () => void;
}) {
  const initial = useMemo(
    () => core.snapshot().logicalSource.slice(range.from, range.to),
    [core, range.from, range.to],
  );
  const [text, setText] = useState(initial);
  const draft = useMarkdownBlockDraft(core, "raw", range);

  const discard = async () => {
    const result = await draft.discard();
    if (result.outcome === "discarded" || result.outcome === "missing") onClose?.();
  };
  const done = async () => {
    const result = await draft.done();
    if (result.outcome === "done") onClose?.();
  };

  return (
    <div data-testid="markdown-raw-block-editor">
      <MarkdownBlockDraftStatus snapshot={draft.snapshot} />
      <textarea
        aria-label="Protected Markdown source"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          draft.update(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            void discard();
          }
        }}
      />
      <button type="button" onClick={() => void done()}>
        Done
      </button>
      <button type="button" onClick={() => void discard()}>
        Cancel
      </button>
    </div>
  );
}
