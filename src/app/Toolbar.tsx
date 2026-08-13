import { memo, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { LoadedDocument } from "../documents/types";
import { inTauri } from "../state/tauriBridge";
import { isMac } from "../platform";
import { LiveTitle } from "./LiveTitle";

interface Props {
  doc: LoadedDocument | null;
  title: string;
  menuSlot?: ReactNode;
  modeSlot?: ReactNode;
  sidebarCollapsed?: boolean;
  // When provided, the centered title stays live as you type an untitled doc (no App re-render). Falls
  // back to the static `title` string when absent (standalone renders/tests).
  compute?: (doc: LoadedDocument) => string;
  subscribeEdits?: (path: string, cb: () => void) => () => void;
  getEditSnapshot?: (path: string) => string | undefined;
}

async function windowAction(
  action: "minimize" | "toggleMaximize" | "close",
  el?: HTMLButtonElement,
) {
  el?.blur(); // drop focus so the control doesn't keep a lingering (WebView2) focus ring after click
  if (!inTauri()) return;
  const w = getCurrentWindow();
  if (action === "minimize") await w.minimize();
  else if (action === "toggleMaximize") await w.toggleMaximize();
  else await w.close();
}

// Title bar: document menus, centered title, and window controls. On macOS the sidebar tells us when
// the native traffic lights are inside the content titlebar; only that collapsed state needs padding.
export const Toolbar = memo(ToolbarImpl);

function ToolbarImpl({
  doc,
  title,
  menuSlot,
  modeSlot,
  sidebarCollapsed = false,
  compute,
  subscribeEdits,
  getEditSnapshot,
}: Props) {
  const mac = isMac();
  const menuPadding = mac && sidebarCollapsed ? "pl-24" : "pl-3";
  const titleNode =
    doc && compute && subscribeEdits && getEditSnapshot ? (
      <LiveTitle
        doc={doc}
        compute={compute}
        subscribeEdits={subscribeEdits}
        getEditSnapshot={getEditSnapshot}
      />
    ) : (
      title
    );
  return (
    <header
      data-tauri-drag-region
      className={`no-print vr-chrome relative flex items-center justify-between bg-panel ${mac ? "h-8" : "h-9"}`}
    >
      <div className={`relative z-10 flex h-full min-w-0 items-center ${menuPadding}`}>
        {menuSlot}
      </div>
      <div
        data-tauri-drag-region
        className="pointer-events-none absolute left-1/2 top-1/2 z-0 block w-[min(42rem,46vw)] -translate-x-1/2 -translate-y-1/2 text-center"
      >
        {doc ? (
          <span className="block truncate font-sans text-xs font-medium text-muted">
            {titleNode}
          </span>
        ) : null}
      </div>
      <div className="relative z-10 flex h-full items-center">
        {modeSlot && <div className="mr-3 flex items-center">{modeSlot}</div>}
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
  // macOS draws its own traffic lights via the overlay title bar (tauri.macos.conf.json); only Windows
  // needs the custom minimize/maximize/close cluster (the window is borderless there).
  if (isMac()) return null;
  return (
    <div className="flex h-full items-stretch">
      <button
        type="button"
        className="tb-btn"
        aria-label="Minimize"
        onClick={(e) => windowAction("minimize", e.currentTarget)}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <rect x="1" y="4.5" width="8" height="1" fill="currentColor" />
        </svg>
      </button>
      <button
        type="button"
        className="tb-btn"
        aria-label="Maximize"
        onClick={(e) => windowAction("toggleMaximize", e.currentTarget)}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" />
        </svg>
      </button>
      <button
        type="button"
        className="tb-btn tb-close"
        aria-label="Close"
        onClick={(e) => windowAction("close", e.currentTarget)}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M1 1 L9 9 M9 1 L1 9" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
    </div>
  );
}
