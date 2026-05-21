import type { LoadedDocument, ViewMode } from "../documents/types";

interface Props {
  doc: LoadedDocument | null;
  view: ViewMode;
  onChangeView: (v: ViewMode) => void;
  onOpenDialog: () => void;
}

const EDITABLE: ReadonlyArray<LoadedDocument["format"]> = ["md", "mdx", "txt"];

export function Toolbar({ doc, view, onChangeView }: Props) {
  const showViewToggle = doc && EDITABLE.includes(doc.format);
  return (
    <header className="flex items-center justify-between border-b border-line px-4 py-2">
      <div className="min-w-0 truncate font-mono text-xs text-muted">{doc ? doc.displayName : "ReadRight"}</div>
      {showViewToggle && (
        <div className="flex gap-1 font-mono text-xs">
          {(["preview", "source", "split"] as ViewMode[]).map((m) => (
            <button
              key={m}
              onClick={() => onChangeView(m)}
              className={`rounded px-2 py-0.5 ${view === m ? "bg-copper/20 text-copper-hi" : "text-muted hover:text-paper"}`}
            >
              {m}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}
