import { useMemo } from "react";
import type { PaletteItem } from "./CommandPalette";
import { capabilitiesFor } from "../documents/capabilities";
import { displayTitle, type LoadedDocument, type ViewMode } from "../documents/types";
import { BASE_THEME_IDS, themeById } from "../settings/themes";
import type { FileEntry } from "../state/library";
import type { Settings } from "../settings/settings";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import { formatShortcut } from "../platform";

interface PaletteDeps {
  openDocs: LoadedDocument[];
  recents: FileEntry[];
  active: LoadedDocument | null;
  activeEditable: boolean;
  titleFor: (doc: LoadedDocument) => string;
  activate: (path: string) => void | Promise<void>;
  openRecent: (entry: FileEntry) => undefined | Promise<unknown>;
  newDocument: () => void;
  onOpenDialog: () => void | Promise<void>;
  onOpenUrl: () => void;
  onSave: (doc: LoadedDocument) => undefined | Promise<unknown>;
  onSaveAs: (doc: LoadedDocument) => undefined | Promise<unknown>;
  onPrint: (doc: LoadedDocument | null) => void;
  docxMenu: DocxMenuApi | null;
  onChangeView: (next: ViewMode) => void | Promise<void>;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  openSettings: () => void;
  reopenClosed: () => void;
  showHelp: () => void;
  /** Copy the active document's text (text-like formats only); null/undefined hides the command. */
  copyContents: (() => void) | null;
  /** Export the active Markdown doc to HTML / plain text; null hides the commands. */
  exportMarkdown: ((target: "html" | "txt") => void) | null;
  /** Copy the active Markdown's RENDERED output to the clipboard (rich HTML + text); null hides it. */
  copyRendered: (() => void) | null;
  /** Duplicate the active text doc into a new unsaved draft; null hides the command. */
  duplicate: (() => void) | null;
}

/**
 * Command-palette entries: open tabs + recents + context-aware commands. Routes through the
 * existing document handlers — the palette is just a uniform, cross-format way to reach them.
 * Format-specific commands (save/print/view) gate on `capabilitiesFor`, not ad-hoc format checks.
 */
export function useCommandPalette(d: PaletteDeps): PaletteItem[] {
  const {
    openDocs,
    recents,
    active,
    activeEditable,
    titleFor,
    activate,
    openRecent,
    newDocument,
    onOpenDialog,
    onOpenUrl,
    onSave,
    onSaveAs,
    onPrint,
    docxMenu,
    onChangeView,
    settings,
    update,
    openSettings,
    reopenClosed,
    showHelp,
    copyContents,
    exportMarkdown,
    copyRendered,
    duplicate,
  } = d;
  return useMemo<PaletteItem[]>(() => {
    const tabItems: PaletteItem[] = openDocs.map((doc) => ({
      id: `tab:${doc.path}`,
      label: titleFor(doc),
      hint: "open tab",
      run: () => void activate(doc.path),
    }));
    const recentItems: PaletteItem[] = recents.map((r) => ({
      id: `recent:${r.token}`,
      label: displayTitle(r.displayName),
      hint: "recent",
      run: () => void openRecent(r),
    }));
    const cmds: PaletteItem[] = [
      {
        id: "cmd:new",
        label: "New text document",
        hint: formatShortcut("Ctrl+N"),
        run: newDocument,
      },
      {
        id: "cmd:open",
        label: "Open file…",
        hint: formatShortcut("Ctrl+O"),
        run: () => void onOpenDialog(),
      },
      { id: "cmd:open-url", label: "Open URL…", hint: "web", run: onOpenUrl },
      {
        id: "cmd:reopen",
        label: "Reopen closed tab",
        hint: formatShortcut("Ctrl+Shift+T"),
        run: reopenClosed,
      },
      { id: "cmd:settings", label: "Settings", run: openSettings },
      { id: "cmd:shortcuts", label: "Keyboard shortcuts", hint: "?", run: showHelp },
      {
        id: "cmd:contrast",
        label: `Contrast: ${settings.contrast === "high" ? "Normal" : "High"}`,
        hint: "typography",
        run: () => update({ contrast: settings.contrast === "high" ? "normal" : "high" }),
      },
      {
        id: "cmd:wrap",
        label: `Word wrap: ${settings.wordWrap ? "Off" : "On"}`,
        hint: "editor",
        run: () => update({ wordWrap: !settings.wordWrap }),
      },
      ...BASE_THEME_IDS.map((id) => {
        const theme = themeById(id);
        return {
          id: `cmd:theme-${id}`,
          label: `Theme: ${theme.name}`,
          hint: "theme",
          run: () => update({ themeId: id }),
        };
      }),
    ];
    if (active) {
      const c = capabilitiesFor(active.format);
      if (copyContents)
        cmds.push({
          id: "cmd:copy-contents",
          label: "Copy document contents",
          hint: "clipboard",
          run: copyContents,
        });
      if (copyRendered)
        cmds.push({
          id: "cmd:copy-rendered",
          label: "Copy rendered Markdown (for sharing)",
          hint: "clipboard",
          run: copyRendered,
        });
      if (duplicate)
        cmds.push({
          id: "cmd:duplicate",
          label: "Duplicate as draft",
          hint: "new copy",
          run: duplicate,
        });
      if (exportMarkdown) {
        cmds.push({
          id: "cmd:export-html",
          label: "Export as HTML…",
          hint: "markdown",
          run: () => exportMarkdown("html"),
        });
        cmds.push({
          id: "cmd:export-txt",
          label: "Export as plain text…",
          hint: "markdown",
          run: () => exportMarkdown("txt"),
        });
      }
      if (activeEditable) {
        cmds.push({
          id: "cmd:save",
          label: "Save",
          hint: formatShortcut("Ctrl+S"),
          run: () => (active.format === "docx" ? void docxMenu?.save() : void onSave(active)),
        });
      }
      if (c.canSaveAs) {
        cmds.push({
          id: "cmd:saveas",
          label: "Save As…",
          hint: formatShortcut("Ctrl+Shift+S"),
          run: () => void onSaveAs(active),
        });
      }
      if (c.canPrintInApp)
        cmds.push({
          id: "cmd:print",
          label: "Print",
          hint: formatShortcut("Ctrl+P"),
          run: () => onPrint(active),
        });
      else if (active.format === "docx")
        cmds.push({
          id: "cmd:print",
          label: "Print",
          hint: formatShortcut("Ctrl+P"),
          run: () => void docxMenu?.print(),
        });
      if (c.canSwitchView) {
        if (active.format === "html") {
          cmds.push({
            id: "cmd:view-interactive",
            label: "View: Interactive",
            run: () => void onChangeView("interactive"),
          });
          cmds.push({
            id: "cmd:view-safe",
            label: "View: Safe",
            run: () => void onChangeView("preview"),
          });
        } else {
          cmds.push({
            id: "cmd:view-preview",
            label: "View: Preview",
            run: () => void onChangeView("preview"),
          });
          cmds.push({
            id: "cmd:view-source",
            label: "View: Source",
            run: () => void onChangeView("source"),
          });
        }
      }
    }
    return [...tabItems, ...recentItems, ...cmds];
  }, [
    openDocs,
    recents,
    active,
    activeEditable,
    titleFor,
    activate,
    openRecent,
    newDocument,
    onOpenDialog,
    onOpenUrl,
    onSave,
    onSaveAs,
    onPrint,
    docxMenu,
    onChangeView,
    settings,
    update,
    openSettings,
    reopenClosed,
    showHelp,
    copyContents,
    exportMarkdown,
    duplicate,
    copyRendered,
  ]);
}
