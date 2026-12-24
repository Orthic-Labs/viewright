import { ShortcutHelp as ShellShortcutHelp } from "@rightkit/react-shell/react";
import { useShortcutHelpModel, type ShortcutHelpGroup } from "@rightkit/document-workspace";

// What the overlay lists, in ViewRight's words. The keys come from RightKit's shortcut table.
const GROUPS: ShortcutHelpGroup[] = [
  {
    title: "Files & tabs",
    items: [
      ["new", "New text document"],
      ["newTab", "New tab"],
      ["open", "Open file…"],
      ["openClipboard", "Open the clipboard"],
      ["close", "Close tab"],
      ["reopenClosed", "Reopen closed tab"],
      ["nextTab", "Next tab"],
      ["previousTab", "Previous tab"],
      ["jumpToTab", "Jump to tab (9 = last)"],
      ["tabOverview", "Show all tabs"],
      ["toggleEdit", "Edit, or finish editing"],
      ["toggleSidebar", "Toggle sidebar"],
      ["reload", "Reload from disk"],
    ],
  },
  {
    title: "Edit & save",
    items: [
      ["save", "Save"],
      ["saveAs", "Save as…"],
      ["print", "Print"],
      ["printActualSize", "Print image at actual size"],
      ["find", "Find"],
      ["findAgain", "Find (again)"],
      ["findNext", "Find next"],
      ["findPrevious", "Find previous"],
      ["replace", "Replace"],
      ["wordWrap", "Toggle word wrap"],
    ],
  },
  {
    title: "View",
    items: [
      ["resetZoom", "Reset font size"],
      ["zoomScroll", "Zoom document"],
      ["distractionFree", "Distraction-free reading"],
      ["commandPalette", "Command palette"],
      ["help", "This help"],
      ["dismiss", "Close find / dialog / help"],
    ],
  },
  {
    title: "Inspect",
    items: [
      ["devtools", "Open HTML devtools"],
      ["devtoolsKey", "Open HTML devtools"],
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
      <ShellShortcutHelp
        registry={registry}
        onClose={onClose}
        title="Keyboard shortcuts"
        slots={SLOTS}
      />
    </div>
  );
}
