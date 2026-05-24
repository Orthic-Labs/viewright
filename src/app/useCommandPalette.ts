import { useMemo } from "react";
import type { PaletteItem } from "./CommandPalette";
import { capabilitiesFor } from "../documents/capabilities";
import { displayTitle, type LoadedDocument, type ViewMode } from "../documents/types";
import { THEMES } from "../settings/themes";
import type { FileEntry } from "../state/library";
import type { Settings } from "../settings/settings";

interface PaletteDeps {
  openDocs: LoadedDocument[];
  recents: FileEntry[];
  active: LoadedDocument | null;
  activeEditable: boolean;
  titleFor: (doc: LoadedDocument) => string;
  activate: (path: string) => void | Promise<void>;
  openRecent: (entry: FileEntry) => void | Promise<unknown>;
  newDocument: () => void;
  onOpenDialog: () => void | Promise<void>;
  onOpenUrl: () => void;
  onSave: (doc: LoadedDocument) => void | Promise<unknown>;
  onSaveAs: (doc: LoadedDocument) => void | Promise<unknown>;
  onPrint: (doc: LoadedDocument | null) => void;
  onChangeView: (next: ViewMode) => void | Promise<void>;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  openSettings: () => void;
}

/**
 * Command-palette entries: open tabs + recents + context-aware commands. Routes through the
 * existing document handlers — the palette is just a uniform, cross-format way to reach them.
 * Format-specific commands (save/print/view) gate on `capabilitiesFor`, not ad-hoc format checks.
 */
export function useCommandPalette(d: PaletteDeps): PaletteItem[] {
  const { openDocs, recents, active, activeEditable, titleFor, activate, openRecent, newDocument, onOpenDialog, onOpenUrl, onSave, onSaveAs, onPrint, onChangeView, settings, update, openSettings } = d;
  return useMemo<PaletteItem[]>(() => {
    const tabItems: PaletteItem[] = openDocs.map((doc) => ({ id: `tab:${doc.path}`, label: titleFor(doc), hint: "open tab", run: () => void activate(doc.path) }));
    const recentItems: PaletteItem[] = recents.map((r) => ({ id: `recent:${r.path}`, label: displayTitle(r.displayName), hint: "recent", run: () => void openRecent(r) }));
    const cmds: PaletteItem[] = [
      { id: "cmd:new", label: "New text document", hint: "Ctrl+N", run: newDocument },
      { id: "cmd:open", label: "Open file…", hint: "Ctrl+O", run: () => void onOpenDialog() },
      { id: "cmd:open-url", label: "Open URL…", hint: "localhost", run: onOpenUrl },
      { id: "cmd:settings", label: "Settings", run: openSettings },
      { id: "cmd:contrast", label: `Contrast: ${settings.contrast === "high" ? "Normal" : "High"}`, hint: "appearance", run: () => update({ contrast: settings.contrast === "high" ? "normal" : "high" }) },
      { id: "cmd:wrap", label: `Word wrap: ${settings.wordWrap ? "Off" : "On"}`, hint: "appearance", run: () => update({ wordWrap: !settings.wordWrap }) },
      ...THEMES.map((t) => ({ id: `cmd:theme-${t.id}`, label: `Theme: ${t.name}`, hint: "theme", run: () => update({ themeId: t.id }) })),
    ];
    if (active) {
      if (activeEditable) {
        cmds.push({ id: "cmd:save", label: "Save", hint: "Ctrl+S", run: () => void onSave(active) });
        cmds.push({ id: "cmd:saveas", label: "Save As…", hint: "Ctrl+Shift+S", run: () => void onSaveAs(active) });
      }
      const c = capabilitiesFor(active.format);
      if (c.canPrintInApp) cmds.push({ id: "cmd:print", label: "Print", hint: "Ctrl+P", run: () => onPrint(active) });
      if (c.canSwitchView) {
        cmds.push({ id: "cmd:view-rendered", label: "View: Rendered", run: () => void onChangeView("preview") });
        cmds.push({ id: "cmd:view-source", label: "View: Source", run: () => void onChangeView("source") });
      }
    }
    return [...tabItems, ...recentItems, ...cmds];
  }, [openDocs, recents, active, activeEditable, titleFor, activate, openRecent, newDocument, onOpenDialog, onOpenUrl, onSave, onSaveAs, onPrint, onChangeView, settings, update, openSettings]);
}
