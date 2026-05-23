import { baseName, formatFromPath, type DocFormat, type LoadedDocument, type ViewMode, type ViewMeta } from "../documents/types";
import { inTauri } from "./bridge";

export interface FileEntry {
  /** Opaque backend token for a known file. This is not a filesystem path. */
  path: string;
  displayName: string;
  format: DocFormat;
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

interface RawEntry {
  path: string;
  display_name: string;
  format: DocFormat;
}

function map(rows: RawEntry[]): FileEntry[] {
  return rows.map((r) => ({ path: r.path, displayName: r.display_name, format: r.format }));
}

export async function listPinned(): Promise<FileEntry[]> {
  if (!inTauri()) return [];
  return map(await invoke<RawEntry[]>("list_pinned"));
}

export async function listRecent(): Promise<FileEntry[]> {
  if (!inTauri()) return [];
  return map(await invoke<RawEntry[]>("list_recent", { limit: 20 }));
}

export async function togglePin(entry: FileEntry): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke("toggle_pin", {
    path: entry.path,
    displayName: entry.displayName,
    format: entry.format,
  });
}

export async function isPinnedPath(path: string): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke<boolean>("is_pinned_path", { path });
}

export async function recordRecent(doc: LoadedDocument): Promise<void> {
  if (!inTauri()) return;
  await invoke("record_recent", {
    path: doc.path,
    displayName: baseName(doc.path),
    format: formatFromPath(doc.path),
  });
}

export async function saveViewState(path: string, lastView: ViewMode, viewMeta?: ViewMeta): Promise<void> {
  if (!inTauri()) return;
  await invoke("save_view_state", { path, lastView, lastScrollPos: 0, viewMeta: viewMeta ? JSON.stringify(viewMeta) : null });
}
