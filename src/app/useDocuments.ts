import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  displayTitle,
  docTitle,
  isUntitled,
  untitledTitle,
  type LoadedDocument,
  type ViewMeta,
  type ViewMode,
} from "../documents/types";
import { isWebDocument, isWebTabKey } from "../documents/web/webUrl";
import { editImageExternal, revokePath } from "../state/tauriBridge";
import type { DocumentTabs } from "./useDocumentTabs";
import { bufferToBase64, createBlankDocxBuffer } from "../documents/docx/blankDocx";
import { clearDraft, clearFileDraft, writeDraft, writeFileDraft } from "./documentDrafts";
import { printPdf } from "./documentPrinting";
import { errorMessage } from "../state/errors";
import { useDocumentRuntimeEffects } from "./useDocumentRuntimeEffects";
import { useFormatDirtyState } from "./useFormatDirtyState";
import { useHtmlSession, type HtmlConfirmState, type HtmlConflictState } from "./useHtmlSession";
import { useDocumentLoader } from "./useDocumentLoader";
import { useDocumentSaver } from "./useDocumentSaver";
import { useDocumentWatcher, pickNextActive } from "./useDocumentWatcher";
import { useSettings } from "../settings/settings";
import { toast } from "../state/toastBus";

// Re-exported so the existing unit test (useDocuments.pickNextActive.test.ts) keeps importing this
// module without a signature change; the implementation now lives in useDocumentWatcher.ts.
export { pickNextActive };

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
 * The document lifecycle orchestrator: composes useDocumentLoader (open/read), useDocumentSaver
 * (save/save-as), and useDocumentWatcher (close/teardown/reopen + external-change reload) around the
 * shared `tabs` state and view-state/library setters (passed in to avoid a hook-ordering cycle).
 * Bodies are unchanged from when everything lived in one 862-line hook — this file now just wires the
 * pieces together and owns the state/refs genuinely shared across all three (fingerprints, the
 * open-docs/activation-order mirrors, and the dialog state the HTML session drives).
 */
export function useDocuments(deps: { tabs: DocumentTabs; viewState: ViewStateDeps; library: LibraryDeps }) {
  const { settings } = useSettings();
  const { openDocs, setOpenDocs, activePath, setActivePath, editsRef, writeEdits, writeEditsLive, docxDirtyRef, setDocxDirty, htmlPagesRef, writeHtmlPages, htmlActivePage, setHtmlActivePage, setHtmlApplyNonce, mdxGrantsRef, trackMdxGrant } = deps.tabs;
  const { setViews, viewsRef, viewMetaRef } = deps.viewState;
  const { refreshLibrary, syncPinned } = deps.library;

  const [error, setError] = useState<string | null>(null);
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

  const releaseReplacedBackingPath = useCallback((oldPath: string, newPath: string) => {
    if (oldPath === newPath || isUntitled(oldPath) || isWebTabKey(oldPath)) return;
    fingerprints.current.delete(oldPath);
    clearFileDraft(oldPath);
    void revokePath(oldPath);
  }, []);

  // markSelfSaved/refreshFingerprint are owned by useDocumentSaver, constructed below — but
  // useFormatDirtyState (docx/image dirty-set + onDocxSave/writeImagePayload) needs them and must be
  // constructed BEFORE useDocumentSaver (the saver takes writeImagePayload as a dep). Break the cycle
  // with a stable ref indirection: the ref is populated once the saver exists, and these thin
  // forwarding callbacks never change identity, so downstream memoization is unaffected.
  const saverHandlesRef = useRef<{ markSelfSaved: (path: string) => void; refreshFingerprint: (path: string) => void }>({
    markSelfSaved: () => {},
    refreshFingerprint: () => {},
  });
  const markSelfSavedForward = useCallback((path: string) => saverHandlesRef.current.markSelfSaved(path), []);
  const refreshFingerprintForward = useCallback((path: string) => saverHandlesRef.current.refreshFingerprint(path), []);

  const { docxSaver, imageSaver, imageDirtyRef, onDocxSave, onDocxChange, onImageChange, clearImageDirty, writeImagePayload } = useFormatDirtyState({
    setError,
    setDocxDirty,
    markSelfSaved: markSelfSavedForward,
    refreshFingerprint: refreshFingerprintForward,
  });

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

  const loader = useDocumentLoader({
    openDocs,
    setOpenDocs,
    setViews,
    viewsRef,
    viewMetaRef,
    writeEdits,
    setError,
    setActivePath,
    fingerprints,
    refreshLibrary,
    syncPinned,
    isDirty,
    clearImageDirty,
    withTabKey,
  });
  const { activate, open, openLiveUrl, openRecent, onOpenDialog, openImageSibling } = loader;

  const saver = useDocumentSaver({
    editsRef,
    writeEdits,
    setDocxDirty,
    setOpenDocs,
    setActivePath,
    setViews,
    setError,
    fingerprints,
    refreshLibrary,
    imageSaver,
    docxSaver,
    clearImageDirty,
    writeImagePayload,
    releaseReplacedBackingPath,
    withTabKey,
  });
  const { onSave, onSaveAs, onDocxSaveAs, markSelfSaved, refreshFingerprint, selfSaved } = saver;
  saverHandlesRef.current.markSelfSaved = markSelfSaved;
  saverHandlesRef.current.refreshFingerprint = refreshFingerprint;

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

  // doClose (from useDocumentWatcher, constructed below) and reloadHtmlSubpage (from useHtmlSession,
  // constructed here) are mutually dependent, exactly as in the original single-hook version — broken
  // with the same stable-ref-forwarding pattern used above.
  const doCloseRef = useRef<(path: string) => void>(() => {});
  const doCloseForward = useCallback((path: string) => doCloseRef.current(path), []);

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
    doClose: doCloseForward,
    markSelfSaved,
    setError,
  });

  const watcher = useDocumentWatcher({
    openDocs,
    openDocsRef,
    activationOrderRef,
    setOpenDocs,
    setActivePath,
    activePath,
    writeEdits,
    setDocxDirty,
    htmlPagesRef,
    writeHtmlPages,
    setHtmlActivePage,
    setHtmlApplyNonce,
    mdxGrantsRef,
    clearImageDirty,
    isDirty,
    openLiveUrl,
    activate,
    open,
    fingerprints,
    selfSaved,
    reloadHtmlSubpage,
    setHtmlConfirm,
    setConfirmClose,
    confirmClose,
    setConflict,
    onSave,
    onDocxSave,
    docxSaver,
    onDocxSaveAs,
    withTabKey,
  });
  const { doClose, reopenLastClosed, requestClose, closeAll, confirmSave, confirmDontSave, applyReload, reload } = watcher;
  doCloseRef.current = doClose;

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
