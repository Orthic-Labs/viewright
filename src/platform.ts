/** True when the app is running on macOS. Drives window-chrome conventions: macOS uses native
 *  traffic-light controls + an overlay title bar (configured in tauri.macos.conf.json), while Windows
 *  draws its own minimize/maximize/close buttons (the window is borderless there). WKWebView reports
 *  "MacIntel" even on Apple Silicon, so the legacy navigator.platform check is reliable; the modern
 *  userAgentData.platform is preferred when present. */
export function isMac(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    "";
  return /mac/i.test(platform);
}

const MAC_SHORTCUT_KEYS: Record<string, string> = {
  Ctrl: "⌘",
  Control: "⌘",
  Alt: "⌥",
  Shift: "⇧",
  Esc: "esc",
};

/** Render a shortcut in the vocabulary of the current platform. */
export function formatShortcut(shortcut: string): string {
  if (!isMac()) return shortcut;
  return shortcut.replace(
    /\bCtrl\b|\bControl\b|\bAlt\b|\bShift\b|\bEsc\b/g,
    (key) => MAC_SHORTCUT_KEYS[key] ?? key,
  );
}
