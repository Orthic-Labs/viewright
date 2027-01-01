// The expanded sidebar shell: titlebar row (drag region + collapse button), the slim New/Open/
// Search action row, the explorer sections (Pinned / Recent / Locations lazy tree), the footer
// (wordmark + settings + theme), and the width drag handle. Open documents live in the titlebar
// tab strip now — this panel only shows files on disk.
import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { X } from "@phosphor-icons/react/dist/icons/X";
import { Gear } from "@phosphor-icons/react/dist/icons/Gear";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import { Palette } from "@phosphor-icons/react/dist/icons/Palette";
import { Files } from "@phosphor-icons/react/dist/icons/Files";
import { FolderOpen } from "@phosphor-icons/react/dist/icons/FolderOpen";
import { ArrowLeft } from "@phosphor-icons/react/dist/icons/ArrowLeft";
import { IconButton } from "@rightkit/react-shell/react";
import {
  folderSearch,
  pathBase,
  resizeSidebarFromKey,
  useSidebarExpandedPanelModel,
} from "@rightkit/document-workspace";
import { AppearanceMenu } from "../../settings/AppearanceMenu";
import type { SidebarProps } from "../Sidebar";
import { Wordmark } from "../../brand/Wordmark";
import { PanelIcon, PlusIcon } from "./SidebarIcons";
import { SidebarAppIcon } from "./SidebarAppIcon";
import { NewOpenMenu } from "./SidebarMenus";
import { ExplorerSections } from "./explorer/ExplorerSections";
import { FolderSearchPanel } from "./search/FolderSearchPanel";

const HEADER_BTN =
  "vr-press vr-focus flex h-7 min-w-7 items-center justify-center rounded px-1 font-sans text-xs text-muted hover:bg-ink/40 hover:text-paper";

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
  onSearchOpenDocs,
  onOpenUrl,
  onOpenClipboard,
  onNew,
  onOpenSettings,
  titlebarSlot,
  sidebarWidth,
  startWidthResize,
  setOpen,
  searchFolder,
  onSearchFolder,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_MAX_WIDTH,
}: SidebarProps & {
  sidebarWidth: number;
  startWidthResize: (event: ReactPointerEvent<HTMLDivElement>) => void;
  setOpen: (open: boolean) => void;
  searchFolder: string | null;
  onSearchFolder: (folder: string | null) => void;
  SIDEBAR_MIN_WIDTH: number;
  SIDEBAR_MAX_WIDTH: number;
}): ReactNode {
  const { canSearchFolder, searchFolder: searchActiveFolder } = folderSearch(
    activePath,
    onSearchFolder,
  );
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const leaveSearch = () => {
    onSearchFolder(null);
  };
  const {
    openSearchMatch,
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    searchInputRef,
    searchButtonRef,
    closeSearch,
    onSearchKeyDown,
  } = useSidebarExpandedPanelModel({ openPaths, onActivate, onOpenPath });
  const plusButtonRef = useRef<HTMLButtonElement>(null);
  const themeButtonRef = useRef<HTMLButtonElement>(null);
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
        className="relative flex h-(--rk-titlebar-height) items-center justify-end gap-1 px-3"
      >
        {titlebarSlot && <div className="mr-auto flex min-w-0 items-center">{titlebarSlot}</div>}
        <IconButton
          label={
            canSearchFolder ? "Search text in this folder" : "Open a document to search its folder"
          }
          data-vr-tooltip={
            canSearchFolder ? "Search text in this folder" : "Open a document to search its folder"
          }
          data-vr-tooltip-side="bottom"
          disabled={!canSearchFolder}
          onClick={() => searchActiveFolder()}
          className={HEADER_BTN}
        >
          <MagnifyingGlass size={14} weight="regular" aria-hidden />
        </IconButton>
        <IconButton label="Collapse sidebar" onClick={() => setOpen(false)} className={HEADER_BTN}>
          <PanelIcon />
        </IconButton>
      </div>

      {/* Search field at the top (mockup .find), then the slim action row (mockup .s-actions):
          New button (formats + Open file… menu) and the open-file affordance. */}
      <div className="vr-x-find-row">
        <IconButton
          ref={searchButtonRef}
          label="Search documents"
          aria-expanded={searchOpen}
          aria-controls="vr-sidebar-document-search"
          className="vr-x-find vr-press vr-focus"
          onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
        >
          <MagnifyingGlass size={16} weight="regular" aria-hidden />
          <span>Search documents</span>
        </IconButton>
      </div>
      <div className="vr-x-actions">
        <button
          type="button"
          ref={plusButtonRef}
          className="vr-x-new vr-press vr-focus"
          aria-haspopup="menu"
          aria-expanded={plusOpen}
          title="New document"
          onClick={() => setPlusOpen((o) => !o)}
        >
          <PlusIcon /> New
        </button>
        <span className="flex-1" />
        {onSearchOpenDocs && (
          <IconButton
            label="Search in all open documents"
            title="Search in all open documents"
            onClick={onSearchOpenDocs}
            className={HEADER_BTN}
          >
            <Files size={14} weight="regular" aria-hidden />
          </IconButton>
        )}
        <IconButton label="Open file…" onClick={onOpenDialog} className={HEADER_BTN}>
          <FolderOpen size={14} weight="regular" />
        </IconButton>
      </div>
      {plusOpen && plusButtonRef.current && (
        <NewOpenMenu
          anchor={plusButtonRef.current}
          onClose={() => setPlusOpen(() => false)}
          onNew={onNew}
          onOpenDialog={onOpenDialog}
          onOpenUrl={onOpenUrl}
          onOpenClipboard={onOpenClipboard}
        />
      )}

      {searchOpen && (
        <div
          id="vr-sidebar-document-search"
          role="search"
          aria-label="Search sidebar documents"
          className="mx-3 mb-2 flex shrink-0 items-center gap-1 rounded border border-line bg-panel-2 px-2 focus-within:border-copper"
        >
          <input
            ref={searchInputRef}
            aria-label="Document name"
            placeholder="Search documents…"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={onSearchKeyDown}
            className="min-w-0 flex-1 bg-transparent py-1.5 font-sans text-xs text-paper placeholder:text-muted focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-(--rk-focus)"
          />
          <IconButton
            label="Close document search"
            onClick={closeSearch}
            className="vr-focus flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:text-paper"
          >
            <X size={12} />
          </IconButton>
        </div>
      )}

      {searchFolder !== null ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden pt-1">
          <div className="flex min-w-0 items-center gap-2 px-3">
            <button
              ref={backButtonRef}
              type="button"
              onClick={leaveSearch}
              className="vr-press vr-focus flex h-7 shrink-0 items-center gap-1 rounded px-1 font-sans text-xs text-muted hover:bg-ink/40 hover:text-paper"
            >
              <ArrowLeft size={14} aria-hidden />
              Back
            </button>
            <span className="min-w-0 truncate font-sans text-xs text-paper" title={searchFolder}>
              {pathBase(searchFolder)}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <FolderSearchPanel
              key={searchFolder}
              folderPath={searchFolder}
              onOpenMatch={openSearchMatch}
            />
          </div>
        </div>
      ) : (
        <ExplorerSections
          searchQuery={searchQuery}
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
          onSearchDir={(path) => onSearchFolder(path)}
        />
      )}

      {/* Footer — wordmark on the left, settings + appearance as icon buttons on the right. */}
      <div className="relative flex items-center justify-between border-t border-line px-3 py-2">
        <span className="flex min-w-0 items-center gap-2">
          <SidebarAppIcon />
          <span
            data-vr-sidebar-footer-brand
            className="min-w-0 overflow-hidden px-1 text-xl leading-none text-paper"
          >
            <Wordmark />
          </span>
        </span>
        <div className="flex items-center gap-1">
          <IconButton
            label="Settings"
            onClick={onOpenSettings}
            data-vr-tooltip="Settings"
            data-vr-tooltip-side="top"
            className="vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
          >
            <Gear size={14} weight="regular" />
          </IconButton>
          <IconButton
            ref={themeButtonRef}
            label="Theme"
            onClick={() => setAppearanceOpen((o) => !o)}
            aria-haspopup="dialog"
            aria-expanded={appearanceOpen}
            data-vr-tooltip="Theme"
            data-vr-tooltip-side="top"
            className="vr-icon-tooltip vr-press vr-focus flex h-8 w-8 items-center justify-center rounded text-muted hover:bg-ink/40 hover:text-paper"
          >
            <Palette size={14} weight="regular" />
          </IconButton>
        </div>
        {appearanceOpen && themeButtonRef.current && (
          <AppearanceMenu
            anchor={themeButtonRef.current}
            onClose={() => setAppearanceOpen(() => false)}
            onMore={onOpenSettings}
          />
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
        onKeyDown={(event) => resizeSidebarFromKey(event, startWidthResize)}
        className="absolute bottom-0 right-0 top-0 z-30 w-2 translate-x-1 cursor-col-resize"
        title="Resize sidebar"
      />
    </aside>
  );
}
