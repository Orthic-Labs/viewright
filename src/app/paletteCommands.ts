import { createElement, type ComponentType } from "react";
import { PencilSimple } from "@phosphor-icons/react/dist/icons/PencilSimple";
import { ClockCounterClockwise } from "@phosphor-icons/react/dist/icons/ClockCounterClockwise";
import { FilePlus } from "@phosphor-icons/react/dist/icons/FilePlus";
import { FolderOpen } from "@phosphor-icons/react/dist/icons/FolderOpen";
import { GlobeSimple } from "@phosphor-icons/react/dist/icons/GlobeSimple";
import { ArrowClockwise } from "@phosphor-icons/react/dist/icons/ArrowClockwise";
import { Gear } from "@phosphor-icons/react/dist/icons/Gear";
import { Keyboard } from "@phosphor-icons/react/dist/icons/Keyboard";
import { CircleHalf } from "@phosphor-icons/react/dist/icons/CircleHalf";
import { TextAlignLeft } from "@phosphor-icons/react/dist/icons/TextAlignLeft";
import { Palette } from "@phosphor-icons/react/dist/icons/Palette";
import { Copy } from "@phosphor-icons/react/dist/icons/Copy";
import { ClipboardText } from "@phosphor-icons/react/dist/icons/ClipboardText";
import { Export } from "@phosphor-icons/react/dist/icons/Export";
import { FloppyDisk } from "@phosphor-icons/react/dist/icons/FloppyDisk";
import { FilePdf } from "@phosphor-icons/react/dist/icons/FilePdf";
import { Printer } from "@phosphor-icons/react/dist/icons/Printer";
import { Eye } from "@phosphor-icons/react/dist/icons/Eye";
import { Code } from "@phosphor-icons/react/dist/icons/Code";
import { themeById } from "@rightkit/document-core/settings/themes";
import {
  FileTypeIcon,
  type PaletteCommandId,
  type PaletteEntry,
  type PaletteItem,
  shortcutHint,
} from "@rightkit/document-workspace";

/** The palette's section headings, in the order they are listed. */
export const PALETTE_GROUPS = ["Documents", "Commands"] as const;
const [DOCUMENTS, COMMANDS_GROUP] = PALETTE_GROUPS;

// Decorative leading glyph for a palette row. Kept tiny + weight-regular to match the compact list.
// biome-ignore lint/suspicious/noExplicitAny: Phosphor's icon props are structurally identical here.
const ic = (I: ComponentType<any>) => createElement(I, { size: 16, weight: "regular" });

type Look = Pick<PaletteItem, "label" | "hint" | "icon" | "group">;

const command = (label: string, icon: Parameters<typeof ic>[0], hint?: string): Look => ({
  label,
  hint,
  icon: ic(icon),
  group: COMMANDS_GROUP,
});

// Words, glyph and section per command. The key order here is the order the palette lists them in.
const LOOKS: { [K in PaletteCommandId]: (entry: PaletteEntry<K>) => Look } = {
  tab: (e) => ({
    label: e.title,
    hint: "open tab",
    icon: createElement(FileTypeIcon, { format: e.format, path: e.path, size: 24 }),
    group: DOCUMENTS,
  }),
  recent: (e) => ({
    label: e.title,
    hint: "recent",
    icon: ic(ClockCounterClockwise),
    group: DOCUMENTS,
  }),
  new: () => command("New text document", FilePlus, shortcutHint("new")),
  open: () => command("Open file…", FolderOpen, shortcutHint("open")),
  "open-url": () => command("Open URL…", GlobeSimple, "web"),
  reopen: () => command("Reopen closed tab", ArrowClockwise, shortcutHint("reopenClosed")),
  settings: () => command("Settings", Gear),
  shortcuts: () => command("Keyboard shortcuts", Keyboard, shortcutHint("help")),
  contrast: (e) => command(`Contrast: ${e.high ? "Normal" : "High"}`, CircleHalf, "typography"),
  wrap: (e) => command(`Word wrap: ${e.on ? "Off" : "On"}`, TextAlignLeft, "editor"),
  theme: (e) => command(`Theme: ${themeById(e.themeId).name}`, Palette, "theme"),
  "copy-contents": () => command("Copy document contents", Copy, "clipboard"),
  "copy-rendered": () =>
    command("Copy rendered Markdown (for sharing)", ClipboardText, "clipboard"),
  "copy-as-markdown": () => command("Copy as Markdown", ClipboardText, "clipboard"),
  duplicate: () => command("Duplicate as draft", Copy, "new copy"),
  "export-html": () => command("Export as HTML…", Export, "markdown"),
  "export-txt": () => command("Export as plain text…", Export, "markdown"),
  "toggle-edit": (e) =>
    command(
      e.editing ? "Done editing" : "Edit this document",
      PencilSimple,
      shortcutHint("toggleEdit"),
    ),
  save: () => command("Save", FloppyDisk, shortcutHint("save")),
  saveas: () => command("Save As…", FloppyDisk, shortcutHint("saveAs")),
  "save-as-pdf": () => command("Save as PDF…", FilePdf),
  print: () => command("Print", Printer, shortcutHint("print")),
  "view-interactive": () => command("View: Interactive", Eye),
  "view-safe": () => command("View: Safe", Eye),
  "view-preview": () => command("View: Preview", Eye),
  "view-source": () => command("View: Source", Code),
};

const ORDER = Object.keys(LOOKS);

/** The available commands as palette rows, worded and in listing order. */
export function paletteRows(entries: readonly PaletteEntry[]): PaletteItem[] {
  // The sort is stable, so tabs, recents and themes keep the order they came in.
  return [...entries]
    .sort((a, b) => ORDER.indexOf(a.command) - ORDER.indexOf(b.command))
    .map((entry) => ({
      id: entry.key,
      run: entry.run,
      // Each command's entry goes to its own record entry; TypeScript cannot see that pairing.
      ...(LOOKS[entry.command] as (e: PaletteEntry) => Look)(entry),
    }));
}
