import { useCallback, useEffect, useRef, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { DocumentRouter } from "../documents/DocumentRouter";
import type { ViewMode } from "../documents/types";
import { openFileDialog, readDocument, watchFile, onDragDropFile, onAppEvent } from "../state/bridge";
import {
  listPinned,
  listRecent,
  togglePin,
  recordRecent,
  saveViewState,
  type FileEntry,
} from "../state/library";
import type { LoadedDocument } from "../documents/types";

export function App() {
  const [doc, setDoc] = useState<LoadedDocument | null>(null);
  const [view, setView] = useState<ViewMode>("preview");
  const [pinned, setPinned] = useState<FileEntry[]>([]);
  const [recent, setRecent] = useState<FileEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refreshLibrary = useCallback(async () => {
    setPinned(await listPinned());
    setRecent(await listRecent());
  }, []);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  const open = useCallback(
    async (path: string) => {
      setError(null);
      try {
        const loaded = await readDocument(path);
        setDoc(loaded);
        setView(loaded.lastView ?? "preview");
        await recordRecent(loaded);
        await watchFile(path);
        await refreshLibrary();
      } catch (e) {
        setError(String(e));
      }
    },
    [refreshLibrary],
  );

  const onOpenDialog = useCallback(async () => {
    const path = await openFileDialog();
    if (path) await open(path);
  }, [open]);

  // Keep the open path in a ref so the on-disk watcher can reload without re-subscribing.
  const openPath = useRef<string | null>(null);
  useEffect(() => {
    openPath.current = doc?.path ?? null;
  }, [doc]);

  useEffect(() => {
    const uns: Array<() => void> = [];
    void onDragDropFile((path) => void open(path)).then((u) => uns.push(u));
    void onAppEvent("open-file", (path) => void open(path)).then((u) => uns.push(u));
    void onAppEvent("file-changed", (path) => {
      if (path === openPath.current) void open(path);
    }).then((u) => uns.push(u));
    return () => uns.forEach((u) => u());
  }, [open]);

  const onPin = useCallback(
    async (entry: FileEntry) => {
      await togglePin(entry);
      await refreshLibrary();
    },
    [refreshLibrary],
  );

  const onChangeView = useCallback(
    async (next: ViewMode) => {
      setView(next);
      if (doc) await saveViewState(doc.path, next, 0);
    },
    [doc],
  );

  return (
    <div className="flex h-full w-full bg-ink text-paper">
      <Sidebar
        pinned={pinned}
        recent={recent}
        activePath={doc?.path ?? null}
        onOpen={open}
        onPin={onPin}
        onOpenDialog={onOpenDialog}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <Toolbar doc={doc} view={view} onChangeView={onChangeView} onOpenDialog={onOpenDialog} />
        <div className="min-h-0 flex-1 overflow-auto">
          {error && <div className="m-4 rounded border border-copper/40 p-3 font-mono text-sm text-copper-hi">{error}</div>}
          {!doc && !error && <EmptyState onOpenDialog={onOpenDialog} />}
          {doc && <DocumentRouter doc={doc} view={view} />}
        </div>
      </main>
    </div>
  );
}

function EmptyState({ onOpenDialog }: { onOpenDialog: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 text-muted">
      <p className="font-serif text-2xl">Open a document to read.</p>
      <button
        onClick={onOpenDialog}
        className="rounded border border-line px-4 py-2 font-mono text-sm hover:border-copper hover:text-copper-hi"
      >
        Open file…
      </button>
      <p className="font-mono text-xs text-muted-2">or drag a .md / .txt / .pdf onto the window</p>
    </div>
  );
}
