import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  baseName,
  displayTitle,
  docTitle,
  formatFromPath,
  isUnsupportedBinary,
  isUntitled,
  safeFileStem,
  untitledTitle,
  type LoadedDocument,
  type ViewMeta,
  type ViewMode,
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
  writeDocument,
  writeDocumentBytes,
  saveFileDialog,
  grantKnownFileToken,
  revokePath,
  fileFingerprint,
  editImageExternal,
  regrantSavedTarget,
} from "../state/tauriBridge";
import { recordRecent, type FileEntry } from "../state/library";
import type { DocumentTabs } from "./useDocumentTabs";
import {
  defaultImageSaveName,
  editableImageOutputForPath,
} from "../documents/image/imageSave";
import { bufferToBase64, createBlankDocxBuffer } from "../documents/docx/blankDocx";
import { clearDraft, readFileDraft, writeDraft, writeFileDraft, clearFileDraft } from "./documentDrafts";
import { printPdf } from "./documentPrinting";
import { useDocumentRuntimeEffects } from "./useDocumentRuntimeEffects";
import { useFormatDirtyState } from "./useFormatDirtyState";
import { useHtmlSession, type HtmlConfirmState, type HtmlConflictState } from "./useHtmlSession";
import { useSettings } from "../settings/settings";
import { errorMessage } from "../state/errors";
import { logEvent, logPerf } from "../state/diagnostics";
import { toast } from "../state/toastBus";

/**
 * The document lifecycle: open / save / save-as / print, the TXT buffer + dirty model, close/quit
 * confirmation, the external-change conflict flow, session persistence, launch restore, and the
 * OS/drag-drop/watcher wiring. Operates on the shared `tabs` state and the view-state/library
 * setters (passed in to avoid a hook-ordering cycle). Bodies are unchanged from when this lived in
 * App — just relocated behind one cohesive surface so App.tsx is a thin shell.
 */
const CLOSED_STACK_MAX = 10;

// After closing the active tab, which tab gets focus. Prefer the most-recently-used still-open tab
// (MRU — matches VS Code's `focusRecentEditorAfterClose`); if there's no usable history, fall back to
// the spatial neighbour (the tab to the right, then to the left); return null only when nothing remains.
export function pickNextActive(
  closedPath: string,
  prevDocs: LoadedDocument[],
  remaining: LoadedDocument[],
  activationOrder: string[],
): string | null {
  if (remaining.length === 0) return null;
  const remainingSet = new Set(remaining.map((d) => d.path));
  for (let i = activationOrder.length - 1; i >= 0; i--) {
    const p = activationOrder[i];
    if (p !== closedPath && remainingSet.has(p)) return p;
  }
  const idx = prevDocs.findIndex((d) => d.path === closedPath);
  const neighbour = prevDocs[idx + 1] ?? prevDocs[idx - 1];
  return neighbour ? neighbour.path : remaining[0].path;
}

// Save-As default name for an untitled buffer: seed the dialog with the same first-line title shown in
// the tab/titlebar (filesystem-sanitized), or "untitled.<ext>" when the buffer is empty/unusable.
function untitledSaveName(text: string, ext: string): string {
  const stem = safeFileStem(untitledTitle(text));
  return stem && stem !== "Untitled" ? `${stem}.${ext}` : `untitled.${ext}`;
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

export function useDocuments(deps: { tabs: DocumentTabs; viewState: ViewStateDeps; library: LibraryDeps }) {
  const { settings } = useSettings();
  const { openDocs, setOpenDocs, activePath, setActivePath, editsRef, writeEdits, writeEditsLive, docxDirtyRef, setDocxDirty, htmlPagesRef, writeHtmlPages, htmlActivePage, setHtmlActivePage, setHtmlApplyNonce, mdxGrantsRef, trackMdxGrant } = deps.tabs;
  const { setViews, viewsRef, viewMetaRef } = deps.viewState;
  const { refreshLibrary, syncPinned } = deps.library;

  const [error, setError] = useState<string | null>(null);
  const selfSaved = useRef<Set<string>>(new Set());
  const untitledSeq = useRef(1);
  const hydrated = useRef(false); // becomes true once the launch restore has read the saved session
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null); // file changed on disk while dirty
  // HTML session dialogs: the page-aware close/save chooser, and a sub-page on-disk conflict. State
  // lives here (not in useHtmlSession) because requestClose opens the chooser before that hook runs.
  const [htmlConfirm, setHtmlConfirm] = useState<HtmlConfirmState>(null);
  const [htmlConflict, setHtmlConflict] = useState<HtmlConflictState>(null);
  // Last-seen on-disk fingerprint per open file, captured at read/save time and compared on
  // activation to catch background-tab edits the active-file-only watcher can't see.
  const fingerprints = useRef<Map<string, { mtimeMs: number; size: number }>>(new Map());
  // Recently-closed file/web tabs for Ctrl+Shift+T reopen (most-recent last). Bounded; evicting an
  // entry revokes its retained broker grant (see doClose).
  const closedTabs = useRef<Array<{ path: string; url?: string }>>([]);
  const tabSeq = useRef(1);
  const openDocsRef = useRef(openDocs);

  useEffect(() => {
    openDocsRef.current = openDocs;
  }, [openDocs]);

  // MRU activation history (most-recent LAST). Closing the active tab focuses the most-recently-used
  // still-open tab — VS Code's `focusRecentEditorAfterClose` default — not nothing. `doClose` falls
  // back to the spatial neighbour if there's no usable history (shouldn't happen once a tab has ever
  // been active). Stale entries are harmless: `pickNextActive` filters against the remaining set.
  const activationOrderRef = useRef<string[]>([]);
  useEffect(() => {
    if (!activePath) return;
    const order = activationOrderRef.current;
    const at = order.indexOf(activePath);
    if (at !== -1) order.splice(at, 1);
    order.push(activePath);
  }, [activePath]);

  const withTabKey = useCallback(
    <T extends LoadedDocument>(doc: T, existingKey?: string): T => ({
      ...doc,
      tabKey: existingKey ?? doc.tabKey ?? `tab:${tabSeq.current++}`,
    }),
    [],
  );

  // Capture a file's current fingerprint after our own write so a later activation doesn't mistake
  // our save for an external change. A miss just means the next activation reloads.
  const refreshFingerprint = useCallback((path: string) => {
    void fileFingerprint(path)
      .then((fp) => {
        if (fp) fingerprints.current.set(path, fp);
      })
      .catch((e) => {
        logEvent("fingerprint:error", errorMessage(e));
      });
  }, []);

  const markSelfSaved = useCallback((path: string) => {
    selfSaved.current.add(path);
    setTimeout(() => selfSaved.current.delete(path), 500);
  }, []);

  const releaseReplacedBackingPath = useCallback((oldPath: string, newPath: string) => {
    if (oldPath === newPath || isUntitled(oldPath) || isWebTabKey(oldPath)) return;
    fingerprints.current.delete(oldPath);
    clearFileDraft(oldPath);
    void revokePath(oldPath);
  }, []);

  const { docxSaver, imageSaver, imageDirtyRef, onDocxSave, onDocxChange, onImageChange, clearImageDirty, writeImagePayload } = useFormatDirtyState({
    setError,
    setDocxDirty,
    markSelfSaved,
    refreshFingerprint,
  });
  const onSaveAsRef = useRef<((doc: LoadedDocument) => Promise<string | null>) | null>(null);

  const activate = useCallback(
    async (path: string) => {
      // Pure state change. Every open file is watched (App's watch effect re-arms on the open set), so an
      // external change to ANY tab — active or background — arrives via the `file-changed` event and
      // reloads that tab when it happens. So activation does NOT re-stat or reload-on-switch; switching
      // tabs is instant, and a background tab is already fresh by the time you click it.
      setActivePath(path);
    },
    [setActivePath],
  );

  const open = useCallback(
    async (path: string, opts: { background?: boolean } = {}) => {
      const startedAt = performance.now();
      setError(null);
      logEvent("open:start", path);
      if (isUnsupportedBinary(path)) {
        setError(
          `ViewRight can't open ${path.split(".").pop()?.toUpperCase()} files yet. Supported: Markdown, TXT, HTML, DOCX, PDF, and images (PNG, JPG, WEBP, GIF, BMP, SVG, ICO, AVIF).`,
        );
        logEvent("open:unsupported", path);
        return;
      }
      try {
        const loaded = await readDocument(path);
        logPerf("open:read", startedAt, `${loaded.format}:${loaded.displayName}`);
        if (loaded.fingerprint) fingerprints.current.set(path, loaded.fingerprint);
        setOpenDocs((prev) => {
          const existing = prev.find((d) => d.path === path);
          const next = withTabKey(loaded, existing?.tabKey);
          return existing ? prev.map((d) => (d.path === path ? next : d)) : [...prev, next];
        });
        // Notepad-style restore for file-backed txt: if the user left unsaved edits last session and
        // the file hasn't changed on disk since, silently restore the in-progress text. If the file
        // changed on disk (base mismatch), the draft is stale — discard it so the user sees fresh disk.
        if (loaded.format === "txt") {
          const draft = readFileDraft(path);
          if (draft) {
            if (draft.base === loaded.content && draft.text !== loaded.content) {
              writeEdits((e) => ({ ...e, [path]: draft.text }));
            } else {
              clearFileDraft(path); // stale — file changed on disk; discard silently
            }
          }
        }
        // HTML always opens in Interactive; Markdown always opens in Preview. Source is a within-session
        // drawer toggle, NOT a sticky per-file default — so neither format restores a persisted source/
        // split view (you always land on the rendered view; hit the switch for source).
        const defaultView = loaded.format === "html" ? "interactive" : "preview";
        const restoredView =
          loaded.format === "html" ? "interactive" : loaded.format === "md" || loaded.format === "mdx" ? "preview" : loaded.lastView;
        setViews((v) => ({ ...v, [path]: v[path] ?? restoredView ?? defaultView }));
        viewsRef.current[path] = viewsRef.current[path] ?? restoredView ?? defaultView;
        viewMetaRef.current[path] = loaded.viewMeta ?? {};
        // Background open (Ctrl/middle-click "open in new tab"): add the tab but DON'T switch to it —
        // the current document stays mounted and keeps its scroll position, like a browser. Skipping
        // activate() also skips the active-file watcher swap; clicking the tab later activates normally.
        if (!opts.background) await activate(path);
        await recordRecent(loaded);
        await syncPinned(loaded.path);
        await refreshLibrary();
        logPerf("open:ready", startedAt, `${loaded.format}:${loaded.displayName}`);
      } catch (e) {
        const message = errorMessage(e);
        setError(message);
        logPerf("open:error", startedAt, message);
      }
    },
    [activate, refreshLibrary, syncPinned, setOpenDocs, setViews, viewsRef, viewMetaRef, withTabKey],
  );

  const openLiveUrl = useCallback(
    async (input: string, opts: { background?: boolean } = {}) => {
      setError(null);
      const url = normalizeLivePreviewUrl(input);
      if (!url) {
        setError("Open URL accepts http(s) URLs, localhost previews, and bare domains.");
        return;
      }
      if (isViewRightAppOrigin(url)) {
        setError("ViewRight cannot frame its own app origin. Use the localhost port for the app you want to preview.");
        return;
      }
      const path = webTabPath(url);
      if (openDocs.some((d) => d.path === path)) {
        if (!opts.background) await activate(path);
        return;
      }
      const web = { kind: "url" as const, url };
      const doc: LoadedDocument = withTabKey({ path, displayName: webDisplayTitle(web), format: "web", content: "", web });
      setOpenDocs((prev) => [...prev, doc]);
      setViews((v) => ({ ...v, [path]: "preview" }));
      viewsRef.current[path] = "preview";
      viewMetaRef.current[path] = {};
      // Background (new-tab gesture): add it without stealing focus from the current document.
      if (!opts.background) await activate(path);
    },
    [activate, openDocs, setOpenDocs, setViews, viewsRef, viewMetaRef, withTabKey],
  );

  const openRecent = useCallback(
    async (entry: FileEntry) => {
      const path = await grantKnownFileToken(entry.token);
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

  const newDocument = useCallback((format: "txt" | "md" | "docx" = "txt") => {
    const path = `untitled:${untitledSeq.current++}`;
    const content = format === "docx" ? bufferToBase64(createBlankDocxBuffer()) : "";
    const doc: LoadedDocument = withTabKey({ path, displayName: docTitle(path), format, content });
    setOpenDocs((prev) => [...prev, doc]);
    if (format !== "docx") writeEdits((e) => ({ ...e, [path]: "" }));
    setViews((v) => ({ ...v, [path]: "preview" }));
    setActivePath(path);
  }, [writeEdits, setOpenDocs, setViews, setActivePath, withTabKey]);

  // Duplicate a document's text into a new, never-saved draft (Word-style "make a copy") — leaves the
  // original untouched on disk; the copy is a scratch buffer the user can edit and Save As later.
  const duplicateAsDraft = useCallback(
    (text: string, toastMsg = "Duplicated as a draft") => {
      const path = `untitled:${untitledSeq.current++}`;
      const doc: LoadedDocument = withTabKey({ path, displayName: docTitle(path), format: "txt", content: "" });
      setOpenDocs((prev) => [...prev, doc]);
      writeEdits((e) => ({ ...e, [path]: text }));
      setViews((v) => ({ ...v, [path]: "preview" }));
      setActivePath(path);
      toast(toastMsg, "success");
    },
    [writeEdits, setOpenDocs, setViews, setActivePath, withTabKey],
  );

  // Per-doc teardown shared by single close (doClose) and bulk close (closeAll): drop drafts, retain
  // the reopen-stack grant, revoke HTML sub-page grants, and clear docx/image/html session state. It
  // deliberately does NOT touch openDocs/activePath — the caller owns the tab-list mutation, so a bulk
  // close can drop many tabs in one functional setState (a doClose loop would stale-close only one).
  const teardownDoc = useCallback(
    (path: string, closingDoc: LoadedDocument | undefined) => {
      // Closing an untitled buffer discards it (no backing file) — drop its cached draft.
      if (isUntitled(path)) {
        clearDraft(path);
      } else {
        // File-backed txt draft: clear on explicit close (Don't Save / after Save).
        clearFileDraft(path);
        // Reopen-closed-tab (Ctrl+Shift+T): remember the closed file/web tab and KEEP its broker grant
        // alive so it can reopen without a fresh OS-level grant. The authorized set still shrinks —
        // just lazily: a grant is revoked when its entry is evicted past the bounded stack depth.
        if (!isWebTabKey(path)) {
          closedTabs.current = closedTabs.current.filter((e) => e.path !== path);
          closedTabs.current.push({ path });
          while (closedTabs.current.length > CLOSED_STACK_MAX) {
            const evicted = closedTabs.current.shift();
            if (evicted) void revokePath(evicted.path);
          }
        } else if (closingDoc?.web?.url) {
          closedTabs.current = closedTabs.current.filter((e) => e.path !== path);
          closedTabs.current.push({ path, url: closingDoc.web.url });
          if (closedTabs.current.length > CLOSED_STACK_MAX) closedTabs.current.shift();
        }
      }
      fingerprints.current.delete(path);
      // Drop the in-memory unsaved text so reopening a closed-without-saving file shows disk content
      // (not the discarded edits), and closed tabs don't accumulate in editsRef across the session.
      writeEdits((e) => {
        if (!(path in e)) return e;
        const n = { ...e };
        delete n[path];
        return n;
      });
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
      // Tear down any MDX component-import grants this tab minted (compile-time relative imports +
      // in-preview link clicks) — mirrors the HTML sub-page revocation above so an MDX grant doesn't
      // outlive its document until app exit.
      const mdxGrants = mdxGrantsRef.current[path];
      if (mdxGrants) {
        for (const sub of mdxGrants) void revokePath(sub);
        delete mdxGrantsRef.current[path];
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
    [writeEdits, setDocxDirty, clearImageDirty, htmlPagesRef, writeHtmlPages, setHtmlActivePage, setHtmlApplyNonce, mdxGrantsRef],
  );

  const doClose = useCallback(
    (path: string) => {
      const prevDocs = openDocsRef.current;
      const closingDoc = prevDocs.find((d) => d.path === path);
      const remaining = prevDocs.filter((d) => d.path !== path);
      const nextActive = pickNextActive(path, prevDocs, remaining, activationOrderRef.current);
      const at = activationOrderRef.current.indexOf(path);
      if (at !== -1) activationOrderRef.current.splice(at, 1);
      setOpenDocs((prev) => prev.filter((d) => d.path !== path));
      setActivePath((current) => (current === path ? nextActive : current));
      teardownDoc(path, closingDoc);
    },
    [setOpenDocs, setActivePath, teardownDoc],
  );

  // Ctrl+Shift+T: reopen the most-recently-closed file/web tab. The retained grant (see doClose) lets
  // a file reopen without a fresh OS grant; a web tab re-validates its URL through openLiveUrl.
  const reopenLastClosed = useCallback(() => {
    const entry = closedTabs.current.pop();
    if (!entry) return;
    if (entry.url) {
      void openLiveUrl(entry.url);
    } else if (openDocs.some((d) => d.path === entry.path)) {
      void activate(entry.path);
    } else {
      void open(entry.path).catch(() => {
        toast("Couldn't reopen — the file may have been removed", "info");
      });
    }
  }, [activate, open, openLiveUrl, openDocs]);

  const isDirty = useCallback(
    (doc: LoadedDocument) => {
      if (isWebDocument(doc)) return false;
      if (doc.format === "pdf") return false;
      if (doc.format === "docx") return docxDirtyRef.current.has(doc.path);
      if (doc.format === "image") return imageDirtyRef.current.has(doc.path);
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
    [docxDirtyRef, editsRef, imageDirtyRef, htmlPagesRef],
  );

  // Page to a neighbouring image in the same folder (Windows-Photos style): REPLACE the current
  // image tab's document in place — same tab slot, no pile-up — so scrolling a 200-image folder
  // never spawns 200 tabs. Guards: a current image with unsaved edits opens the neighbour as its own
  // tab instead (never silently discards edits); a neighbour already open elsewhere just activates.
  // The target path was pre-granted by `list_sibling_images`, so readDocument is authorized.
  const openImageSibling = useCallback(
    async (currentPath: string, targetPath: string) => {
      if (targetPath === currentPath) return;
      const cur = openDocs.find((d) => d.path === currentPath);
      if (cur && isDirty(cur)) {
        await open(targetPath);
        return;
      }
      if (openDocs.some((d) => d.path === targetPath)) {
        await activate(targetPath);
        return;
      }
      try {
        const loaded = await readDocument(targetPath);
        if (loaded.fingerprint) fingerprints.current.set(targetPath, loaded.fingerprint);
        setOpenDocs((prev) => prev.map((d) => (d.path === currentPath ? withTabKey(loaded, d.tabKey) : d)));
        setViews((v) => ({ ...v, [targetPath]: "preview" }));
        viewsRef.current[targetPath] = "preview";
        viewMetaRef.current[targetPath] = {};
        clearImageDirty(currentPath);
        await activate(targetPath);
        // Deliberately NOT recordRecent here: paging through a folder shouldn't flood the recent
        // list with every image scrolled past (only the file you explicitly opened is "recent").
        await syncPinned(loaded.path);
      } catch (e) {
        setError(errorMessage(e));
      }
    },
    [openDocs, isDirty, open, activate, clearImageDirty, syncPinned, setOpenDocs, setViews, viewsRef, viewMetaRef, withTabKey],
  );

  // Closing a tab with unsaved changes prompts Save / Don't Save / Cancel (Notepad/Word-style).
  const requestClose = useCallback(
    (path: string) => {
      const doc = openDocs.find((d) => d.path === path);
      if (doc && isDirty(doc)) {
        // txt (untitled + file-backed) persists edits to localStorage — close without prompting.
        if (doc.format === "txt") { doClose(path); return; }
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

  // Close every open tab in one shot. A tab "needs prompting" only if it has unsaved edits AND its
  // format actually shows a save dialog (docx/html/image — txt persists to localStorage and closes
  // silently, like single-close; web/pdf are never dirty). Everything else is torn down and removed in
  // a single functional setOpenDocs (a doClose loop would stale-close only one tab — the very bug this
  // fixes). Any prompting tabs stay open and the first one raises its unsaved-changes dialog; resolve
  // it and Close all again clears the next. No silent data loss, no stacked dialogs.
  const closeAll = useCallback(() => {
    const docs = [...openDocs];
    const needsPrompt = docs.filter((d) => isDirty(d) && d.format !== "txt");
    const closeNow = docs.filter((d) => !needsPrompt.includes(d));
    const closeNowPaths = new Set(closeNow.map((d) => d.path));
    for (const d of closeNow) teardownDoc(d.path, d);
    setOpenDocs((prev) => prev.filter((d) => !closeNowPaths.has(d.path)));
    if (needsPrompt.length) {
      setActivePath(needsPrompt[0].path);
      requestClose(needsPrompt[0].path);
    } else {
      setActivePath(null);
    }
  }, [openDocs, isDirty, teardownDoc, setOpenDocs, setActivePath, requestClose]);

  const onTxtChange = useCallback(
    (path: string, content: string, text: string) => {
      // Keystroke path: writeEditsLive mutates editsRef + notifies only this path's live subscribers
      // (the bottom-bar word-count/dirty and this tab's title) — App does NOT re-render. The save/dirty
      // path reads editsRef, so it always sees the latest text.
      writeEditsLive(path, text);
      // Untitled buffers: persist to draftKey so they restore on next launch.
      if (isUntitled(path)) {
        if (text === content) clearDraft(path);
        else writeDraft(path, text);
        return;
      }
      // File-backed txt (Notepad-style): persist edit + the disk base so we can detect stale drafts.
      if (text === content) clearFileDraft(path);
      else writeFileDraft(path, { base: content, text });
    },
    [writeEditsLive],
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
        const readableTarget = (await regrantSavedTarget(target)) ?? target;
        const loaded = await readDocument(readableTarget);
        if (loaded.fingerprint) fingerprints.current.set(target, loaded.fingerprint);
        releaseReplacedBackingPath(doc.path, target);
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? withTabKey(loaded, d.tabKey) : d)));
        setViews((v) => ({ ...v, [target]: v[doc.path] ?? "preview" }));
        clearImageDirty(doc.path);
        setActivePath(target);
        await recordRecent(loaded);
        await refreshLibrary();
        return target;
      } catch (e) {
        setError(errorMessage(e));
        return null;
      }
    },
    [clearImageDirty, refreshLibrary, releaseReplacedBackingPath, setActivePath, setOpenDocs, setViews, writeImagePayload, withTabKey],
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
          toast(`Saved ${baseName(doc.path)}`, "success");
          return doc.path;
        } catch (e) {
          const message = errorMessage(e);
          setError(message);
          logPerf("save:error", startedAt, message);
          return null;
        }
      }
      const text = editsRef.current[doc.path] ?? doc.content;
      if (isUntitled(doc.path)) return onSaveAsRef.current?.(doc) ?? null;
      try {
        const written = await writeDocument(doc.path, text, doc.encoding);
        selfSaved.current.add(doc.path);
        setTimeout(() => selfSaved.current.delete(doc.path), 500);
        refreshFingerprint(doc.path);
        clearDraft(doc.path);
        clearFileDraft(doc.path);
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? { ...d, content: text, encoding: written } : d)));
        writeEdits((e) => ({ ...e, [doc.path]: text }));
        logPerf("save:text", startedAt, doc.displayName);
        toast(`Saved ${baseName(doc.path)}`, "success");
        return doc.path;
      } catch (e) {
        const message = errorMessage(e);
        setError(message);
        logPerf("save:error", startedAt, message);
        return null;
      }
    },
    [writeEdits, editsRef, setOpenDocs, writeImagePayload, onImageSaveAs, imageSaver, refreshFingerprint],
  );

  // DOCX Save As: grab the live bytes from the editor, write them to a chosen path, then REPLACE the
  // active tab with the saved copy (mirrors text Save As — Word-style "you're now editing the new
  // file", not two tabs). Re-reading the saved file mints a fresh revocable stream token.
  const onDocxSaveAs = useCallback(
    async (doc: LoadedDocument, buffer?: ArrayBuffer): Promise<string | null> => {
      const ab = buffer ?? await docxSaver.current?.();
      if (!ab) return null;
      const target = await saveFileDialog(isUntitled(doc.path) ? untitledSaveName(editsRef.current[doc.path] ?? "", "docx") : baseName(doc.path), "docx");
      if (!target) return null;
      try {
        await writeDocumentBytes(target, ab);
        const readableTarget = (await regrantSavedTarget(target)) ?? target;
        markSelfSaved(readableTarget);
        const loaded = await readDocument(readableTarget);
        if (loaded.fingerprint) fingerprints.current.set(target, loaded.fingerprint);
        releaseReplacedBackingPath(doc.path, target);
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? withTabKey(loaded, d.tabKey) : d)));
        setViews((v) => ({ ...v, [target]: v[doc.path] ?? "preview" }));
        setDocxDirty((s) => {
          if (!s.has(doc.path)) return s;
          const n = new Set(s);
          n.delete(doc.path);
          return n;
        });
        setActivePath(target);
        await recordRecent(loaded);
        await refreshLibrary();
        return target;
      } catch (e) {
        setError(errorMessage(e));
        return null;
      }
    },
    [markSelfSaved, refreshLibrary, releaseReplacedBackingPath, setOpenDocs, setViews, setDocxDirty, setActivePath, withTabKey],
  );

  const onSaveAs = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      if (isWebDocument(doc)) return null;
      if (doc.format === "docx") return onDocxSaveAs(doc);
      if (doc.format === "image") return onImageSaveAs(doc);
      const text = editsRef.current[doc.path] ?? doc.content;
      const target = await saveFileDialog(isUntitled(doc.path) ? untitledSaveName(editsRef.current[doc.path] ?? "", doc.format === "mdx" ? "mdx" : doc.format) : baseName(doc.path), doc.format);
      if (!target) return null;
      try {
        const written = await writeDocument(target, text, doc.encoding);
        markSelfSaved(target); // suppress the watcher echo from our own write on the newly-watched target
        refreshFingerprint(target);
        releaseReplacedBackingPath(doc.path, target);
        const newDoc: LoadedDocument = { path: target, displayName: baseName(target), format: formatFromPath(target), content: text, encoding: written };
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? withTabKey(newDoc, d.tabKey) : d)));
        setViews((v) => ({ ...v, [target]: v[doc.path] ?? "preview" }));
        writeEdits((e) => {
          const n = { ...e };
          delete n[doc.path];
          n[target] = text;
          return n;
        });
        clearDraft(doc.path);
        clearFileDraft(doc.path);
        setActivePath(target);
        await recordRecent(newDoc);
        await refreshLibrary();
        toast(`Saved ${baseName(target)}`, "success");
        return target;
      } catch (e) {
        setError(errorMessage(e));
        return null;
      }
    },
    [refreshLibrary, markSelfSaved, releaseReplacedBackingPath, writeEdits, onDocxSaveAs, onImageSaveAs, editsRef, setOpenDocs, setViews, setActivePath, refreshFingerprint, withTabKey],
  );
  onSaveAsRef.current = onSaveAs;

  // ── HTML site sessions ──────────────────────────────────────────────────────────────────────
  // The navigated SUB-page buffers, their save/discard/dirty model, the page-aware close chooser, the
  // sub-page conflict flow, and sub-page reload reconciliation all live in useHtmlSession. The ENTRY
  // page still uses the shared text path above (edits + onSave). Dialog state stays here (above) so
  // requestClose can open the chooser before this hook is constructed.
  const { reloadHtmlSubpage, ...htmlSession } = useHtmlSession({
    openDocs,
    editsRef,
    writeEdits,
    htmlPagesRef,
    writeHtmlPages,
    htmlActivePage,
    setHtmlActivePage,
    setHtmlApplyNonce,
    htmlConfirm,
    setHtmlConfirm,
    htmlConflict,
    setHtmlConflict,
    onSave,
    doClose,
    markSelfSaved,
    setError,
  });

  const onEditImageExternal = useCallback((doc: LoadedDocument | null) => {
    if (doc?.format !== "image") return;
    void editImageExternal(doc.path).catch((e) => setError(errorMessage(e)));
  }, []);

  const onPrint = useCallback((doc: LoadedDocument | null) => {
    if (doc?.format === "web") {
      toast("Printing web tabs isn't supported yet", "info");
      return;
    }
    if (doc?.format === "pdf" && doc.assetUrl) {
      void printPdf(doc.assetUrl);
      return;
    }
    window.print();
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
      if (isUntitled(doc.path)) {
        const savedPath = await onDocxSaveAs(doc);
        if (savedPath) doClose(path);
        setConfirmClose(null);
        return;
      }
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
          setOpenDocs((prev) => prev.map((d) => (d.path === path ? withTabKey(loaded, d.tabKey) : d)));
          // Drop any cached edits for this path so the editor shows the on-disk content (clean).
          writeEdits((e) => {
            if (!(path in e)) return e;
            const n = { ...e };
            delete n[path];
            return n;
          });
        })
        .catch(() => {
          toast("Couldn't reload the changed file on disk", "info");
        });
    },
    [writeEdits, setOpenDocs, withTabKey],
  );

  const reload = useCallback(
    (path: string) => {
      if (isWebTabKey(path)) return;
      if (selfSaved.current.has(path)) return; // fast path: ignore our own write

      const applyReloadForPath = (p: string) => {
        const doc = openDocs.find((d) => d.path === p);
        if (doc) {
          if (isDirty(doc)) setConflict(p);
          else applyReload(p);
        } else {
          reloadHtmlSubpage(p);
        }
      };

      // Fingerprint check: if the stored post-save/post-read fingerprint matches the live one,
      // the change was ours — suppress even if the watcher echo arrived after the selfSaved TTL.
      const prev = fingerprints.current.get(path);
      if (prev) {
        void fileFingerprint(path).then((cur) => {
          if (cur && cur.mtimeMs === prev.mtimeMs && cur.size === prev.size) return;
          applyReloadForPath(path);
        }).catch(() => applyReloadForPath(path));
        return;
      }
      applyReloadForPath(path);
    },
    [openDocs, isDirty, applyReload, reloadHtmlSubpage],
  );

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
    restoreSession: settings.restoreSession,
  });

  const quitNow = useCallback(async () => {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().destroy();
  }, []);

  // Reads editsRef.current (a live ref). Keystrokes never re-render App; the expanded-sidebar rows +
  // the titlebar get LIVE untitled titles by subscribing to this doc's edit slice (LiveTitle/useEditText),
  // which re-renders just that label and re-invokes titleFor with the fresh ref value.
  const titleFor = useCallback(
    (doc: LoadedDocument) => (isWebDocument(doc) ? doc.displayName : isUntitled(doc.path) ? untitledTitle(editsRef.current[doc.path] ?? "") : displayTitle(doc.path)),
    [editsRef],
  );

  return {
    activate,
    open,
    openLiveUrl,
    openRecent,
    onOpenDialog,
    newDocument,
    duplicateAsDraft,
    requestClose,
    closeAll,
    reopenLastClosed,
    openImageSibling,
    onTxtChange,
    onSave,
    onSaveAs,
    onDocxSaveAs,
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
    setError,
    confirmClose,
    setConfirmClose,
    confirmQuit,
    setConfirmQuit,
    conflict,
    setConflict,
    reload,
    confirmSave,
    confirmDontSave,
    applyReload,
    quitNow,
    // HTML site sessions — dialog state owned here; behavior from useHtmlSession.
    htmlConfirm,
    htmlConflict,
    ...htmlSession,
    // MDX component-import grant tracking — reported by the resolver/preview frame, revoked in
    // teardownDoc above.
    trackMdxGrant,
  };
}

