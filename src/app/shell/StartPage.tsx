// Wave 3 Start page — replaces the old centered action-tile stack. Centred app name, one-line
// promise built only from FEATURES-backed formats, the four entry actions as pills, then a
// "Recent" grid of file cards. All data is real: recents come from the library DB and open through
// the existing recent-open path; the parent folder is derived from the recents token, which the
// backend maps from the file path (see mapFileEntry in src/state/library.ts).
import type { CSSProperties, ReactNode } from "react";
import { ClipboardText } from "@phosphor-icons/react/dist/icons/ClipboardText";
import { FolderOpen } from "@phosphor-icons/react/dist/icons/FolderOpen";
import { GlobeSimple } from "@phosphor-icons/react/dist/icons/GlobeSimple";
import { NotePencil } from "@phosphor-icons/react/dist/icons/NotePencil";
import { FileTypeIcon } from "../../documents/FileTypeIcon";
import type { FileEntry } from "../../state/library";
import { formatShortcut, isMac } from "../../platform";
import { pathBase, pathFolder } from "../sidebar/SidebarPathUtils";

export function StartPage({
  onNew,
  onOpenDialog,
  onOpenUrl,
  onOpenClipboard,
  recents,
  onOpenRecent,
}: {
  onNew: () => void;
  onOpenDialog: () => void;
  onOpenUrl: () => void;
  onOpenClipboard: () => void;
  recents?: FileEntry[];
  onOpenRecent?: (entry: FileEntry) => void;
}) {
  return (
    <div className="flex min-h-full w-full flex-col items-center justify-center gap-9 px-6 py-10 text-center">
      <section className="vr-rise flex flex-col items-center">
        <h1 className="font-sans text-[30px] font-semibold leading-tight tracking-[-0.02em] text-paper">
          ViewRight
        </h1>
        <p className="mt-2 max-w-[440px] text-balance font-sans text-sm leading-relaxed text-muted">
          Open Markdown, text, HTML, Word documents, images and PDFs. Files stay on this computer.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <StartAction
            primary
            label="Open…"
            hint="Ctrl+O"
            onClick={onOpenDialog}
            icon={<FolderOpen size={15} weight="regular" aria-hidden />}
          />
          <StartAction
            label="New document"
            hint="Ctrl+N"
            // Bare call — passing the click event through would land it in the format arg.
            onClick={() => onNew()}
            icon={<NotePencil size={15} weight="regular" aria-hidden />}
          />
          <StartAction
            label="Paste"
            hint="Ctrl+Shift+V"
            onClick={onOpenClipboard}
            icon={<ClipboardText size={15} weight="regular" aria-hidden />}
          />
          <StartAction
            label="Open URL…"
            onClick={onOpenUrl}
            icon={<GlobeSimple size={15} weight="regular" aria-hidden />}
          />
        </div>
      </section>
      <section
        className="vr-rise w-full max-w-[640px] rounded-2xl border border-dashed border-line p-5"
        style={{ "--rise-delay": "90ms" } as CSSProperties}
      >
        <div className="mb-4 flex items-baseline justify-between gap-3 px-1 text-left">
          <h2 className="font-sans text-[13px] font-semibold text-paper">Recent</h2>
          <span className="font-sans text-xs text-muted-2">Drop files anywhere to open them</span>
        </div>
        {recents && recents.length > 0 && onOpenRecent ? (
          <ul className="grid justify-center gap-3 [grid-template-columns:repeat(auto-fill,92px)]">
            {recents.slice(0, 8).map((entry) => (
              <li key={entry.token}>
                <RecentTile entry={entry} onOpen={() => onOpenRecent(entry)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-center font-sans text-xs text-muted-2">
            Recently opened files appear here.
          </p>
        )}
      </section>
    </div>
  );
}

// aria-keyshortcuts wants UI Events key names — "Ctrl" isn't one, and the actual modifier on
// macOS is Meta (the same mapping formatShortcut renders as ⌘).
function keyShortcutsAttr(hint: string): string {
  return hint
    .split("+")
    .map((part) => {
      const key = part.trim();
      if (key === "Ctrl" || key === "Control") return isMac() ? "Meta" : "Control";
      return key;
    })
    .join("+");
}

function StartAction({
  icon,
  label,
  hint,
  onClick,
  primary = false,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint ? `${label} (${formatShortcut(hint)})` : label}
      aria-keyshortcuts={hint ? keyShortcutsAttr(hint) : undefined}
      className={`vr-press vr-focus flex h-[34px] items-center gap-1.5 rounded-full border px-4 font-sans text-[13px] font-medium ${
        primary
          ? "border-copper/40 bg-copper/15 text-copper-hi hover:bg-copper/25"
          : "border-line bg-panel text-paper hover:border-muted-2 hover:bg-panel-2"
      }`}
    >
      {icon}
      {label}
      {hint ? (
        <kbd aria-hidden className="ml-1 font-mono text-[10px] opacity-60">
          {formatShortcut(hint)}
        </kbd>
      ) : null}
    </button>
  );
}

// 92×118 recent card: the format tile on top, file name, then the parent folder in the mono accent
// face. The folder is display-only — derived from the token (the recents backend maps token←path).
function RecentTile({ entry, onOpen }: { entry: FileEntry; onOpen: () => void }) {
  // Parent folder NAME for the tile; the full path stays on the button's title tooltip.
  const folder = pathBase(pathFolder(entry.token)) || pathFolder(entry.token);
  return (
    <button
      type="button"
      onClick={onOpen}
      title={entry.token}
      aria-label={`Open ${entry.displayName}`}
      className="vr-press vr-focus flex h-[118px] w-[92px] flex-col items-center rounded-xl border border-line bg-panel px-1.5 pb-2 pt-3 text-center hover:border-muted-2 hover:bg-panel-2"
    >
      {/* The icon carries its own role="img"+label; the button's aria-label already names the file. */}
      <span aria-hidden className="flex">
        <FileTypeIcon format={entry.format} path={entry.token} size={36} />
      </span>
      <span className="mt-auto w-full truncate font-sans text-[11px] font-medium text-paper">
        {entry.displayName}
      </span>
      <span className="mt-0.5 w-full truncate font-mono text-[9px] leading-tight text-muted-2">
        {folder}
      </span>
    </button>
  );
}
