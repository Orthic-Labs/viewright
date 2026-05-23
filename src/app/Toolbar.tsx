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
// Thin SVG glyphs + a muted brick-red close hover (matches MailRight) — the bright red read harshly
// against the rounded window corner.
function WindowControls() {
  if (!inTauri()) return null;
  return (
    <div className="flex items-stretch">
      <Ctrl label="minimize" onClick={() => windowAction("minimize")}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <rect x="1" y="4.5" width="8" height="1" fill="currentColor" />
        </svg>
      </Ctrl>
      <Ctrl label="maximize" onClick={() => windowAction("toggleMaximize")}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" />
        </svg>
      </Ctrl>
      <Ctrl label="close" danger onClick={() => windowAction("close")}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M1 1 L9 9 M9 1 L1 9" stroke="currentColor" strokeWidth="1" />
        </svg>
      </Ctrl>
    </div>
  );
}

function Ctrl({ label, danger, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  // All three buttons share MailRight's .tb-btn treatment: 46px wide, full height, transparent,
  // muted glyph, pointer cursor. Only the hover differs (panel-2 for min/max, brick-red for close).
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className={`flex h-full w-[46px] cursor-pointer items-center justify-center text-muted ${
        danger ? "hover:bg-[#b3402a] hover:text-white" : "hover:bg-panel-2 hover:text-paper"
      }`}
    >
      {children}
    </button>
  );
}
