import { getCurrentWindow } from "@tauri-apps/api/window";
import { getShell } from "../state/tauriBridge";

// The window controls go through the shell's `rk_shell_window` command (granted as
// `allow-rk-shell-window`), not the `core:window:allow-*` grants (bogusyogi/viewright#390).

/** Titlebar button actions. */
export const windowControls = {
  minimize: () => getShell().window.minimize(),
  toggleMaximize: () => getShell().window.toggleMaximize(),
  close: () => getShell().window.close(),
};

/** The shell's `fullscreen` action only toggles, so read the state (a read-only window getter) and toggle only when the window is fullscreen. */
export async function exitFullscreen(): Promise<void> {
  if (await getCurrentWindow().isFullscreen()) await getShell().window.do("fullscreen");
}
