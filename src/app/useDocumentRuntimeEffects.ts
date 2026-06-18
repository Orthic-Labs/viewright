import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { docTitle, isUntitled, type LoadedDocument, type ViewMode } from "../documents/types";
import { getInitialOpenPath, inTauri, onAppEvent, grantKnownFileToken } from "../state/bridge";
import { clearSession, loadSession, saveSession } from "../state/bridge";
import { toast } from "../state/toastBus";
import { legacyDraftKey, readDraft, writeDraft } from "./documentDrafts";

interface RuntimeEffectsDeps {
  openDocs: LoadedDocument[];
  activePath: string | null;
  hydrated: MutableRefObject<boolean>;
  untitledSeq: MutableRefObject<number>;
  refreshLibrary: () => Promise<void>;
  setOpenDocs: Dispatch<SetStateAction<LoadedDocument[]>>;
  writeEdits: (updater: (prev: Record<string, string>) => Record<string, string>) => void;
  setViews: Dispatch<SetStateAction<Record<string, ViewMode>>>;
  activate: (path: string) => Promise<void>;
  open: (path: string) => Promise<void>;
  reload: (path: string) => void;
  isDirty: (doc: LoadedDocument) => boolean;
  setConfirmQuit: Dispatch<SetStateAction<boolean>>;
  restoreSession: boolean;
}

export function useDocumentRuntimeEffects({
  openDocs,
  activePath,
  hydrated,
  untitledSeq,
  refreshLibrary,
  setOpenDocs,
  writeEdits,
  setViews,
  activate,
  open,
  reload,
  isDirty,
  setConfirmQuit,
  restoreSession,
}: RuntimeEffectsDeps) {
  // Persist the open-tab session (all tabs incl. untitled, + active) so it restores on next launch.
  // Guarded until after restore — otherwise the empty initial state would wipe the saved session.
  useEffect(() => {
    if (!hydrated.current) return;
    const untitledPaths = openDocs.map((d) => d.path).filter(isUntitled);
    localStorage.setItem("vr.session.open", JSON.stringify(untitledPaths));
    localStorage.removeItem("rr.session.open");
    if (activePath && isUntitled(activePath)) {
      localStorage.setItem("vr.session.active", activePath);
      localStorage.removeItem("rr.session.active");
    } else {
      localStorage.removeItem("vr.session.active");
      localStorage.removeItem("rr.session.active");
    }
    if (!restoreSession) {
      void clearSession();
      return;
    }
    // Also persist file-backed tabs to SQLite for cross-launch restore.
    const fileTabs: Array<[string, boolean]> = openDocs
      .filter((d) => !isUntitled(d.path))
      .map((d) => [d.path, d.path === activePath]);
    void saveSession(fileTabs);
  }, [hydrated, openDocs, activePath, restoreSession]);

  // Launch: restore only never-saved buffers. Real files must re-enter through an OS-level
  // grant (dialog, drag/drop, file association, or confirmed recent).
  useEffect(() => {
    (async () => {
      const initialOpenPath = await getInitialOpenPath();
      await refreshLibrary();

      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (
          (key?.startsWith("vr.draft.") && !key.startsWith("vr.draft.untitled:")) ||
          (key?.startsWith("rr.draft.") && !key.startsWith("rr.draft.untitled:"))
        ) {
          localStorage.removeItem(key);
        }
      }

      let sessionPaths: string[] = [];
      try {
        const parsed = JSON.parse(localStorage.getItem("vr.session.open") ?? localStorage.getItem("rr.session.open") ?? "[]");
        sessionPaths = Array.isArray(parsed) ? parsed.filter(isUntitled) : [];
      } catch {
        /* ignore */
      }
      const savedActive = localStorage.getItem("vr.session.active") ?? localStorage.getItem("rr.session.active");
      const paths = [...new Set(sessionPaths)];

      for (const path of paths) {
        const draft = readDraft(path) ?? "";
        if (localStorage.getItem(legacyDraftKey(path)) != null) {
          if (draft) writeDraft(path, draft);
          localStorage.removeItem(legacyDraftKey(path));
        }
        setOpenDocs((prev) => (prev.some((x) => x.path === path) ? prev : [...prev, { path, displayName: docTitle(path), format: "txt", content: "" }]));
        writeEdits((e) => ({ ...e, [path]: draft }));
        setViews((v) => ({ ...v, [path]: "preview" }));
        const n = Number.parseInt(path.split(":")[1] ?? "0", 10);
        if (Number.isFinite(n) && n >= untitledSeq.current) untitledSeq.current = n + 1;
      }
      const toActivate = savedActive && isUntitled(savedActive) && paths.includes(savedActive) ? savedActive : paths[0];
      if (toActivate) await activate(toActivate);

      if (restoreSession) {
        // Restore file-backed tabs from the SQLite session.
        let fileMissing = 0;
        let sessionActivePath: string | null = null;
        try {
          const session = await loadSession();
          for (const [token, active] of session) {
            try {
              const restored = await grantKnownFileToken(token);
              if (!restored) { fileMissing++; continue; }
              await open(restored);
              if (active) sessionActivePath = restored;
            } catch {
              fileMissing++;
            }
          }
        } catch {
          /* session load failed — non-fatal */
        }
        if (sessionActivePath) await activate(sessionActivePath);
        if (fileMissing > 0) toast(`${fileMissing} session file(s) not found`, "info");
      }

      hydrated.current = true;
      if (initialOpenPath) await open(initialOpenPath);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activate, open, restoreSession]);

  // OS / drag-drop / watcher events.
  useEffect(() => {
    let disposed = false;
    const uns: Array<() => void> = [];
    const track = (p: Promise<() => void>) => void p.then((u) => (disposed ? u() : uns.push(u)));
    track(onAppEvent("open-file", (path) => void open(path)));
    track(onAppEvent("file-changed", (path) => reload(path)));
    // Diagnostic: surface the Rust drag-drop event stream in the devtools console so we can see
    // whether drops over the sidebar reach the webview at all.
    track(onAppEvent("drop-debug", (msg) => console.info("[viewright][dragdrop]", msg)));
    return () => {
      disposed = true;
      uns.forEach((u) => u());
    };
  }, [open, reload]);

  // Guard the window close: if any doc has unsaved changes, prompt instead of quitting — EXCEPT
  // untitled txt scratch buffers, which are auto-persisted to localStorage and restored on next
  // launch (Notepad-style), so quitting never loses them. Only file-backed / Word edits can be lost.
  useEffect(() => {
    if (!inTauri()) return;
    let unlisten: (() => void) | undefined;
    let disposed = false;
    import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
      getCurrentWindow()
        .onCloseRequested((event) => {
          // txt (both untitled and file-backed) persists edits to localStorage and restores them on
          // next launch (Notepad-style) — no data loss, so no prompt needed for any txt format.
          if (openDocs.some((d) => isDirty(d) && d.format !== "txt")) {
            event.preventDefault();
            setConfirmQuit(true);
          }
        })
        .then((u) => {
          if (disposed) u();
          else unlisten = u;
        });
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [openDocs, isDirty, setConfirmQuit]);
}
