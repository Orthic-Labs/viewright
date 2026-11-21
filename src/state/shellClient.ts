import { createShell, tauriTransport, type Shell } from "@rightkit/tauri-shell";

let shell: Shell | null = null;
/** The one `@rightkit/tauri-shell` client (menu state, window actions, recovery). Native webview only. */
export function getShell(): Shell {
  shell ??= createShell({
    ...tauriTransport(),
    async listen<T>(event: string, handler: (payload: T) => void) {
      // Tauri's listener cleanup releases both the renderer callback & native subscription.
      const { listen } = await import("@tauri-apps/api/event");
      return listen<T>(event, ({ payload }) => handler(payload));
    },
  });
  return shell;
}
