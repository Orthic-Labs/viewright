import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  baseName,
  displayTitle,
  docTitle,
  formatFromPath,
  isUnsupportedBinary,
  isUntitled,
  untitledTitle,
  type LoadedDocument,
  type ViewMeta,
  type ViewMode,
} from "../documents/types";
import {
  isReadRightAppOrigin,
  isWebDocument,
  isWebTabKey,
  normalizeLivePreviewUrl,
  webDisplayTitle,
  webTabPath,
} from "../documents/web/webUrl";
import {
  openFileDialog,
  readDocument,
  watchFile,
  writeDocument,
  writeDocumentBytes,
  saveFileDialog,
  openKnownFile,
  onAppEvent,
  getInitialOpenPath,
  revokePath,
  fileFingerprint,
  inTauri,
  editImageExternal,
} from "../state/bridge";
import { recordRecent, type FileEntry } from "../state/library";
import type { DocumentTabs } from "./useDocumentTabs";
import {
  defaultImageSaveName,
  editableImageOutputForPath,
  type ImageSaveFunction,
  type ImageSavePayload,
} from "../documents/image/imageSave";

const draftKey = (path: string) => `rr.draft.${path}`;

// Print streams the PDF bytes from the asset URL into a same-origin blob iframe — a cross-origin
// asset.localhost frame would block contentWindow.print(). One transient load on explicit print only.
async function printPdf(assetUrl: string) {
  let objUrl: string;
  try {
    objUrl = URL.createObjectURL(await fetch(assetUrl).then((r) => r.blob()));
  } catch {
    return;
  }
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  iframe.src = objUrl;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      URL.revokeObjectURL(objUrl);
      iframe.remove();
    }, 60000);
  };
  document.body.appendChild(iframe);
}

interface ViewStateDeps {
  setViews: Dispatch<SetStateAction<Record<string, ViewMode>>>;
  viewsRef: MutableRefObject<Record<string, ViewMode>>;
  viewMetaRef: MutableRefObject<Record<string, ViewMeta>>;
}
interface LibraryDeps {
  refreshLibrary: () => Promise<void>;
  syncPinned: (path: string) => Promise<void>;
}

/**
 * The document lifecycle: open / save / save-as / print, the TXT buffer + dirty model, close/quit
 * confirmation, the external-change conflict flow, session persistence, launch restore, and the
 * OS/drag-drop/watcher wiring. Operates on the shared `tabs` state and the view-state/library
 * setters (passed in to avoid a hook-ordering cycle). Bodies are unchanged from when this lived in
 * App — just relocated behind one cohesive surface so App.tsx is a thin shell.
 */
export function useDocuments(deps: { tabs: DocumentTabs; viewState: ViewStateDeps; library: LibraryDeps }) {
  const { openDocs, setOpenDocs, activePath, setActivePath, edits, editsRef, writeEdits, docxDirty, setDocxDirty } = deps.tabs;
  const { setViews, viewsRef, viewMetaRef } = deps.viewState;
  const { refreshLibrary, syncPinned } = deps.library;

  const [error, setError] = useState<string | null>(null);
  const selfSaved = useRef<Set<string>>(new Set());
  const untitledSeq = useRef(1);
  const hydrated = useRef(false); // becomes true once the launch restore has read the saved session
  const docxSaver = useRef<(() => Promise<ArrayBuffer | null>) | null>(null);
  const imageSaver = useRef<ImageSaveFunction | null>(null);
  const [imageDirty, setImageDirty] = useState<Set<string>>(new Set());
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null); // file changed on disk while dirty
  // Last-seen on-disk fingerprint per open file, captured at read/save time and compared on
  // activation to catch background-tab edits the active-file-only watcher can't see.
  const fingerprints = useRef<Map<string, { mtimeMs: number; size: number }>>(new Map());
  // `activate` is defined before `reload`; route through a ref so the activation check can call the
  // latest reload (with its current openDocs/dirty closure) without a hook-ordering cycle.
  const reloadRef = useRef<((path: string) => void) | null>(null);

  // Capture a file's current fingerprint after our own write so a later activation doesn't mistake
  // our save for an external change. Fire-and-forget; a miss just means the next activation reloads.
  const refreshFingerprint = useCallback((path: string) => {
    void fileFingerprint(path).then((fp) => {
      if (fp) fingerprints.current.set(path, fp);
    });
  }, []);

  const markSelfSaved = useCallback((path: string) => {
    selfSaved.current.add(path);
    setTimeout(() => selfSaved.current.delete(path), 1500);
  }, []);

  // DOCX: the embedded editor's File→Save hands us bytes; write them to the file in place.
  const onDocxSave = useCallback(
    async (path: string, buffer: ArrayBuffer) => {
      try {
        await writeDocumentBytes(path, buffer);
        markSelfSaved(path);
        refreshFingerprint(path);
        setDocxDirty((s) => {
          if (!s.has(path)) return s;
          const n = new Set(s);
          n.delete(path);
          return n;
        });
      } catch (e) {
        setError(String(e));
      }
    },
    [markSelfSaved, setDocxDirty, refreshFingerprint],
  );

  const onDocxChange = useCallback(
    (path: string) => {
      setDocxDirty((s) => (s.has(path) ? s : new Set(s).add(path)));
    },
    [setDocxDirty],
  );

  const onImageChange = useCallback(
    (path: string) => {
      setImageDirty((s) => (s.has(path) ? s : new Set(s).add(path)));
    },
    [],
  );

  const clearImageDirty = useCallback((path: string) => {
    setImageDirty((s) => {
      if (!s.has(path)) return s;
      const n = new Set(s);
      n.delete(path);
      return n;
    });
  }, []);

  const writeImagePayload = useCallback(
    async (path: string, payload: ImageSavePayload) => {
      await writeDocumentBytes(path, payload.buffer);
      markSelfSaved(path);
      refreshFingerprint(path);
      clearImageDirty(path);
    },
    [clearImageDirty, markSelfSaved, refreshFingerprint],
  );

  const activate = useCallback(
    async (path: string) => {
      setActivePath(path);
      if (isUntitled(path) || isWebTabKey(path)) return;
      await watchFile(path);
      // The watcher only watches the active file, so a background tab's file can change on disk
      // unnoticed. On activation, compare the live fingerprint to the one captured when we last
      // read/saved this file; if it moved, run the normal reload flow (which prompts a conflict if
      // the tab has unsaved edits, else reloads from disk). A missing prev/cur fingerprint (new
      // tab, or a file that can't be stat'd) is treated as "can't tell" — never as changed.
      const prev = fingerprints.current.get(path);
      const cur = await fileFingerprint(path);
      if (prev && cur && (cur.mtimeMs !== prev.mtimeMs || cur.size !== prev.size)) {
        reloadRef.current?.(path);
      }
    },
    [setActivePath],
  );

  const open = useCallback(
    async (path: string) => {
      setError(null);
      if (isUnsupportedBinary(path)) {
        setError(`ReadRight can't open ${path.split(".").pop()?.toUpperCase()} files yet. Supported: Markdown, text, PDF, HTML, Word (.docx).`);
        return;
      }
      try {
        const loaded = await readDocument(path);
        if (loaded.fingerprint) fingerprints.current.set(path, loaded.fingerprint);
        setOpenDocs((prev) => (prev.some((d) => d.path === path) ? prev.map((d) => (d.path === path ? loaded : d)) : [...prev, loaded]));
        // HTML defaults to the Interactive mode (scripts + in-page nav); other formats to Preview.
        const defaultView = loaded.format === "html" ? "interactive" : "preview";
        setViews((v) => ({ ...v, [path]: v[path] ?? loaded.lastView ?? defaultView }));
        viewsRef.current[path] = viewsRef.current[path] ?? loaded.lastView ?? defaultView;
        viewMetaRef.current[path] = loaded.viewMeta ?? {};
        await activate(path);
        await recordRecent(loaded);
        await syncPinned(loaded.path);
        await refreshLibrary();
      } catch (e) {
        setError(String(e));
      }
    },
    [activate, refreshLibrary, syncPinned, setOpenDocs, setViews, viewsRef, viewMetaRef],
  );

  const openLiveUrl = useCallback(
    async (input: string) => {
      setError(null);
      const url = normalizeLivePreviewUrl(input);
      if (!url) {
        setError("Live Preview v1 only opens loopback http(s) URLs: localhost, 127.0.0.1, or [::1].");
        return;
      }
      if (isReadRightAppOrigin(url)) {
        setError("ReadRight cannot frame its own app origin. Use the localhost port for the app you want to preview.");
        return;
      }
      const path = webTabPath(url);
      if (openDocs.some((d) => d.path === path)) {
        await activate(path);
        return;
      }
      const web = { kind: "url" as const, url };
      const doc: LoadedDocument = { path, displayName: webDisplayTitle(web), format: "web", content: "", web };
      setOpenDocs((prev) => [...prev, doc]);
      setViews((v) => ({ ...v, [path]: "preview" }));
      viewsRef.current[path] = "preview";
      viewMetaRef.current[path] = {};
      await activate(path);
    },
    [activate, openDocs, setOpenDocs, setViews, viewsRef, viewMetaRef],
  );

  const openRecent = useCallback(
    async (entry: FileEntry) => {
      const path = await openKnownFile(entry.path);
      if (!path) return;
      if (openDocs.some((d) => d.path === path)) return activate(path);
      return open(path);
    },
    [openDocs, activate, open],
  );

  const onOpenDialog = useCallback(async () => {
    const path = await openFileDialog();
    if (path) await open(path);
  }, [open]);

  const newDocument = useCallback(() => {
    const path = `untitled:${untitledSeq.current++}`;
    const doc: LoadedDocument = { path, displayName: docTitle(path), format: "txt", content: "" };
    setOpenDocs((prev) => [...prev, doc]);
    writeEdits((e) => ({ ...e, [path]: "" }));
    setViews((v) => ({ ...v, [path]: "preview" }));
    setActivePath(path);
  }, [writeEdits, setOpenDocs, setViews, setActivePath]);

  const doClose = useCallback(
    (path: string) => {
      const remaining = openDocs.filter((d) => d.path !== path);
      setOpenDocs(remaining);
      if (activePath === path) setActivePath(remaining.length ? remaining[remaining.length - 1].path : null);
      // Closing an untitled buffer discards it (no backing file) — drop its cached draft.
      if (isUntitled(path)) localStorage.removeItem(draftKey(path));
      // Revoke the broker grant for a closed file so the authorized set shrinks over the session.
      // Tabs are unique by path, so the closed path is no longer referenced by any open document.
      // Untitled drafts and web tabs hold no grant. (HTML site sub-page grants made during in-tab
      // navigation share the session and aren't individually revoked here — a future refinement.)
      else if (!isWebTabKey(path)) void revokePath(path);
      fingerprints.current.delete(path);
      setDocxDirty((s) => {
        if (!s.has(path)) return s;
        const n = new Set(s);
        n.delete(path);
        return n;
      });
      clearImageDirty(path);
    },
    [openDocs, activePath, setOpenDocs, setActivePath, setDocxDirty, clearImageDirty],
  );

  const isDirty = useCallback(
    (doc: LoadedDocument) => {
      if (isWebDocument(doc)) return false;
      if (doc.format === "docx") return docxDirty.has(doc.path);
      if (doc.format === "image") return imageDirty.has(doc.path);
      // Read the synchronous mirror so a save/close in the same tick as a keystroke sees the latest
      // text. Reactivity is preserved because every edit also calls setEdits, which re-renders.
      return (editsRef.current[doc.path] ?? doc.content) !== doc.content;
    },
    [docxDirty, editsRef, imageDirty],
  );

  // Closing a tab with unsaved changes prompts Save / Don't Save / Cancel (Notepad/Word-style).
  const requestClose = useCallback(
    (path: string) => {
      const doc = openDocs.find((d) => d.path === path);
      if (doc && isDirty(doc)) {
        // A DOCX's live bytes exist only in its mounted editor — activate it so the dialog's Save works.
        if (doc.format === "docx" && path !== activePath) setActivePath(path);
        setConfirmClose(path);
      } else doClose(path);
    },
    [openDocs, isDirty, doClose, activePath, setActivePath],
  );

  const onTxtChange = useCallback(
    (path: string, content: string, text: string) => {
      writeEdits((e) => ({ ...e, [path]: text }));
      // Persist only never-saved buffers. Existing file drafts contain document content and
      // should not sit in renderer storage after the file has been closed.
      if (!isUntitled(path)) return;
      if (text === content) localStorage.removeItem(draftKey(path));
      else localStorage.setItem(draftKey(path), text);
    },
    [writeEdits],
  );

  const onImageSaveAs = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      const requested = await saveFileDialog(defaultImageSaveName(doc.path), "image");
      if (!requested) return null;
      const output = editableImageOutputForPath(requested);
      if (!output) {
        setError("Save image copies as .png, .jpg, .jpeg, or .webp.");
        return null;
      }
      const target = requested;
      const payload = await imageSaver.current?.(output);
      if (!payload) return null;
      try {
        await writeImagePayload(target, payload);
        const loaded = await readDocument(target);
        if (loaded.fingerprint) fingerprints.current.set(target, loaded.fingerprint);
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? loaded : d)));
        setViews((v) => ({ ...v, [target]: v[doc.path] ?? "preview" }));
        clearImageDirty(doc.path);
        setActivePath(target);
        await recordRecent(loaded);
        await watchFile(target);
        await refreshLibrary();
        return target;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [clearImageDirty, refreshLibrary, setActivePath, setOpenDocs, setViews, writeImagePayload],
  );

  const onSave = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      if (isWebDocument(doc)) return null;
      if (doc.format === "image") {
        const output = editableImageOutputForPath(doc.path);
        if (!output) return onImageSaveAs(doc);
        const payload = await imageSaver.current?.(output);
        if (!payload) return null;
        try {
          await writeImagePayload(doc.path, payload);
          return doc.path;
        } catch (e) {
          setError(String(e));
          return null;
        }
      }
      const text = editsRef.current[doc.path] ?? doc.content;
      if (isUntitled(doc.path)) return onSaveAs(doc);
      try {
        const written = await writeDocument(doc.path, text, doc.encoding);
        selfSaved.current.add(doc.path);
        setTimeout(() => selfSaved.current.delete(doc.path), 1500);
        refreshFingerprint(doc.path);
        localStorage.removeItem(draftKey(doc.path));
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? { ...d, content: text, encoding: written } : d)));
        writeEdits((e) => ({ ...e, [doc.path]: text }));
        return doc.path;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [writeEdits, editsRef, setOpenDocs, writeImagePayload, onImageSaveAs], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // DOCX Save As: grab the live bytes from the editor, write them to a chosen path, then REPLACE the
  // active tab with the saved copy (mirrors text Save As — Word-style "you're now editing the new
  // file", not two tabs). The save dialog grants the target so the asset protocol can stream it.
  const onDocxSaveAs = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      const ab = await docxSaver.current?.();
      if (!ab) return null;
      const target = await saveFileDialog(baseName(doc.path), "docx");
      if (!target) return null;
      try {
        await writeDocumentBytes(target, ab);
        markSelfSaved(target);
        const loaded = await readDocument(target);
        if (loaded.fingerprint) fingerprints.current.set(target, loaded.fingerprint);
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? loaded : d)));
        setViews((v) => ({ ...v, [target]: v[doc.path] ?? "preview" }));
        setDocxDirty((s) => {
          if (!s.has(doc.path)) return s;
          const n = new Set(s);
          n.delete(doc.path);
          return n;
        });
        setActivePath(target);
        await recordRecent(loaded);
        await watchFile(target);
        await refreshLibrary();
        return target;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [markSelfSaved, refreshLibrary, setOpenDocs, setViews, setDocxDirty, setActivePath],
  );

  const onSaveAs = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      if (isWebDocument(doc)) return null;
      if (doc.format === "docx") return onDocxSaveAs(doc);
      if (doc.format === "image") return onImageSaveAs(doc);
      const text = editsRef.current[doc.path] ?? doc.content;
      const target = await saveFileDialog(isUntitled(doc.path) ? "untitled.txt" : baseName(doc.path), doc.format);
      if (!target) return null;
      try {
        const written = await writeDocument(target, text, doc.encoding);
        markSelfSaved(target); // suppress the watcher echo from our own write on the newly-watched target
        refreshFingerprint(target);
        const newDoc: LoadedDocument = { path: target, displayName: baseName(target), format: formatFromPath(target), content: text, encoding: written };
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? newDoc : d)));
        setViews((v) => ({ ...v, [target]: v[doc.path] ?? "preview" }));
        writeEdits((e) => {
          const n = { ...e };
          delete n[doc.path];
          n[target] = text;
          return n;
        });
        localStorage.removeItem(draftKey(doc.path));
        setActivePath(target);
        await recordRecent(newDoc);
        await watchFile(target);
        await refreshLibrary();
        return target;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [refreshLibrary, markSelfSaved, writeEdits, onDocxSaveAs, onImageSaveAs, editsRef, setOpenDocs, setViews, setActivePath, refreshFingerprint],
  );

  const onEditImageExternal = useCallback((doc: LoadedDocument | null) => {
    if (doc?.format !== "image") return;
    void editImageExternal(doc.path).catch((e) => setError(String(e)));
  }, []);

  const onPrint = useCallback((doc: LoadedDocument | null) => {
    if (doc?.format === "pdf" && doc.assetUrl) void printPdf(doc.assetUrl);
    else if (doc?.format === "web") return;
    else window.print();
  }, []);

  // Close dialog: Save → persist then close; Don't Save → discard + close; Cancel → keep open.
  const confirmSave = useCallback(async () => {
    const path = confirmClose;
    if (!path) return;
    const doc = openDocs.find((d) => d.path === path);
    if (!doc) {
      setConfirmClose(null);
      return;
    }
    if (doc.format === "docx") {
      const ab = await docxSaver.current?.();
      if (ab) {
        await onDocxSave(path, ab);
        doClose(path);
      }
      setConfirmClose(null);
      return;
    }
    if (doc.format === "image") {
      const saved = await onSave(doc);
      if (saved) doClose(saved);
      setConfirmClose(null);
      return;
    }
    const saved = await onSave(doc); // resulting path, or null if the save dialog was cancelled
    if (saved) doClose(saved);
    setConfirmClose(null);
  }, [confirmClose, openDocs, onSave, onDocxSave, doClose]);

  const confirmDontSave = useCallback(() => {
    if (confirmClose) doClose(confirmClose);
    setConfirmClose(null);
  }, [confirmClose, doClose]);

  const applyReload = useCallback(
    (path: string) => {
      if (isWebTabKey(path)) return;
      void readDocument(path)
        .then((loaded) => {
          if (loaded.fingerprint) fingerprints.current.set(path, loaded.fingerprint);
          setOpenDocs((prev) => prev.map((d) => (d.path === path ? loaded : d)));
          // Drop any cached edits for this path so the editor shows the on-disk content (clean).
          writeEdits((e) => {
            if (!(path in e)) return e;
            const n = { ...e };
            delete n[path];
            return n;
          });
        })
        .catch(() => {});
    },
    [writeEdits, setOpenDocs],
  );

  const reload = useCallback(
    (path: string) => {
      if (isWebTabKey(path)) return;
      if (selfSaved.current.has(path)) return; // ignore our own write
      // If the user has unsaved edits, never silently overwrite them — prompt for a conflict choice.
      const doc = openDocs.find((d) => d.path === path);
      if (doc && isDirty(doc)) {
        setConflict(path);
        return;
      }
      applyReload(path);
    },
    [openDocs, isDirty, applyReload],
  );
  // Keep the ref pointed at the latest reload so `activate`'s background-change check uses the
  // current openDocs/dirty closure (activate is declared earlier, hence the ref indirection).
  reloadRef.current = reload;

  // Persist the open-tab session (all tabs incl. untitled, + active) so it restores on next launch.
  // Guarded until after restore — otherwise the empty initial state would wipe the saved session.
  useEffect(() => {
    if (!hydrated.current) return;
    const untitledPaths = openDocs.map((d) => d.path).filter(isUntitled);
    localStorage.setItem("rr.session.open", JSON.stringify(untitledPaths));
    if (activePath && isUntitled(activePath)) localStorage.setItem("rr.session.active", activePath);
    else localStorage.removeItem("rr.session.active");
  }, [openDocs, activePath]);

  // Launch: restore only never-saved buffers. Real files must re-enter through an OS-level
  // grant (dialog, drag/drop, file association, or confirmed recent).
  useEffect(() => {
    (async () => {
      const initialOpenPath = await getInitialOpenPath();
      await refreshLibrary();

      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key?.startsWith("rr.draft.") && !key.startsWith("rr.draft.untitled:")) {
          localStorage.removeItem(key);
        }
      }

      let sessionPaths: string[] = [];
      try {
        const parsed = JSON.parse(localStorage.getItem("rr.session.open") ?? "[]");
        sessionPaths = Array.isArray(parsed) ? parsed.filter(isUntitled) : [];
      } catch {
        /* ignore */
      }
      const savedActive = localStorage.getItem("rr.session.active");
      const paths = [...new Set(sessionPaths)];

      for (const path of paths) {
        const draft = localStorage.getItem(draftKey(path)) ?? "";
        setOpenDocs((prev) => (prev.some((x) => x.path === path) ? prev : [...prev, { path, displayName: docTitle(path), format: "txt", content: "" }]));
        writeEdits((e) => ({ ...e, [path]: draft }));
        setViews((v) => ({ ...v, [path]: "preview" }));
        const n = parseInt(path.split(":")[1] ?? "0", 10);
        if (Number.isFinite(n) && n >= untitledSeq.current) untitledSeq.current = n + 1;
      }
      const toActivate = savedActive && isUntitled(savedActive) && paths.includes(savedActive) ? savedActive : paths[0];
      if (toActivate) await activate(toActivate);
      // Restore complete — now allow the persist effect to write future changes.
      hydrated.current = true;
      if (initialOpenPath) await open(initialOpenPath);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activate, open]);

  // OS / drag-drop / watcher events. The unlisten callbacks resolve asynchronously, so guard against
  // the effect cleaning up before a promise settles: if disposed by then, call the unlisten
  // immediately instead of pushing it into an array that nothing will ever drain (a listener leak).
  useEffect(() => {
    let disposed = false;
    const uns: Array<() => void> = [];
    const track = (p: Promise<() => void>) => void p.then((u) => (disposed ? u() : uns.push(u)));
    track(onAppEvent("open-file", (path) => void open(path)));
    track(onAppEvent("file-changed", (path) => reload(path)));
    return () => {
      disposed = true;
      uns.forEach((u) => u());
    };
  }, [open, reload]);

  // Guard the window close: if any doc has unsaved changes, prompt instead of quitting.
  useEffect(() => {
    if (!inTauri()) return;
    let unlisten: (() => void) | undefined;
    let disposed = false;
    import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
      getCurrentWindow()
        .onCloseRequested((event) => {
          if (openDocs.some((d) => isDirty(d))) {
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
  }, [openDocs, isDirty]);

  const quitNow = useCallback(async () => {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().destroy();
  }, []);

  const titleFor = useCallback(
    (doc: LoadedDocument) => (isWebDocument(doc) ? doc.displayName : isUntitled(doc.path) ? untitledTitle(edits[doc.path] ?? "") : displayTitle(doc.path)),
    [edits],
  );

  return {
    activate,
    open,
    openLiveUrl,
    openRecent,
    onOpenDialog,
    newDocument,
    requestClose,
    onTxtChange,
    onSave,
    onSaveAs,
    onPrint,
    onDocxSave,
    onDocxChange,
    docxSaver,
    onImageChange,
    imageSaver,
    onEditImageExternal,
    isDirty,
    titleFor,
    error,
    confirmClose,
    setConfirmClose,
    confirmQuit,
    setConfirmQuit,
    conflict,
    setConflict,
    confirmSave,
    confirmDontSave,
    applyReload,
    quitNow,
  };
}
