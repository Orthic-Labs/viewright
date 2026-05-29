import { useCallback, useRef, useState } from "react";
import {
  baseName,
  displayTitle,
  docTitle,
  formatFromPath,
  isUnsupportedBinary,
  isUntitled,
  untitledTitle,
  type LoadedDocument,
} from "../documents/types";
import {
  isViewRightAppOrigin,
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
  revokePath,
  fileFingerprint,
  editImageExternal,
} from "../state/bridge";
import { recordRecent, type FileEntry } from "../state/library";
import type { DocumentTabs } from "./useDocumentTabs";
import {
  defaultImageSaveName,
  editableImageOutputForPath,
} from "../documents/image/imageSave";
import type { LibraryDeps, ViewStateDeps } from "./documentDeps";
import { draftKey } from "./documentDrafts";
import { printPdf } from "./documentPrinting";
import { useDocumentRuntimeEffects } from "./useDocumentRuntimeEffects";
import { useFormatDirtyState } from "./useFormatDirtyState";
import { logEvent, logPerf } from "../state/telemetry";

/**
 * The document lifecycle: open / save / save-as / print, the TXT buffer + dirty model, close/quit
 * confirmation, the external-change conflict flow, session persistence, launch restore, and the
 * OS/drag-drop/watcher wiring. Operates on the shared `tabs` state and the view-state/library
 * setters (passed in to avoid a hook-ordering cycle). Bodies are unchanged from when this lived in
 * App — just relocated behind one cohesive surface so App.tsx is a thin shell.
 */
export function useDocuments(deps: { tabs: DocumentTabs; viewState: ViewStateDeps; library: LibraryDeps }) {
  const { openDocs, setOpenDocs, activePath, setActivePath, edits, editsRef, writeEdits, docxDirty, setDocxDirty, htmlPagesRef, writeHtmlPages, htmlActivePage, setHtmlActivePage, setHtmlApplyNonce } = deps.tabs;
  const { setViews, viewsRef, viewMetaRef } = deps.viewState;
  const { refreshLibrary, syncPinned } = deps.library;

  const [error, setError] = useState<string | null>(null);
  const selfSaved = useRef<Set<string>>(new Set());
  const untitledSeq = useRef(1);
  const hydrated = useRef(false); // becomes true once the launch restore has read the saved session
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null); // file changed on disk while dirty
  // HTML session dialogs: the page-aware close/save chooser, and a sub-page on-disk conflict.
  const [htmlConfirm, setHtmlConfirm] = useState<{ entryPath: string; mode: "save" | "close" } | null>(null);
  const [htmlConflict, setHtmlConflict] = useState<{ entryPath: string; pagePath: string } | null>(null);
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

  const { docxSaver, imageSaver, imageDirty, onDocxSave, onDocxChange, onImageChange, clearImageDirty, writeImagePayload } = useFormatDirtyState({
    setError,
    setDocxDirty,
    markSelfSaved,
    refreshFingerprint,
  });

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
      const startedAt = performance.now();
      setError(null);
      logEvent("open:start", path);
      if (isUnsupportedBinary(path)) {
        setError(`ViewRight can't open ${path.split(".").pop()?.toUpperCase()} files yet. Supported: Markdown, text, PDF, HTML, Word (.docx).`);
        logEvent("open:unsupported", path);
        return;
      }
      try {
        const loaded = await readDocument(path);
        logPerf("open:read", startedAt, `${loaded.format}:${loaded.displayName}`);
        if (loaded.fingerprint) fingerprints.current.set(path, loaded.fingerprint);
        setOpenDocs((prev) => (prev.some((d) => d.path === path) ? prev.map((d) => (d.path === path ? loaded : d)) : [...prev, loaded]));
        // HTML always opens in Interactive (its primary mode — scripts + in-page nav). Safe is a
        // within-session toggle, NOT a sticky per-file default, so HTML ignores the persisted lastView
        // (and the old "source"/Code mode is gone). Other formats restore their last view, else Preview.
        const defaultView = loaded.format === "html" ? "interactive" : "preview";
        const restoredView = loaded.format === "html" ? "interactive" : loaded.lastView;
        setViews((v) => ({ ...v, [path]: v[path] ?? restoredView ?? defaultView }));
        viewsRef.current[path] = viewsRef.current[path] ?? restoredView ?? defaultView;
        viewMetaRef.current[path] = loaded.viewMeta ?? {};
        await activate(path);
        await recordRecent(loaded);
        await syncPinned(loaded.path);
        await refreshLibrary();
        logPerf("open:ready", startedAt, `${loaded.format}:${loaded.displayName}`);
      } catch (e) {
        setError(String(e));
        logPerf("open:error", startedAt, String(e));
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
      if (isViewRightAppOrigin(url)) {
        setError("ViewRight cannot frame its own app origin. Use the localhost port for the app you want to preview.");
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
      // Untitled drafts and web tabs hold no grant.
      else if (!isWebTabKey(path)) void revokePath(path);
      fingerprints.current.delete(path);
      setDocxDirty((s) => {
        if (!s.has(path)) return s;
        const n = new Set(s);
        n.delete(path);
        return n;
      });
      clearImageDirty(path);
      // Tear down any HTML site session this tab owned: revoke every sub-page grant minted during
      // in-tab navigation (shrinks the authorized set), drop the buffers, and clear its view state.
      const session = htmlPagesRef.current[path];
      if (session) {
        for (const sub of Object.keys(session)) if (sub !== path) void revokePath(sub);
        writeHtmlPages((p) => {
          if (!(path in p)) return p;
          const n = { ...p };
          delete n[path];
          return n;
        });
      }
      setHtmlActivePage((s) => {
        if (!(path in s)) return s;
        const n = { ...s };
        delete n[path];
        return n;
      });
      setHtmlApplyNonce((s) => {
        if (!(path in s)) return s;
        const n = { ...s };
        delete n[path];
        return n;
      });
    },
    [openDocs, activePath, setOpenDocs, setActivePath, setDocxDirty, clearImageDirty, htmlPagesRef, writeHtmlPages, setHtmlActivePage, setHtmlApplyNonce],
  );

  const isDirty = useCallback(
    (doc: LoadedDocument) => {
      if (isWebDocument(doc)) return false;
      if (doc.format === "docx") return docxDirty.has(doc.path);
      if (doc.format === "image") return imageDirty.has(doc.path);
      // Read the synchronous mirrors so a save/close in the same tick as a keystroke sees the latest
      // text. Reactivity is preserved because every edit also calls a setter, which re-renders.
      const entryDirty = (editsRef.current[doc.path] ?? doc.content) !== doc.content;
      if (doc.format === "html") {
        if (entryDirty) return true;
        // An HTML tab is also dirty if any navigated sub-page in its session has unsaved edits.
        const session = htmlPagesRef.current[doc.path];
        if (session) for (const p in session) if (session[p].edited !== session[p].original) return true;
        return false;
      }
      return entryDirty;
    },
    [docxDirty, editsRef, imageDirty, htmlPagesRef],
  );

  // Closing a tab with unsaved changes prompts Save / Don't Save / Cancel (Notepad/Word-style).
  const requestClose = useCallback(
    (path: string) => {
      const doc = openDocs.find((d) => d.path === path);
      if (doc && isDirty(doc)) {
        // A DOCX's live bytes exist only in its mounted editor — activate it so the dialog's Save works.
        if (doc.format === "docx" && path !== activePath) setActivePath(path);
        // HTML sessions can have several dirty pages — use the page-aware Save Current / Save All /
        // Discard All / Cancel dialog instead of the single-doc Save / Don't Save prompt.
        if (doc.format === "html") setHtmlConfirm({ entryPath: path, mode: "close" });
        else setConfirmClose(path);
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
      const startedAt = performance.now();
      logEvent("save:start", `${doc.format}:${doc.displayName}`);
      if (isWebDocument(doc)) return null;
      if (doc.format === "image") {
        const output = editableImageOutputForPath(doc.path);
        if (!output) return onImageSaveAs(doc);
        const payload = await imageSaver.current?.(output);
        if (!payload) return null;
        try {
          await writeImagePayload(doc.path, payload);
          logPerf("save:image", startedAt, doc.displayName);
          return doc.path;
        } catch (e) {
          setError(String(e));
          logPerf("save:error", startedAt, String(e));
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
        logPerf("save:text", startedAt, doc.displayName);
        return doc.path;
      } catch (e) {
        setError(String(e));
        logPerf("save:error", startedAt, String(e));
        return null;
      }
    },
    [writeEdits, editsRef, setOpenDocs, writeImagePayload, onImageSaveAs], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // DOCX Save As: grab the live bytes from the editor, write them to a chosen path, then REPLACE the
  // active tab with the saved copy (mirrors text Save As — Word-style "you're now editing the new
  // file", not two tabs). Re-reading the saved file mints a fresh revocable stream token.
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

  // ── HTML site sessions ──────────────────────────────────────────────────────────────────────
  // The ENTRY page reuses the shared text path above (edits + onSave); these handle the navigated
  // SUB-pages, whose editable buffers live in htmlPages (App level — only the active doc is mounted).

  // Bump the per-session apply counter so the mounted HtmlDocument rebuilds its preview from the
  // current buffer. This is the reload-on-save signal; live edits between bumps never reload.
  const bumpHtmlApply = useCallback(
    (entryPath: string) => setHtmlApplyNonce((n) => ({ ...n, [entryPath]: (n[entryPath] ?? 0) + 1 })),
    [setHtmlApplyNonce],
  );

  // The dirty pages of one session: the entry (if its edits differ) plus every sub-page buffer that
  // diverges from disk. Reads the synchronous mirrors so it's correct mid-keystroke.
  const htmlDirtyPages = useCallback(
    (entryPath: string): { path: string; name: string; isEntry: boolean }[] => {
      const out: { path: string; name: string; isEntry: boolean }[] = [];
      const entryDoc = openDocs.find((d) => d.path === entryPath);
      if (entryDoc && (editsRef.current[entryPath] ?? entryDoc.content) !== entryDoc.content) {
        out.push({ path: entryPath, name: baseName(entryPath), isEntry: true });
      }
      const session = htmlPagesRef.current[entryPath] ?? {};
      for (const [path, buf] of Object.entries(session)) {
        if (buf.edited !== buf.original) out.push({ path, name: baseName(path), isEntry: false });
      }
      return out;
    },
    [openDocs, editsRef, htmlPagesRef],
  );

  // Seed a sub-page buffer from disk on first visit (preserving any existing dirty buffer on a
  // back/forward revisit). Called by HtmlDocument as the in-tab nav lands on a non-entry page.
  const ensureHtmlPage = useCallback(
    async (entryPath: string, pagePath: string) => {
      if (pagePath === entryPath) return; // entry uses the shared edits buffer
      if (htmlPagesRef.current[entryPath]?.[pagePath]) return; // already loaded — keep its (maybe dirty) buffer
      try {
        const d = await readDocument(pagePath);
        if (htmlPagesRef.current[entryPath]?.[pagePath]) return; // raced another visit — keep existing
        writeHtmlPages((p) => ({
          ...p,
          [entryPath]: {
            ...(p[entryPath] ?? {}),
            [pagePath]: { original: d.content, edited: d.content, encoding: d.encoding ?? "UTF-8", fingerprint: d.fingerprint },
          },
        }));
      } catch (e) {
        setError(String(e));
      }
    },
    [htmlPagesRef, writeHtmlPages],
  );

  // Live edit of a sub-page buffer (the drawer editor's onChange for a non-entry page).
  const setHtmlPageEdited = useCallback(
    (entryPath: string, pagePath: string, edited: string) => {
      writeHtmlPages((p) => {
        const buf = p[entryPath]?.[pagePath];
        if (!buf || buf.edited === edited) return p;
        return { ...p, [entryPath]: { ...p[entryPath], [pagePath]: { ...buf, edited } } };
      });
    },
    [writeHtmlPages],
  );

  // Record which in-site page a tab is currently showing (drives Ctrl+S targeting + dirty marker).
  const setHtmlActive = useCallback(
    (entryPath: string, pagePath: string) => {
      setHtmlActivePage((s) => (s[entryPath] === pagePath ? s : { ...s, [entryPath]: pagePath }));
    },
    [setHtmlActivePage],
  );

  // Revert one page's buffer to its on-disk content (entry → drop its edits; sub → edited = original).
  const discardHtmlPage = useCallback(
    (entryPath: string, pagePath: string) => {
      if (pagePath === entryPath) {
        writeEdits((e) => {
          if (!(entryPath in e)) return e;
          const n = { ...e };
          delete n[entryPath];
          return n;
        });
      } else {
        writeHtmlPages((p) => {
          const buf = p[entryPath]?.[pagePath];
          if (!buf) return p;
          return { ...p, [entryPath]: { ...p[entryPath], [pagePath]: { ...buf, edited: buf.original } } };
        });
      }
      bumpHtmlApply(entryPath);
    },
    [writeEdits, writeHtmlPages, bumpHtmlApply],
  );

  // Save one page. Entry routes through the shared text save (encoding/fingerprint already handled).
  // For a sub-page: a save-time fingerprint re-check guards against silently clobbering an external
  // edit (defense-in-depth alongside the background watcher) — on a mismatch it raises the conflict
  // dialog instead of writing. Returns true only when the page was actually written.
  const saveHtmlPage = useCallback(
    async (entryPath: string, pagePath: string): Promise<boolean> => {
      if (pagePath === entryPath) {
        const doc = openDocs.find((d) => d.path === entryPath);
        if (!doc) return false;
        const saved = await onSave(doc);
        bumpHtmlApply(entryPath);
        return saved !== null;
      }
      const buf = htmlPagesRef.current[entryPath]?.[pagePath];
      if (!buf) return false;
      if (buf.edited === buf.original) return true; // already clean — nothing to write
      const cur = await fileFingerprint(pagePath);
      if (buf.fingerprint && cur && (cur.mtimeMs !== buf.fingerprint.mtimeMs || cur.size !== buf.fingerprint.size)) {
        setHtmlConflict({ entryPath, pagePath });
        return false;
      }
      try {
        const written = await writeDocument(pagePath, buf.edited, buf.encoding);
        markSelfSaved(pagePath);
        const fp = await fileFingerprint(pagePath);
        writeHtmlPages((p) => {
          const cur2 = p[entryPath]?.[pagePath];
          if (!cur2) return p;
          return { ...p, [entryPath]: { ...p[entryPath], [pagePath]: { ...cur2, original: cur2.edited, encoding: written, fingerprint: fp ?? cur2.fingerprint } } };
        });
        bumpHtmlApply(entryPath);
        return true;
      } catch (e) {
        setError(String(e));
        return false;
      }
    },
    [openDocs, onSave, htmlPagesRef, writeHtmlPages, markSelfSaved, bumpHtmlApply], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Save every dirty page in the session, stopping (returning false) on the first that can't write
  // (e.g. a conflict) so the caller doesn't then close the tab over unsaved work.
  const saveAllHtmlPages = useCallback(
    async (entryPath: string): Promise<boolean> => {
      for (const p of htmlDirtyPages(entryPath)) {
        if (!(await saveHtmlPage(entryPath, p.path))) return false;
      }
      return true;
    },
    [htmlDirtyPages, saveHtmlPage],
  );

  const discardAllHtmlPages = useCallback(
    (entryPath: string) => {
      writeEdits((e) => {
        if (!(entryPath in e)) return e;
        const n = { ...e };
        delete n[entryPath];
        return n;
      });
      writeHtmlPages((p) => {
        const session = p[entryPath];
        if (!session) return p;
        const next: typeof session = {};
        for (const k of Object.keys(session)) next[k] = { ...session[k], edited: session[k].original };
        return { ...p, [entryPath]: next };
      });
      bumpHtmlApply(entryPath);
    },
    [writeEdits, writeHtmlPages, bumpHtmlApply],
  );

  // Ctrl+S on an HTML tab: one dirty page saves directly; several open the page-aware chooser.
  const onHtmlSaveShortcut = useCallback(
    (entryPath: string) => {
      const dirty = htmlDirtyPages(entryPath);
      if (dirty.length === 0) return;
      if (dirty.length === 1) {
        void saveHtmlPage(entryPath, dirty[0].path);
        return;
      }
      setHtmlConfirm({ entryPath, mode: "save" });
    },
    [htmlDirtyPages, saveHtmlPage],
  );

  // Close/save chooser actions. In "close" mode each save path also closes the tab — but only once
  // the save actually succeeds, so a conflict mid-close leaves the tab open with its conflict prompt.
  const htmlSaveCurrent = useCallback(async () => {
    const c = htmlConfirm;
    if (!c) return;
    setHtmlConfirm(null);
    const active = htmlActivePage[c.entryPath] ?? c.entryPath;
    const ok = await saveHtmlPage(c.entryPath, active);
    if (c.mode === "close" && ok) doClose(c.entryPath);
  }, [htmlConfirm, htmlActivePage, saveHtmlPage, doClose]);

  const htmlSaveAll = useCallback(async () => {
    const c = htmlConfirm;
    if (!c) return;
    setHtmlConfirm(null);
    const ok = await saveAllHtmlPages(c.entryPath);
    if (c.mode === "close" && ok) doClose(c.entryPath);
  }, [htmlConfirm, saveAllHtmlPages, doClose]);

  const htmlDiscardAll = useCallback(() => {
    const c = htmlConfirm;
    if (!c) return;
    setHtmlConfirm(null);
    discardAllHtmlPages(c.entryPath);
    if (c.mode === "close") doClose(c.entryPath);
  }, [htmlConfirm, discardAllHtmlPages, doClose]);

  const htmlConfirmCancel = useCallback(() => setHtmlConfirm(null), []);

  // Sub-page on-disk conflict (from the save-time guard or the watcher): reload re-reads the file
  // into the buffer (discarding edits); keep dismisses and leaves the buffer as-is.
  const htmlConflictReload = useCallback(async () => {
    const c = htmlConflict;
    if (!c) return;
    setHtmlConflict(null);
    try {
      const d = await readDocument(c.pagePath);
      writeHtmlPages((p) => ({
        ...p,
        [c.entryPath]: {
          ...(p[c.entryPath] ?? {}),
          [c.pagePath]: { original: d.content, edited: d.content, encoding: d.encoding ?? "UTF-8", fingerprint: d.fingerprint },
        },
      }));
      bumpHtmlApply(c.entryPath);
    } catch (e) {
      setError(String(e));
    }
  }, [htmlConflict, writeHtmlPages, bumpHtmlApply]);

  const htmlConflictKeep = useCallback(() => setHtmlConflict(null), []);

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
      const doc = openDocs.find((d) => d.path === path);
      if (doc) {
        // An open tab: if the user has unsaved edits, never silently overwrite them — prompt instead.
        if (isDirty(doc)) setConflict(path);
        else applyReload(path);
        return;
      }
      // Not an open tab — it may be a navigated sub-page of an open HTML site session.
      for (const entryPath in htmlPagesRef.current) {
        const buf = htmlPagesRef.current[entryPath]?.[path];
        if (!buf) continue;
        if (buf.edited !== buf.original) {
          setHtmlConflict({ entryPath, pagePath: path }); // dirty buffer — let the user choose
        } else {
          // Clean buffer — silently refresh it from disk and rebuild the preview.
          void readDocument(path)
            .then((d) => {
              writeHtmlPages((p) => {
                if (!p[entryPath]?.[path]) return p; // closed / navigated away meanwhile
                return { ...p, [entryPath]: { ...p[entryPath], [path]: { original: d.content, edited: d.content, encoding: d.encoding ?? "UTF-8", fingerprint: d.fingerprint } } };
              });
              bumpHtmlApply(entryPath);
            })
            .catch(() => {});
        }
        return;
      }
    },
    [openDocs, isDirty, applyReload, htmlPagesRef, writeHtmlPages, bumpHtmlApply],
  );
  // Keep the ref pointed at the latest reload so `activate`'s background-change check uses the
  // current openDocs/dirty closure (activate is declared earlier, hence the ref indirection).
  reloadRef.current = reload;

  useDocumentRuntimeEffects({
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
  });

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
    // HTML site sessions
    ensureHtmlPage,
    setHtmlPageEdited,
    setHtmlActive,
    discardHtmlPage,
    saveHtmlPage,
    saveAllHtmlPages,
    discardAllHtmlPages,
    onHtmlSaveShortcut,
    htmlDirtyPages,
    htmlConfirm,
    htmlSaveCurrent,
    htmlSaveAll,
    htmlDiscardAll,
    htmlConfirmCancel,
    htmlConflict,
    htmlConflictReload,
    htmlConflictKeep,
  };
}
