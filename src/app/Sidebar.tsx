// The sidebar shell. Open documents moved to the titlebar tab strip — the sidebar is now a file
// explorer (Pinned / Recent / Locations). Collapsed shows a thin rail (expand, New, Recent, pinned
// files, Settings); documentEvent("toggle-sidebar") + "vr.sidebar.pinned" still drive it.
import { memo, type ReactNode } from "react";
import {
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  useSidebarModel,
  type FileEntry,
  type PinEntry,
  type SidebarMode,
} from "@rightkit/document-workspace";
import { SidebarExpandedPanel } from "./sidebar/SidebarExpandedPanel";
import { SidebarRail } from "./sidebar/SidebarRail";

export interface SidebarProps {
  activePath: string | null;
  /** Paths of documents that currently have a tab — used for "open in a tab" row styling and for
   *  activate-instead-of-open when a pinned/explorer file is already open. */
  openPaths: ReadonlySet<string>;
  recents: FileEntry[];
  /** File+dir pins (integrator keeps it current, dirs included). */
  pinnedPaths: ReadonlySet<string>;
  /** Full pin rows for the Pinned section (dirs first, as the backend returns them). */
  pinnedEntries: PinEntry[];
  /** Searches the text of every open document; null with fewer than two open. */
  onSearchOpenDocs: (() => void) | null;
  /** Focus an already-open doc's tab. */
  onActivate: (path: string) => void;
  /** Open a recents entry — same path the recents flow uses (token-based). */
  onOpenRecent: (entry: FileEntry) => Promise<unknown> | undefined;
  /** Open a broker-granted explorer path (integrator makes it open-or-activate). */
  onOpenPath: (path: string) => void;
  /** FILE pin toggle (existing app callback). */
  onTogglePin: (path: string) => void;
  /** DIRECTORY pin toggle. */
  onTogglePinDir: (path: string, label: string) => void;
  onClearRecents: () => void;
  onOpenDialog: () => void;
  onOpenUrl: () => void;
  onOpenClipboard: () => void;
  onNew: () => void;
  onOpenSettings: () => void;
  /** In-window menus (Windows/Linux File · Edit · View) shown at the left of the sidebar's
   *  titlebar row while the sidebar is open — the window's far left, like macOS traffic lights. */
  titlebarSlot?: ReactNode;
}

// Memoized: App re-renders on every keystroke (edits state), but the sidebar's inputs don't change
// on a keystroke, so it must skip that re-render instead of reconciling the whole explorer tree.
export const Sidebar = memo(SidebarImpl);

function SidebarImpl({ mode, setOpen, ...props }: SidebarProps & {
  mode: SidebarMode;
  setOpen: (next: boolean | ((previous: boolean) => boolean)) => void;
}) {
  const { sidebarWidth, startWidthResize, searchFolder, setSearchFolder } = useSidebarModel(setOpen);

  // Collapsed = the thin rail (narrow/compact windows hide the sidebar entirely).
  if (mode === "hidden") return null;
  if (mode === "rail")
    return (
      <SidebarRail {...props} setOpen={setOpen} onSearchFolder={setSearchFolder} />
    );

  return (
    <SidebarExpandedPanel
      {...props}
      sidebarWidth={sidebarWidth}
      startWidthResize={startWidthResize}
      setOpen={setOpen}
      searchFolder={searchFolder}
      onSearchFolder={setSearchFolder}
      SIDEBAR_MIN_WIDTH={SIDEBAR_MIN_WIDTH}
      SIDEBAR_MAX_WIDTH={SIDEBAR_MAX_WIDTH}
    />
  );
}
