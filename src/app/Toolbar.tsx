import type { LoadedDocument, ViewMode } from "../documents/types";
import { inTauri } from "../state/bridge";

interface Props {
  doc: LoadedDocument | null;
  title: string;
  view: ViewMode;
  onChangeView: (v: ViewMode) => void;
}

// Title-bar view switch. HTML is a 2-way: Interactive (scripts + in-page nav, default) / Safe
// (scriptless render) — source is an in-place drawer. md/mdx mirror that with Preview/Source.
function viewSwitches(format: LoadedDocument["format"]): { label: string; mode: ViewMode }[] | null {
  if (format === "md" || format === "mdx")
    return [
      { label: "preview", mode: "preview" },
      { label: "source", mode: "source" },
    ];
  if (format === "html")
    return [
      { label: "interactive", mode: "interactive" },
      { label: "safe", mode: "preview" },
    ];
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
  const switches = doc ? viewSwitches(doc.format) : null;
  const titleVisibility = switches ? "hidden md:block" : "block";
  return (
    <header data-tauri-drag-region className="no-print vr-chrome relative flex h-9 items-center justify-end border-b border-line bg-panel">
      <div
        data-tauri-drag-region
        className={`pointer-events-none absolute left-1/2 top-1/2 z-0 w-[min(42rem,46vw)] -translate-x-1/2 -translate-y-1/2 text-center ${titleVisibility}`}
      >
        <span className="block truncate font-mono text-xs text-muted">{doc ? title : "ViewRight"}</span>
      </div>
      <div className="relative z-10 flex h-full items-stretch">
        {switches && (
          <div className="flex items-center pr-2">
            <div className="flex items-center rounded-md border border-line p-0.5 font-mono text-xs">
              {switches.map((s) => (
                <button
                  key={s.mode}
                  onClick={() => onChangeView((doc?.format === "md" || doc?.format === "mdx") && s.mode === "source" && view === "source" ? "preview" : s.mode)}
                  className={`vr-press vr-focus rounded px-3 py-0.5 ${
                    view === s.mode ? "bg-copper/20 text-copper-hi" : "text-muted hover:text-paper"
                  }`}
                >
                  {s.label}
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

// Window controls lifted from MailRight: .tb-btn / .tb-close CSS (index.css) + the same SVG glyphs,
// so minimize/maximize/close are identical to MailRight. Plain CSS classes (no Tailwind arbitrary
// values) so the box model can't collapse on an HMR JIT miss.
function WindowControls() {
  if (!inTauri()) return null;
  return (
    <div className="flex h-full items-stretch">
      <button className="tb-btn" aria-label="Minimize" onClick={() => windowAction("minimize")}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <rect x="1" y="4.5" width="8" height="1" fill="currentColor" />
        </svg>
      </button>
      <button className="tb-btn" aria-label="Maximize" onClick={() => windowAction("toggleMaximize")}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" />
        </svg>
      </button>
      <button className="tb-btn tb-close" aria-label="Close" onClick={() => windowAction("close")}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M1 1 L9 9 M9 1 L1 9" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
    </div>
  );
}
