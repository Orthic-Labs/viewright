import { baseName, formatFromPath, type LoadedDocument } from "../documents/types";

/** True when running inside the Tauri webview (vs. plain `vite dev` in a browser). */
function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export async function openFileDialog(): Promise<string | null> {
  if (!inTauri()) {
    console.warn("openFileDialog: not in Tauri — open a real document via `pnpm tauri dev`.");
    return null;
  }
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    filters: [{ name: "Documents", extensions: ["md", "mdx", "markdown", "txt", "pdf"] }],
  });
  return typeof selected === "string" ? selected : null;
}

interface RawDocument {
  path: string;
  content: string;
  bytes_base64?: string;
  last_view?: LoadedDocument["lastView"];
  last_scroll_pos?: number;
}

export async function readDocument(path: string): Promise<LoadedDocument> {
  const format = formatFromPath(path);
  if (!inTauri()) {
    return { path, displayName: baseName(path), format, content: "" };
  }
  const raw = await invoke<RawDocument>("read_document", { path });
  return {
    path: raw.path,
    displayName: baseName(raw.path),
    format,
    content: raw.content,
    bytesBase64: raw.bytes_base64,
    lastView: raw.last_view,
    lastScrollPos: raw.last_scroll_pos,
  };
}

export async function watchFile(path: string): Promise<void> {
  if (!inTauri()) return;
  await invoke("watch_file", { path });
}

type Unlisten = () => void;

/** Fires with a dropped file path (first of any multi-drop). No-op outside Tauri. */
export async function onDragDropFile(cb: (path: string) => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  const un = await getCurrentWebview().onDragDropEvent((e) => {
    if (e.payload.type === "drop" && e.payload.paths.length > 0) cb(e.payload.paths[0]);
  });
  return un;
}

/** Fires when another launch passes a file (single-instance) or the watched file changes on disk. */
export async function onAppEvent(event: "open-file" | "file-changed", cb: (path: string) => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen<string>(event, (e) => cb(e.payload));
  return un;
}

export { inTauri };
