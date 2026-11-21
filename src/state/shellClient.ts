import { createShell, type Shell } from "@rightkit/tauri-shell";

let shell: Shell | null = null;
/** The one `@rightkit/tauri-shell` client (menu state, window actions, recovery). Native webview only. */
export function getShell(): Shell {
  shell ??= createShell();
  return shell;
}
