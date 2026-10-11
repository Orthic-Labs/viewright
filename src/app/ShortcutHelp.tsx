import { useRef } from "react";
import { useDismiss, useFocusTrap } from "@rightkit/platform-ui/headless";
import { isMac } from "../platform";

// Single source of truth for the discoverable shortcuts. Mirrors useGlobalShortcuts + the source
// editor keymap so the overlay can't silently drift from the real bindings.
//
// Combos are authored in Windows vocabulary and rendered per-OS (workspace rule: one chord, per-OS
// presentation). The handler itself accepts Ctrl OR Cmd everywhere, so this is purely what we SHOW
// — but showing "Ctrl" to a Mac user is still wrong, because nobody reaches for it there.
const MAC_KEYS: Record<string, string> = {
  Ctrl: "⌘",
  Alt: "⌥",
  Shift: "⇧",
  Esc: "esc",
};

function renderCombo(combo: string, mac: boolean): string {
  if (!mac) return combo;
  return combo
    .split(" ")
    .map((key) => MAC_KEYS[key] ?? key)
    .join(" ");
}

const GROUPS: { title: string; items: [string, string][] }[] = [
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
      ["Ctrl E", "Toggle sidebar"],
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
      ["Ctrl Shift E", "Toggle Read / Edit (Markup)"],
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
      // both inspect paths; ViewRight's surrounding shell always consumes them without opening.
      ["Ctrl Alt I", "Open HTML devtools"],
      ["F12", "Open HTML devtools"],
    ],
  },
];

function Keys({ combo, mac }: { combo: string; mac: boolean }) {
  const keys = renderCombo(combo, mac).split(" ");
  return (
    <span className="flex shrink-0 items-center gap-1">
      {keys.map((key, i) => (
        <kbd
          key={i}
          className="rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[10px] leading-none text-paper"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const mac = isMac();
  useFocusTrap(dialogRef, true, {
    captureOpener: "effect",
    restoreTiming: "sync",
    restoreWhen: "always",
    fromOutside: "backward",
    skipHidden: false,
    emptyList: "pass",
    focusFallback: "none",
  });
  // Escape closes at once (window capture, preventDefault, no stopPropagation, no IME guard).
  useDismiss(() => onClose(), {
    escape: true,
    outside: false,
    preventDefault: true,
    stopPropagation: false,
    imeGuard: false,
  });

  return (
    <div
      ref={dialogRef}
      className="no-print fixed inset-0 z-[90] flex items-center justify-center bg-ink/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
    >
      <button
        type="button"
        aria-label="Close keyboard shortcuts"
        className="absolute inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="vr-pop relative max-h-full w-full max-w-2xl overflow-auto rounded-xl border border-line bg-panel p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-lg font-semibold text-paper">Keyboard shortcuts</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            className="vr-press vr-focus flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-panel-2 hover:text-paper"
          >
            ✕
          </button>
        </div>
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          {GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="mb-2 font-sans text-[10px] uppercase tracking-[0.2em] text-muted-2">
                {group.title}
              </h3>
              <ul className="space-y-1.5">
                {group.items.map(([combo, label]) => (
                  <li
                    key={combo}
                    className="flex items-center justify-between gap-3 text-sm text-paper/85"
                  >
                    <span className="min-w-0 truncate">{label}</span>
                    <Keys combo={combo} mac={mac} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
