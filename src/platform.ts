/** True when the app is running on macOS. Drives window-chrome conventions: macOS uses native
 *  traffic-light controls + an overlay title bar (configured in tauri.macos.conf.json), while Windows
 *  draws its own minimize/maximize/close buttons (the window is borderless there). WKWebView reports
 *  "MacIntel" even on Apple Silicon, so the legacy navigator.platform check is reliable; the modern
 *  userAgentData.platform is preferred when present. */
function qaPlatformOverride(): string {
  if (typeof window === "undefined") return "";
  if (!import.meta.env.DEV && import.meta.env.VITE_VIEWRIGHT_BROWSER_QA !== "1") return "";
  return new URLSearchParams(window.location.search).get("qaPlatform")?.toLowerCase() ?? "";
}

export function isMac(): boolean {
  const override = qaPlatformOverride();
  if (override) return override === "mac" || override === "macos";
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    "";
  return /mac/i.test(platform);
}

/** True in Windows desktop builds. Browser QA may select this branch with
 * `?qaPlatform=windows`; production web builds never honor that override. */
export function isWindows(): boolean {
  const override = qaPlatformOverride();
  if (override) return override === "windows" || override === "win";
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    "";
  return /win/i.test(platform);
}

/** Ship gate for the Windows native window material (Mica). The frontend already honours
 *  `data-vr-material="win"` — including the `?qaMaterial=win` browser-QA preview — but real
 *  Windows Tauri builds only take the transparent-webview chrome once the Rust side lands. */
export const VR_WINDOWS_MATERIAL = false;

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
