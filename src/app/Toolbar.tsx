import type { LoadedDocument, ViewMode } from "../documents/types";
import { inTauri } from "../state/bridge";

interface Props {
  doc: LoadedDocument | null;
  title: string;
  view: ViewMode;
  onChangeView: (v: ViewMode) => void;
}

function switchLabels(format: LoadedDocument["format"]): [string, string] | null {
  if (format === "md" || format === "mdx") return ["preview", "source"];
  if (format === "html") return ["rendered", "code"];
  return null; // txt = editor, pdf = render — no switch
}

async function windowAction(action: "minimize" | "toggleMaximize" | "close") {
  if (!inTauri()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const w = getCurrentWindow();
  if (action === "minimize") await w.minimize();
  else if (action === "toggleMaximize") await w.toggleMaximize();
  else await w.close();
}

export function Toolbar({ doc, title, view, onChangeView }: Props) {
  const labels = doc ? switchLabels(doc.format) : null;
  return (
    <header data-tauri-drag-region className="no-print relative flex h-9 items-center justify-end border-b border-line">
      {/* Centered document name (Word/macOS style). pointer-events-none keeps the whole bar draggable. */}
      <span className="pointer-events-none absolute left-1/2 max-w-[55%] -translate-x-1/2 truncate font-mono text-xs text-muted">
        {doc ? title : "ReadRight"}
      </span>

      <div className="relative z-10 flex items-stretch">
        {labels && (
          <div className="flex items-center pr-2">
            <div className="flex items-center rounded-md border border-line p-0.5 font-mono text-xs">
              {(["preview", "source"] as ViewMode[]).map((m, i) => (
                <button
                  key={m}
                  onClick={() => onChangeView(m)}
                  className={`rounded px-3 py-0.5 transition-colors ${
                    view === m ? "bg-copper/20 text-copper-hi" : "text-muted hover:text-paper"
                  }`}
                >
                  {labels[i]}
                </button>
              ))}
            </div>
          </div>
        )}
        <WindowControls />
      </div>
    </header>
  );
}

// Windows-style controls: full-height, flush to the top-right corner, close reaches the edge.
function WindowControls() {
  if (!inTauri()) return null;
  return (
    <div className="flex items-stretch">
      <Ctrl label="minimize" onClick={() => windowAction("minimize")}>
        &#x2013;
      </Ctrl>
      <Ctrl label="maximize" onClick={() => windowAction("toggleMaximize")}>
        &#x25a1;
      </Ctrl>
      <Ctrl label="close" danger onClick={() => windowAction("close")}>
        &#x2715;
      </Ctrl>
    </div>
  );
}

function Ctrl({ label, danger, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className={`flex h-full w-12 items-center justify-center font-mono text-xs text-muted ${
        danger ? "hover:bg-red-500 hover:text-white" : "hover:bg-panel hover:text-paper"
      }`}
    >
      {children}
    </button>
  );
}
