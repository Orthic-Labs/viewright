import { useCallback, useState } from "react";
import {
  clearRecent,
  listRecent,
  togglePin as dbTogglePin,
  isPinnedPath,
  type FileEntry,
  type OpenFileEntry,
} from "../state/library";
import { baseName, formatFromPath, isUntitled, type LoadedDocument } from "../documents/types";
import { isWebTabKey } from "../documents/web/webUrl";

/**
 * Recents + pinned-files library state. Owns the recents list and the set of pinned paths, the
 * refresh against the DB, pin toggling, and syncing a single path's pinned flag (used right after
 * opening a file). Extracted from App so the shell isn't carrying library plumbing inline.
 */
export function useLibrary(openDocs: LoadedDocument[]) {
  const [recents, setRecents] = useState<FileEntry[]>([]);
  const [pinnedPaths, setPinnedPaths] = useState<Set<string>>(() => new Set());

  const refreshLibrary = useCallback(async () => {
    setRecents(await listRecent());
  }, []);

  const setPinned = useCallback((path: string, pinned: boolean) => {
    setPinnedPaths((prev) => {
      if (prev.has(path) === pinned) return prev;
      const next = new Set(prev);
      if (pinned) next.add(path);
      else next.delete(path);
      return next;
    });
  }, []);

  /** Reflect the DB's pinned state for one path into local state (called after open). */
  const syncPinned = useCallback(
    async (path: string) => {
      setPinned(path, await isPinnedPath(path));
    },
    [setPinned],
  );

  const onTogglePin = useCallback(
    async (path: string) => {
      if (isUntitled(path) || isWebTabKey(path)) return; // can't pin an unsaved/virtual doc
      const doc = openDocs.find((d) => d.path === path);
      const entry: OpenFileEntry = {
        path,
        displayName: baseName(path),
        format: doc?.format ?? formatFromPath(path),
      };
      const pinnedNow = await dbTogglePin(entry);
      setPinned(path, pinnedNow);
      await refreshLibrary();
    },
    [openDocs, refreshLibrary, setPinned],
  );

  const onClearRecents = useCallback(async () => {
    await clearRecent();
    setRecents([]);
  }, []);

  return { recents, pinnedPaths, refreshLibrary, syncPinned, onTogglePin, onClearRecents };
}
