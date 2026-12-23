import { ShortcutHelp as ShellShortcutHelp } from "@rightkit/react-shell/react";
import { useShortcutHelpModel, type ShortcutHelpGroup } from "@rightkit/document-workspace";

// Single source of truth for the discoverable shortcuts. Mirrors useGlobalShortcuts + the source
// editor keymap so the overlay can't silently drift from the real bindings.
const GROUPS: ShortcutHelpGroup[] = [
  {
    title: "Files & tabs",
    items: [
      ["Ctrl N", "New text document"],
      ["Ctrl T", "New tab"],
      ["Ctrl O", "Open file…"],
      ["Ctrl W", "Close tab"],
      ["Ctrl Shift T", "Reopen closed tab"],
      ["Ctrl Tab", "Next tab"],
      ["Ctrl Shift Tab", "Previous tab"],
      ["Ctrl 1–9", "Jump to tab (9 = last)"],
      ["Ctrl Shift A", "Show all tabs"],
      ["Ctrl E", "Edit, or finish editing"],
      ["Ctrl \\", "Toggle sidebar"],
    ],
  },
  {
    title: "Edit & save",
    items: [
      ["Ctrl S", "Save"],
      ["Ctrl Shift S", "Save as…"],
      ["Ctrl P", "Print"],
      ["Ctrl F", "Find"],
      ["F3", "Find next"],
      ["Shift F3", "Find previous"],
      ["Ctrl H", "Replace"],
      ["Alt Z", "Toggle word wrap"],
    ],
  },
  {
    title: "View",
    items: [
      ["Ctrl 0", "Reset font size"],
      ["Ctrl Scroll", "Zoom document"],
      ["Ctrl Shift F", "Distraction-free reading"],
      ["Ctrl Shift P", "Command palette"],
      ["?", "This help"],
      ["Esc", "Close find / dialog / help"],
    ],
  },
  {
    title: "Inspect",
    items: [
      // Authored as Ctrl+Alt+I so it renders as ⌘ ⌥ I on macOS — the chord every Mac browser uses.
      // The handler also accepts Ctrl+Shift+I (the Windows/Linux convention). Preview frames own
      // both inspect paths; the host app surrounding shell always consumes them without opening.
      ["Ctrl Alt I", "Open HTML devtools"],
      ["F12", "Open HTML devtools"],
    ],
  },
];

const SLOTS = {
  root: "vr-pop relative max-h-full w-full max-w-2xl overflow-auto rounded-xl border border-line bg-panel p-5 shadow-2xl",
  title: "font-serif text-lg font-semibold text-paper",
  grid: "grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2",
  section:
    "[&_h3]:mb-2 [&_h3]:font-sans [&_h3]:text-chrome-xs [&_h3]:uppercase [&_h3]:tracking-[0.2em] [&_h3]:text-muted-2 [&_ul]:space-y-1.5",
  item: "gap-3 text-sm text-paper/85 [&>span:first-child]:min-w-0 [&>span:first-child]:truncate",
  keys: "shrink-0 gap-1 [&_.rightkit-kbd-chord]:gap-1 [&_kbd]:rounded [&_kbd]:border [&_kbd]:border-line [&_kbd]:bg-ink/60 [&_kbd]:px-1.5 [&_kbd]:py-0.5 [&_kbd]:font-mono [&_kbd]:text-chrome-xs [&_kbd]:leading-none [&_kbd]:text-paper",
};

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const { registry, host } = useShortcutHelpModel(GROUPS, "Keyboard shortcuts");
  return (
    <div ref={host} className="contents">
      <ShellShortcutHelp registry={registry} onClose={onClose} title="Keyboard shortcuts" slots={SLOTS} />
    </div>
  );
}
