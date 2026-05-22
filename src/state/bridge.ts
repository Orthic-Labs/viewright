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
  return invoke<string | null>("open_file_dialog");
}

interface RawDocument {
  path: string;
  content: string;
  last_view?: LoadedDocument["lastView"];
  last_scroll_pos?: number;
}

export async function readDocument(path: string): Promise<LoadedDocument> {
  const format = formatFromPath(path);
  if (!inTauri()) {
    return { path, displayName: baseName(path), format, content: "" };
  }
  const raw = await invoke<RawDocument>("read_document", { path });
  // PDF/DOCX stream from disk via the asset protocol (granted to the broker scope on open),
  // instead of base64 over IPC. Cache-bust the URL so a reload after an on-disk change refetches.
  let assetUrl: string | undefined;
  if (format === "pdf" || format === "docx") {
    const { convertFileSrc } = await import("@tauri-apps/api/core");
    assetUrl = `${convertFileSrc(raw.path)}?t=${Date.now()}`;
  }
  return {
    path: raw.path,
    displayName: baseName(raw.path),
    format,
    content: raw.content,
    assetUrl,
    lastView: raw.last_view,
    lastScrollPos: raw.last_scroll_pos,
  };
}

export async function getInitialOpenPath(): Promise<string | null> {
  if (!inTauri()) return null;
  return invoke<string | null>("initial_open_path");
}

export async function watchFile(path: string): Promise<void> {
  if (!inTauri()) return;
  await invoke("watch_file", { path });
}

export async function writeDocument(path: string, content: string): Promise<void> {
  if (!inTauri()) throw new Error("Saving requires the desktop app.");
  await invoke("write_document", { path, content });
}

function arrayBufferToBase64(ab: ArrayBuffer): string {
  const bytes = new Uint8Array(ab);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(bin);
}

export async function writeDocumentBytes(path: string, data: ArrayBuffer): Promise<void> {
  if (!inTauri()) throw new Error("Saving requires the desktop app.");
  await invoke("write_document_base64", { path, contentBase64: arrayBufferToBase64(data) });
}

/** Open a web/mail link in the system browser (never navigate the app webview away). */
export async function openExternal(url: string): Promise<void> {
  if (!inTauri()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  await invoke("open_external", { url });
}

export async function saveFileDialog(defaultName?: string): Promise<string | null> {
  if (!inTauri()) return null;
  return invoke<string | null>("save_file_dialog", { defaultName });
}

export async function openKnownFile(token: string): Promise<string | null> {
  if (!inTauri()) return null;
  return invoke<string | null>("open_known_file", { token });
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
