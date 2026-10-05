// The expanded sidebar shell: titlebar row (drag region + collapse button), the slim New/Open/
// Search action row, the explorer sections (Pinned / Recent / Locations lazy tree), the footer
// (wordmark + settings + theme), and the width drag handle. Open documents live in the titlebar
// tab strip now — this panel only shows files on disk.
import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Gear } from "@phosphor-icons/react/dist/icons/Gear";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import { Palette } from "@phosphor-icons/react/dist/icons/Palette";
import { FolderOpen } from "@phosphor-icons/react/dist/icons/FolderOpen";
import { AppearanceMenu } from "../../settings/AppearanceMenu";
import { formatShortcut } from "../../platform";
import type { SidebarProps } from "../Sidebar";
import { PanelIcon, PlusIcon } from "./SidebarIcons";
import { HeaderBtn } from "./SidebarPrimitives";
import { NewOpenMenu } from "./SidebarMenus";
import { ExplorerSections } from "./explorer/ExplorerSections";

export function SidebarExpandedPanel({
  activePath,
  openPaths,
  recents,
  pinnedPaths,
  pinnedEntries,
  onActivate,
  onOpenRecent,
  onOpenPath,
  onTogglePin,
  onTogglePinDir,
  onClearRecents,
  onOpenDialog,
  onNew,
  onOpenSettings,
  onSearchAll,
  onOpenPalette,
  titlebarSlot,
  sidebarWidth,
  startWidthResize,
  setOpen,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_MAX_WIDTH,
}: SidebarProps & {
  sidebarWidth: number;
  startWidthResize: (event: ReactPointerEvent<HTMLDivElement>) => void;
  setOpen: (open: boolean) => void;
  SIDEBAR_MIN_WIDTH: number;
  SIDEBAR_MAX_WIDTH: number;
}): ReactNode {
  const [plusOpen, setPlusOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  return (
    <aside
      data-vr-sidebar="expanded"
      className="no-print vr-chrome vr-sidebar-shell relative flex shrink-0 flex-col bg-panel"
      style={{ width: sidebarWidth }}
    >
      {/* On macOS the native traffic lights sit top-left, so the collapse button goes to the RIGHT
          edge (clearly separated from the lights). The empty left side remains a drag region. */}
      <div
        data-vr-sidebar-titlebar
        data-tauri-drag-region
        className="relative flex h-[52px] items-center justify-end gap-1 px-3"
      >
        {titlebarSlot && <div className="mr-auto flex min-w-0 items-center">{titlebarSlot}</div>}
        <HeaderBtn title="Collapse sidebar" onClick={() => setOpen(false)}>
          <PanelIcon />
        </HeaderBtn>
      </div>

      {/* Slim action row (mockup .s-actions): New button (formats + Open file… menu) + search +
          open-file affordances. */}
      <div className="vr-x-actions">
        <button
          type="button"
          className="vr-x-new vr-press vr-focus"
          aria-haspopup="menu"
          aria-expanded={plusOpen}
          title="New document"
          onClick={() => setPlusOpen((o) => !o)}
        >
          <PlusIcon /> New
        </button>
        <span className="flex-1" />
        {onSearchAll && (
          <HeaderBtn title="Search files" onClick={onSearchAll}>
            <MagnifyingGlass size={14} weight="regular" />
          </HeaderBtn>
        )}
        <HeaderBtn title="Open file…" onClick={onOpenDialog}>
          <FolderOpen size={14} weight="regular" />
        </HeaderBtn>
      </div>
      {plusOpen && (
        <NewOpenMenu
          className="left-3 top-[5.5rem] w-44"
          onClose={() => setPlusOpen(() => false)}
          onNew={onNew}
          onOpenDialog={onOpenDialog}
        />
      )}

      {/* Documents & commands launcher — opens the command palette (existing palette,
          Ctrl/Cmd+Shift+P). The separate magnifier button above stays file-search. */}
      {onOpenPalette && (
        <button
          type="button"
          onClick={onOpenPalette}
          data-vr-palette-launcher
          title="Documents & commands"
          className="vr-focus mx-3 mb-1.5 mt-0.5 grid shrink-0 grid-cols-[13px_minmax(0,1fr)] items-center gap-x-2 gap-y-1 rounded-md border border-line bg-panel-2/60 px-2.5 py-1.5 font-sans text-xs text-muted hover:bg-panel-2 hover:text-paper"
        >
          <MagnifyingGlass size={13} weight="regular" className="shrink-0" />
          <span className="min-w-0 whitespace-normal text-left">Documents &amp; commands</span>
          <kbd className="col-start-2 justify-self-end rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[10px] leading-none text-paper/80">
            {formatShortcut("Ctrl+Shift+P")}
          </kbd>
        </button>
      )}

      <ExplorerSections
        activePath={activePath}
        openPaths={openPaths}
        recents={recents}
        pinnedPaths={pinnedPaths}
        pinnedEntries={pinnedEntries}
        onActivate={onActivate}
        onOpenRecent={onOpenRecent}
        onOpenPath={onOpenPath}
        onTogglePin={onTogglePin}
        onTogglePinDir={onTogglePinDir}
        onClearRecents={onClearRecents}
      />

      {/* Footer — wordmark on the left, settings + appearance as icon buttons on the right. */}
      <div className="relative flex items-center justify-between border-t border-line px-3 py-2">
        <span
          data-vr-sidebar-footer-brand
          className="min-w-0 truncate px-1 [font-family:var(--font-wordmark)] text-xl leading-none tracking-[0.01em] text-paper"
        >
          View<span className="text-copper">Right</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Settings"
            data-vr-tooltip="Settings"
            data-vr-tooltip-side="top"
            className="vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
          >
            <Gear size={14} weight="regular" />
          </button>
          <button
            type="button"
            onClick={() => setAppearanceOpen((o) => !o)}
            title="Theme"
            aria-label="Theme"
            aria-haspopup="dialog"
            aria-expanded={appearanceOpen}
            data-vr-tooltip="Theme"
            data-vr-tooltip-side="top"
            className="vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
          >
            <Palette size={14} weight="regular" />
          </button>
        </div>
        {appearanceOpen && (
          <AppearanceMenu onClose={() => setAppearanceOpen(() => false)} onMore={onOpenSettings} />
        )}
      </div>
      <div
        role="separator"
        tabIndex={0}
        aria-label="Resize sidebar"
        aria-orientation="vertical"
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={Math.round(sidebarWidth)}
        aria-valuetext={`${Math.round(sidebarWidth)} pixels wide`}
        onPointerDown={startWidthResize}
        onKeyDown={(event) => {
          // Arrow keys resize through the SAME drag state machine the pointer path uses:
          // a plain-object pointerdown (its currentTarget lacks setPointerCapture, so the
          // capture call is skipped), then real pointermove/pointerup events so the window
          // listeners apply, clamp, and persist the delta exactly as a mouse drag would.
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          if (typeof PointerEvent === "undefined") return;
          event.preventDefault();
          const step = event.key === "ArrowRight" ? 16 : -16;
          const x = event.currentTarget.getBoundingClientRect().left;
          startWidthResize({
            preventDefault() {},
            currentTarget: {},
            pointerId: -1,
            clientX: x,
          } as unknown as ReactPointerEvent<HTMLDivElement>);
          window.dispatchEvent(
            new PointerEvent("pointermove", { pointerId: -1, clientX: x + step }),
          );
          window.dispatchEvent(new PointerEvent("pointerup", { pointerId: -1 }));
        }}
        className="absolute bottom-0 right-0 top-0 z-30 w-2 translate-x-1 cursor-col-resize"
        title="Resize sidebar"
      />
    </aside>
  );
}
