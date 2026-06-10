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
