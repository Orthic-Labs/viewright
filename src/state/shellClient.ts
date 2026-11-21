import { createShell, tauriTransport, type Shell, type ShellTransport } from "@rightkit/tauri-shell";

let shell: Shell | null = null;
let transport: ShellTransport | null = null;
export function nativeShellTransport(): ShellTransport {
  return transport ??= {
    ...tauriTransport(),
    async listen<T>(event: string, handler: (payload: T) => void) {
      // Tauri's listener cleanup releases both the renderer callback & native subscription.
      const { listen } = await import("@tauri-apps/api/event");
      return listen<T>(event, ({ payload }) => handler(payload));
    },
  };
}

/** Resolve IPC on first use so browser entry points can import native clients. */
export async function invoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  return nativeShellTransport().invoke<T>(command, args);
}

/** Shared native client for menu state, window actions & recovery. */
export function getShell(): Shell {
  shell ??= createShell(nativeShellTransport());
  return shell;
}
