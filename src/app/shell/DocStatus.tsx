// The page's quiet status, at the left of the bar under it: a counter (click to cycle words,
// characters, reading time) and the autosave switch.
import { memo, useState } from "react";
import { useSettings } from "@rightkit/document-core/settings/settings";
import type { LoadedDocument } from "@rightkit/document-core/documents/types";
import { useLiveDocumentCounts } from "@rightkit/document-workspace";

const COUNTED = new Set<LoadedDocument["format"]>(["md", "mdx", "txt", "html", "unknown"]);
const MODES = ["words", "characters", "reading"] as const;

interface CountProps {
  doc: LoadedDocument;
  subscribeEdits: (path: string, cb: () => void) => () => void;
  getEditSnapshot: (path: string) => string | undefined;
}

export const DocStatus = memo(function DocStatus({
  editable,
  ...count
}: CountProps & { editable: boolean }) {
  const { settings, update } = useSettings();
  const counted = COUNTED.has(count.doc.format);
  if (!counted && !editable) return null;
  return (
    <div data-vr-doc-status="">
      {counted && <Counter {...count} />}
      {editable && (
        <button
          type="button"
          role="switch"
          aria-checked={settings.autoSave}
          onClick={() => update({ autoSave: !settings.autoSave })}
          title="Save automatically after you pause"
          className="vr-focus"
        >
          Autosave
          <span aria-hidden="true" data-vr-switch="" />
        </button>
      )}
    </div>
  );
});

function Counter({ doc, subscribeEdits, getEditSnapshot }: CountProps) {
  const counts = useLiveDocumentCounts(doc, subscribeEdits, getEditSnapshot);
  const [mode, setMode] = useState(0);
  const label = {
    words: `${counts.words.toLocaleString()} words`,
    characters: `${counts.characters.toLocaleString()} characters`,
    reading: counts.words ? `~${counts.readingMinutes} min read` : "Nothing to read",
  }[MODES[mode] ?? "words"];
  return (
    <button
      type="button"
      onClick={() => setMode((m) => (m + 1) % MODES.length)}
      title="Words, characters or reading time: click to change"
      aria-label={`${label}. Click to change what is counted.`}
      className="vr-focus"
    >
      {label}
    </button>
  );
}
