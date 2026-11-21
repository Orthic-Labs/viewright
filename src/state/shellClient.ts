import { createShell, tauriTransport, type Shell, type ShellTransport } from "@rightkit/tauri-shell";

let shell: Shell | null = null;
export function nativeShellTransport(): ShellTransport {
  return {
    ...tauriTransport(),
    async listen<T>(event: string, handler: (payload: T) => void) {
      // Tauri's listener cleanup releases both the renderer callback & native subscription.
      const { listen } = await import("@tauri-apps/api/event");
      return listen<T>(event, ({ payload }) => handler(payload));
    },
  };
}

/** Shared native client for menu state, window actions & recovery. */
export function getShell(): Shell {
  shell ??= createShell(nativeShellTransport());
  return shell;
}
