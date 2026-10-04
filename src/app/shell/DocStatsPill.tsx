// Floating document-stats pill — the Wave 1 replacement for the old bottom status bar's
// words/chars/reading-time trio. Centred at the bottom of the content plane as a 32px capsule;
// clicking cycles words → characters → reading time. Subscribes to the doc's live edit buffer so
// keystrokes update the count without re-rendering the App shell. Only formats that reported
// counts in the old bottom bar (md, mdx, txt, html, unknown) render it.
import { memo, useState } from "react";
import type { LoadedDocument } from "../../documents/types";
import { useEditText } from "../useEditText";

const STATS_FORMATS = new Set<LoadedDocument["format"]>(["md", "mdx", "txt", "html", "unknown"]);

type Mode = "words" | "chars" | "read";
const NEXT_MODE: Record<Mode, Mode> = { words: "chars", chars: "read", read: "words" };

export const DocStatsPill = memo(DocStatsPillImpl);

function DocStatsPillImpl({
  doc,
  subscribeEdits,
  getEditSnapshot,
}: {
  doc: LoadedDocument;
  subscribeEdits: (path: string, cb: () => void) => () => void;
  getEditSnapshot: (path: string) => string | undefined;
}) {
  const liveText = useEditText(subscribeEdits, getEditSnapshot, doc.path) ?? doc.content;
  const [mode, setMode] = useState<Mode>("words");
  if (!STATS_FORMATS.has(doc.format)) return null;

  const trimmed = liveText.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const mins = words ? Math.max(1, Math.round(words / 230)) : 0;
  const label =
    mode === "words"
      ? `${words.toLocaleString()} words`
      : mode === "chars"
        ? `${liveText.length.toLocaleString()} chars`
        : `~${mins} min read`;

  return (
    <button
      type="button"
      onClick={() => setMode((m) => NEXT_MODE[m])}
      title="Document statistics — click to cycle words, characters, reading time"
      aria-label={`${label}. Click to cycle document statistics.`}
      className="no-print vr-capsule vr-over-content vr-focus absolute bottom-4 left-1/2 z-40 h-8 -translate-x-1/2 whitespace-nowrap px-3.5 font-sans text-xs text-muted tabular-nums hover:text-paper"
    >
      {label}
    </button>
  );
}
