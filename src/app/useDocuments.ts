import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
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
import { editImageExternal, printCurrentWebview, revokePath } from "../state/tauriBridge";
import type { DocumentTabs } from "./useDocumentTabs";
import { bufferToBase64, createBlankDocxBuffer } from "../documents/docx/blankDocx";
import {
  clearDraft,
  clearFileDraft,
  flushDraft,
  flushDrafts,
  writeDraftDebounced,
  writeFileDraftDebounced,
} from "./documentDrafts";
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
import { logError, logEvent } from "../state/diagnostics";
import { editableImageOutputForPath } from "../documents/image/imageSave";
import {
  captureSetupRecovery,
  clearSetupRecoverySnapshot,
  loadSetupRecoverySnapshot,
  saveSetupRecoverySnapshot,
} from "./setupRecovery";
import { createBlockDraftRegistry } from "./blockDrafts";
import type { BlockDraftIntent } from "./blockDrafts";
import { resolveAllDrafts, resolveDocumentDrafts } from "./draftResolution";

const AUTO_SAVE_DELAY_MS = 1000;
const EMPTY_PENDING_SAVE_PATHS: ReadonlySet<string> = new Set();

// Re-exported so the existing unit test (useDocuments.pickNextActive.test.ts) keeps importing this
// module without a signature change; the implementation now lives in useDocumentWatcher.ts.
export { pickNextActive };

interface ViewStateDeps {
  setViews: Dispatch<SetStateAction<Record<string, ViewMode>>>;
  viewsRef: MutableRefObject<Record<string, ViewMode>>;
  viewMetaRef: MutableRefObject<Record<string, ViewMeta>>;
  dropViewState: (path: string) => void;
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
export function useDocuments(deps: {
  tabs: DocumentTabs;
  viewState: ViewStateDeps;
  library: LibraryDeps;
  blockDrafts?: import("./blockDrafts").BlockDraftRegistry;
}) {
  const [internalDrafts] = useState(() => createBlockDraftRegistry());
  const blockDrafts = deps.blockDrafts ?? internalDrafts;
  const { settings } = useSettings();
  const {
    openDocs,
    setOpenDocs,
    activePath,
    setActivePath,
    editsRef,
    writeEdits,
    writeEditsLive,
    docxDirtyRef,
    setDocxDirty,
    pdfDirtyRef,
    setPdfDirty,
    imageDirtyRef,
    setImageDirty,
    htmlPagesRef,
    writeHtmlPages,
    htmlActivePage,
    setHtmlActivePage,
    setHtmlApplyNonce,
    mdxGrantsRef,
    trackMdxGrant,
  } = deps.tabs;
  const { setViews, viewsRef, viewMetaRef } = deps.viewState;
  const { refreshLibrary, syncPinned } = deps.library;

  const [error, setError] = useState<string | null>(null);
  const [openingPath, setOpeningPath] = useState<string | null>(null);
  // True while the launch effect's session restore is in flight (file-backed tabs loading,
  // active tab being chosen). App.tsx renders a small "Restoring session…" indicator in the
  // active-pane slot while true so the user sees feedback instead of a blank pane that reads
  // as "the app isn't loaded". Starts false so the first render shows the EmptyState (or the
  // active doc) — the launch effect flips it true on entry, false in `finally` on exit.
  const [restoringSession, setRestoringSession] = useState(false);
  const untitledSeq = useRef(1);
  const hydrated = useRef(false); // becomes true once the launch restore has read the saved session
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null); // file changed on disk while dirty
  // Close All bulk chooser: snapshots ordered affected paths (sorted dirty tabs) plus full ordered
  // snapshot so Save All/Don't Save can close clean tabs only after the dirty queue succeeds.
  const [confirmCloseAll, setConfirmCloseAll] = useState<{
    orderedPaths: string[];
    affectedPaths: string[];
  } | null>(null);
  // HTML session dialogs: the page-aware close/save chooser, and a sub-page on-disk conflict. State
  // lives here (not in useHtmlSession) because requestClose opens the chooser before that hook runs.
  const [htmlConfirm, setHtmlConfirm] = useState<HtmlConfirmState>(null);
  const [htmlConflict, setHtmlConflict] = useState<HtmlConflictState>(null);
  // Last-seen on-disk fingerprint per open file, captured at read/save time and compared on
  // activation to catch background-tab edits the active-file-only watcher can't see.
  const fingerprints = useRef<Map<string, { mtimeMs: number; size: number }>>(new Map());
  const tabSeq = useRef(1);
  const openDocsRef = useRef(openDocs);
  const activePathRef = useRef(activePath);
  const autoSaveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const autoSaveSchedulerRef = useRef<(path: string) => void>(() => {});
  const queueAutoSave = useCallback((path: string) => autoSaveSchedulerRef.current(path), []);

  useEffect(() => {
    openDocsRef.current = openDocs;
  }, [openDocs]);
  activePathRef.current = activePath;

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
  const saverHandlesRef = useRef<{
    markSelfSaved: (path: string) => void;
    refreshFingerprint: (path: string) => void;
  }>({
    markSelfSaved: () => {},
    refreshFingerprint: () => {},
  });
  const markSelfSavedForward = useCallback(
    (path: string) => saverHandlesRef.current.markSelfSaved(path),
    [],
  );
  const refreshFingerprintForward = useCallback(
    (path: string) => saverHandlesRef.current.refreshFingerprint(path),
    [],
  );

  const {
    docxSaver,
    imageSaver,
    docxSaversRef,
    pdfSaversRef,
    pdfSavePlansRef,
    imageSaversRef,
    onDocxSave: persistDocx,
    onDocxChange,
    onPdfDirtyChange,
    onImageChange,
    clearImageDirty,
    restoreImageDirty,
    writeImagePayload,
  } = useFormatDirtyState({
    setError,
    setDocxDirty,
    setPdfDirty,
    setImageDirty,
    markSelfSaved: markSelfSavedForward,
    refreshFingerprint: refreshFingerprintForward,
    onDirty: queueAutoSave,
  });

  const hasModifiedDraft = useCallback(
    (path: string) => blockDrafts.snapshotModified(path).length > 0,
    [blockDrafts],
  );

  const snapshotModified = useCallback(
    (path?: string) => blockDrafts.snapshotModified(path),
    [blockDrafts],
  );

  const isDirty = useCallback(
    (doc: LoadedDocument) => {
      if (isWebDocument(doc)) return false;
      if (doc.format === "pdf") return pdfDirtyRef.current.has(doc.path);
      // An open block draft counts as unsaved work (close/quit must resolve it).
      if (hasModifiedDraft(doc.path)) return true;
      if (doc.format === "docx") return docxDirtyRef.current.has(doc.path);
      if (doc.format === "image") return imageDirtyRef.current.has(doc.path);
      // Read the synchronous mirrors so a save/close in the same tick as a keystroke sees the latest
      // text. Reactivity is preserved because every edit also calls a setter, which re-renders.
      const entryDirty = (editsRef.current[doc.path] ?? doc.content) !== doc.content;
      if (doc.format === "html") {
        if (entryDirty) return true;
        // An HTML tab is also dirty if any navigated sub-page in its session has unsaved edits.
        const session = htmlPagesRef.current[doc.path];
        if (session)
          for (const p in session) if (session[p].edited !== session[p].original) return true;
        return false;
      }
      return entryDirty;
    },
    [hasModifiedDraft, docxDirtyRef, pdfDirtyRef, editsRef, imageDirtyRef, htmlPagesRef],
  );

  const setupPreparingRef = useRef(false);
  const prepareSetupRecovery = useCallback(async () => {
    if (setupPreparingRef.current) return;
    setupPreparingRef.current = true;
    try {
      // Setup replacement resolves every open block draft before snapshotting, so the recovery
      // snapshot carries committed source — never a half-typed draft.
      const outcome = await resolveAllDrafts(blockDrafts, "setup-replacement", "done");
      if (outcome !== "resolved") {
        setupPreparingRef.current = false;
        setError("Setup could not preserve an open block edit.");
        return;
      }
      const snapshot = await captureSetupRecovery({
        openDocs: openDocsRef.current,
        activePath: activePathRef.current,
        views: viewsRef.current,
        isDirty,
        editsRef,
        htmlPagesRef,
        docxSaversRef,
        imageSaversRef,
      });
      await saveSetupRecoverySnapshot(snapshot);
      await getCurrentWindow().destroy();
    } catch (e) {
      setupPreparingRef.current = false;
      setError(`Setup could not preserve unsaved changes: ${errorMessage(e)}`);
    }
  }, [docxSaversRef, editsRef, htmlPagesRef, imageSaversRef, isDirty, viewsRef, blockDrafts]);

  const restoreSetupRecovery = useCallback(async (): Promise<string | null> => {
    const snapshot = await loadSetupRecoverySnapshot();
    if (!snapshot) return null;
    try {
      const restored = snapshot.documents.map((entry) => {
        const document = { ...entry.document } as LoadedDocument;
        if (entry.document.format === "docx") {
          if (!entry.binary?.base64)
            throw new Error(`Recovery data is missing for ${entry.document.displayName}.`);
          document.content = entry.binary.base64;
        } else if (entry.document.format === "image") {
          if (!entry.binary?.base64 || !entry.binary.mime)
            throw new Error(`Recovery data is missing for ${entry.document.displayName}.`);
          document.content = `data:${entry.binary.mime};base64,${entry.binary.base64}`;
        }
        return { entry, document };
      });

      setOpenDocs((prev) => {
        let next = prev;
        for (const { document } of restored) {
          const existing = next.find((candidate) => candidate.path === document.path);
          const recovered = withTabKey(document, existing?.tabKey);
          next = existing
            ? next.map((candidate) => (candidate.path === document.path ? recovered : candidate))
            : [...next, recovered];
        }
        return next;
      });
      writeEdits((prev) => {
        const next = { ...prev };
        for (const { entry, document } of restored) {
          if (entry.editedText !== undefined) next[document.path] = entry.editedText;
        }
        return next;
      });
      writeHtmlPages((prev) => {
        const next = { ...prev };
        for (const { entry, document } of restored) {
          if (entry.htmlPages) next[document.path] = entry.htmlPages;
        }
        return next;
      });
      setViews((prev) => {
        const next = { ...prev };
        for (const { entry, document } of restored) {
          if (entry.view) next[document.path] = entry.view;
        }
        viewsRef.current = next;
        return next;
      });
      setDocxDirty((prev) => {
        const next = new Set(prev);
        for (const { document } of restored)
          if (document.format === "docx") next.add(document.path);
        return next;
      });
      for (const { document } of restored) {
        if (document.format === "image") restoreImageDirty(document.path);
        if (document.fingerprint) fingerprints.current.set(document.path, document.fingerprint);
      }
      const restoredPaths = new Set(restored.map(({ document }) => document.path));
      const active =
        snapshot.activePath && restoredPaths.has(snapshot.activePath)
          ? snapshot.activePath
          : activePathRef.current
            ? null
            : (restored[0]?.document.path ?? null);
      await clearSetupRecoverySnapshot();
      return active;
    } catch (e) {
      setError(`Setup recovery could not be restored: ${errorMessage(e)}`);
      return null;
    }
  }, [
    restoreImageDirty,
    setDocxDirty,
    setOpenDocs,
    setViews,
    viewsRef,
    withTabKey,
    writeEdits,
    writeHtmlPages,
  ]);

  const loader = useDocumentLoader({
    openDocs,
    setOpenDocs,
    setViews,
    viewsRef,
    viewMetaRef,
    writeEdits,
    setError,
    setOpeningPath,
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
    imageSaversRef,
    docxSaver,
    docxSaversRef,
    pdfSaversRef,
    pdfSavePlansRef,
    setPdfDirty,
    pdfDirtyRef,
    clearImageDirty,
    writeImagePayload,
    releaseReplacedBackingPath,
    withTabKey,
    blockDrafts,
  });
  const {
    onSave,
    onSaveAs,
    onDocxSaveAs,
    markSelfSaved,
    refreshFingerprint,
    selfSaved,
    pendingSavePaths: saverPendingSavePaths = EMPTY_PENDING_SAVE_PATHS,
  } = saver;
  const pendingDocxSaveCounts = useRef<Map<string, number>>(new Map());
  const [pendingDocxSavePaths, setPendingDocxSavePaths] = useState<Set<string>>(() => new Set());
  const pendingHtmlSaveCounts = useRef<Map<string, number>>(new Map());
  const [pendingHtmlSavePaths, setPendingHtmlSavePaths] = useState<Set<string>>(() => new Set());
  const onHtmlSaveActivity = useCallback((entryPath: string, delta: 1 | -1) => {
    const nextCount = Math.max(0, (pendingHtmlSaveCounts.current.get(entryPath) ?? 0) + delta);
    if (nextCount > 0) pendingHtmlSaveCounts.current.set(entryPath, nextCount);
    else pendingHtmlSaveCounts.current.delete(entryPath);
    setPendingHtmlSavePaths((prev) => {
      if (nextCount > 0 === prev.has(entryPath)) return prev;
      const next = new Set(prev);
      if (nextCount > 0) next.add(entryPath);
      else next.delete(entryPath);
      return next;
    });
  }, []);
  const onDocxSave = useCallback(
    async (path: string, buffer: ArrayBuffer) => {
      pendingDocxSaveCounts.current.set(path, (pendingDocxSaveCounts.current.get(path) ?? 0) + 1);
      setPendingDocxSavePaths((prev) => (prev.has(path) ? prev : new Set(prev).add(path)));
      try {
        await persistDocx(path, buffer);
      } finally {
        const remaining = (pendingDocxSaveCounts.current.get(path) ?? 1) - 1;
        if (remaining > 0) pendingDocxSaveCounts.current.set(path, remaining);
        else {
          pendingDocxSaveCounts.current.delete(path);
          setPendingDocxSavePaths((prev) => {
            if (!prev.has(path)) return prev;
            const next = new Set(prev);
            next.delete(path);
            return next;
          });
        }
      }
    },
    [persistDocx],
  );
  const pendingSavePaths = useMemo(
    () => new Set([...saverPendingSavePaths, ...pendingDocxSavePaths, ...pendingHtmlSavePaths]),
    [saverPendingSavePaths, pendingDocxSavePaths, pendingHtmlSavePaths],
  );
  saverHandlesRef.current.markSelfSaved = markSelfSaved;
  saverHandlesRef.current.refreshFingerprint = refreshFingerprint;

  // T2-1 data-loss guard, explicit save path: flush any pending debounced draft write for this doc
  // before saving. Save itself reads the live editsRef (always current, unaffected by the draft
  // debounce), so this isn't required for save correctness — it just guarantees the recovery draft
  // in localStorage can't hold text older than what's about to hit disk if something inspects it
  // mid-save. clearDraft/clearFileDraft (called after a successful save) already cancel the pending
  // write outright, so this and that together fully close the window.
  const onSaveFlushed = useCallback(
    (doc: LoadedDocument, options?: { silent?: boolean }) => {
      flushDraft(doc.path);
      return onSave(doc, options);
    },
    [onSave],
  );
  const onSaveAsFlushed = useCallback(
    (doc: LoadedDocument) => {
      flushDraft(doc.path);
      return onSaveAs(doc);
    },
    [onSaveAs],
  );

  const newDocument = useCallback(
    (format: "txt" | "md" | "docx" = "txt") => {
      const path = `untitled:${untitledSeq.current++}`;
      const content = format === "docx" ? bufferToBase64(createBlankDocxBuffer()) : "";
      const doc: LoadedDocument = withTabKey({
        path,
        displayName: docTitle(path),
        format,
        content,
      });
      setOpenDocs((prev) => [...prev, doc]);
      if (format !== "docx") writeEdits((e) => ({ ...e, [path]: "" }));
      setViews((v) => ({ ...v, [path]: "preview" }));
      setActivePath(path);
    },
    [writeEdits, setOpenDocs, setViews, setActivePath, withTabKey],
  );

  // Duplicate a document's text into a new, never-saved draft (Word-style "make a copy") — leaves the
  // original untouched on disk; the copy is a scratch buffer the user can edit and Save As later.
  const duplicateAsDraft = useCallback(
    (text: string, toastMsg = "Duplicated as a draft") => {
      const path = `untitled:${untitledSeq.current++}`;
      const doc: LoadedDocument = withTabKey({
        path,
        displayName: docTitle(path),
        format: "txt",
        content: "",
      });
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
      queueAutoSave(path);
      // Untitled buffers: persist to draftKey so they restore on next launch. The write is debounced
      // (T2-1) — clearDraft cancels any pending debounced write so an equal-to-saved edit can't be
      // resurrected by a stale write landing after the clear.
      if (isUntitled(path)) {
        if (text === content) clearDraft(path);
        else writeDraftDebounced(path, text);
        return;
      }
      // File-backed txt (Notepad-style): persist edit + the disk base so we can detect stale drafts.
      if (text === content) clearFileDraft(path);
      else writeFileDraftDebounced(path, { base: content, text });
    },
    [queueAutoSave, writeEditsLive],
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
  const htmlSession = useHtmlSession({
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
    onDirty: queueAutoSave,
    onSaveActivity: onHtmlSaveActivity,
    blockDrafts,
  });
  const { reloadHtmlSubpage } = htmlSession;

  const scheduleAutoSave = useCallback(
    (path: string) => {
      const prior = autoSaveTimers.current.get(path);
      if (prior) clearTimeout(prior);
      autoSaveTimers.current.delete(path);
      if (!settings.autoSave || isUntitled(path)) return;
      const timer = setTimeout(() => {
        autoSaveTimers.current.delete(path);
        const doc = openDocsRef.current.find((candidate) => candidate.path === path);
        if (!doc || !isDirty(doc)) return;
        if (doc.format === "docx") {
          // The imperative DOCX saver belongs to the active mounted bridge. Never risk using another
          // tab's bridge if the user switched tabs during the idle delay.
          if (activePathRef.current !== path) return;
          void docxSaver.current?.().then((buffer) => {
            if (buffer) void onDocxSave(path, buffer);
          });
          return;
        }
        if (doc.format === "image") {
          if (activePathRef.current !== path || !editableImageOutputForPath(path)) return;
          void onSave(doc, { silent: true, resolveDrafts: false });
          return;
        }
        if (doc.format === "html") {
          void htmlSession.saveAllHtmlPages(path, { silent: true });
          return;
        }
        void onSave(doc, { silent: true, resolveDrafts: false });
      }, AUTO_SAVE_DELAY_MS);
      autoSaveTimers.current.set(path, timer);
    },
    [docxSaver, htmlSession.saveAllHtmlPages, isDirty, onDocxSave, onSave, settings.autoSave],
  );
  autoSaveSchedulerRef.current = scheduleAutoSave;

  useEffect(() => {
    if (settings.autoSave) {
      for (const doc of openDocs) if (isDirty(doc)) scheduleAutoSave(doc.path);
      return;
    }
    for (const timer of autoSaveTimers.current.values()) clearTimeout(timer);
    autoSaveTimers.current.clear();
  }, [isDirty, openDocs, scheduleAutoSave, settings.autoSave]);

  // DOCX and image exporters are registered by their active viewer. If a user switches tabs during
  // the idle delay, their timer intentionally skips that unsafe save; retry when the tab becomes
  // active again so autosave does not remain stranded behind the active-viewer guard.
  useEffect(() => {
    if (!settings.autoSave || !activePath) return;
    const active = openDocs.find((doc) => doc.path === activePath);
    if (active && isDirty(active)) scheduleAutoSave(active.path);
  }, [activePath, isDirty, openDocs, scheduleAutoSave, settings.autoSave]);

  useEffect(
    () => () => {
      for (const timer of autoSaveTimers.current.values()) clearTimeout(timer);
      autoSaveTimers.current.clear();
    },
    [],
  );

  // T2-1 data-loss guard: onTxtChange's draft writes are debounced (~400ms). If the window/process goes
  // away before a pending write's timer fires, that in-flight edit would be lost from the recovery
  // draft (the live in-memory editsRef is what save/close actually use, so this only protects the
  // startup-restore draft, not save correctness). Flush synchronously on both signals — beforeunload
  // covers window close/reload, visibilitychange-hidden also covers OS-level app switch/minimize/quit
  // paths that don't reliably fire beforeunload in a Tauri webview.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      flushDrafts();
      // Browser close guard: block navigation if any file-backed dirty doc or modified block draft exists.
      const hasUnsavedWork = openDocsRef.current.some((doc) => isDirty(doc));
      if (hasUnsavedWork) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushDrafts();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isDirty]);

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
    docxSaversRef,
    onDocxSaveAs,
    withTabKey,
    blockDrafts,
    saveHtmlAll: htmlSession.saveAllHtmlPages,
    dropViewState: deps.viewState.dropViewState,
  });
  const {
    doClose,
    reopenLastClosed,
    requestClose,
    confirmSave,
    confirmDontSave,
    applyReload,
    reload,
    teardownDoc,
  } = watcher;
  doCloseRef.current = doClose;

  // Close All: one operation per spec. Snapshot ordered affected paths. If any dirty
  // (isDirty includes modified block drafts), open the bulk Save/Don't Save/Cancel
  // chooser instead of auto-saving. The dialog lists ordered dirty docs; Save All
  // resolves each draft with Done then persists sequentially, stopping on first
  // failure/cancel (no teardown for remaining). Don't Save discards drafts then
  // closes all. Cancel stays. Clean tabs close only via the chooser's Save/Don't
  // Save path — they are not torn down before the user decides.
  const closeAllInProgress = useRef(false);
  const closeAll = useCallback(() => {
    if (closeAllInProgress.current) return;
    if (confirmCloseAll) return; // dialog already open
    const ordered = [...openDocsRef.current].sort((a, b) => a.path.localeCompare(b.path));
    if (ordered.length === 0) return;
    const affected = ordered.filter((doc) => isDirty(doc));
    if (affected.length === 0) {
      for (const doc of ordered) teardownDoc(doc.path, doc);
      const orderedSet = new Set(ordered.map((d) => d.path));
      setOpenDocs((prev) => prev.filter((d) => !orderedSet.has(d.path)));
      setActivePath(null);
      return;
    }
    setConfirmCloseAll({
      orderedPaths: ordered.map((d) => d.path),
      affectedPaths: affected.map((d) => d.path),
    });
  }, [isDirty, teardownDoc, setOpenDocs, setActivePath, confirmCloseAll]);

  const confirmCloseAllSaveAll = useCallback(async () => {
    const snapshot = confirmCloseAll;
    if (!snapshot) return;
    if (closeAllInProgress.current) return;
    closeAllInProgress.current = true;
    setConfirmCloseAll(null);
    try {
      const { orderedPaths, affectedPaths } = snapshot;
      // Save each affected doc in snapshot order (already sorted)
      for (const path of affectedPaths) {
        const doc = openDocsRef.current.find((d) => d.path === path);
        if (!doc) continue;
        // Save = Done then persist. Resolve draft first; a stale/failed Done blocks the write.
        if (blockDrafts.snapshotModified(path).length > 0) {
          const outcome = await resolveDocumentDrafts(blockDrafts, path, "close-all", "done");
          if (outcome !== "resolved") {
            toast(`Close All cancelled — could not save ${doc.displayName}`, "error");
            return;
          }
        }
        if (doc.format === "html") {
          const ok = await htmlSession.saveAllHtmlPages(path);
          if (!ok) {
            toast(`Close All cancelled — could not save ${doc.displayName}`, "error");
            return;
          }
        } else if (doc.format === "docx") {
          if (isUntitled(doc.path)) {
            const savedPath = await onDocxSaveAs(doc);
            if (!savedPath) {
              toast(`Close All cancelled — could not save ${doc.displayName}`, "error");
              return;
            }
            const newDoc = openDocsRef.current.find((d) => d.path === savedPath) ?? {
              ...doc,
              path: savedPath,
            };
            teardownDoc(savedPath, newDoc as typeof doc);
            // Remove both old untitled path (if still present) and new saved path in one update
            setOpenDocs((prev) => prev.filter((d) => d.path !== path && d.path !== savedPath));
            continue;
          }
          const ab = await (docxSaversRef.current.get(path) ?? docxSaver.current)?.();
          if (ab) {
            await onDocxSave(path, ab);
          } else {
            toast(`Close All cancelled — could not save ${doc.displayName}`, "error");
            return;
          }
        } else if (doc.format === "image") {
          const saved = await onSaveFlushed(doc);
          if (!saved) {
            toast(`Close All cancelled — could not save ${doc.displayName}`, "error");
            return;
          }
          if (isUntitled(doc.path) && typeof saved === "string" && saved !== path) {
            const newDoc = openDocsRef.current.find((d) => d.path === saved) ?? {
              ...doc,
              path: saved,
            };
            teardownDoc(saved, newDoc as typeof doc);
            setOpenDocs((prev) => prev.filter((d) => d.path !== path && d.path !== saved));
            continue;
          }
        } else {
          const saved = await onSaveFlushed(doc);
          if (!saved) {
            toast(`Close All cancelled — could not save ${doc.displayName}`, "error");
            return;
          }
          if (isUntitled(doc.path) && typeof saved === "string" && saved !== path) {
            const newDoc = openDocsRef.current.find((d) => d.path === saved) ?? {
              ...doc,
              path: saved,
            };
            teardownDoc(saved, newDoc as typeof doc);
            setOpenDocs((prev) => prev.filter((d) => d.path !== path && d.path !== saved));
            continue;
          }
        }
        teardownDoc(path, doc);
        setOpenDocs((prev) => prev.filter((d) => d.path !== path));
      }
      // All affected saved; now close clean tabs in one batch
      const cleanPaths = orderedPaths.filter((p) => !affectedPaths.includes(p));
      for (const p of cleanPaths) {
        const doc = openDocsRef.current.find((d) => d.path === p);
        if (doc) teardownDoc(p, doc);
      }
      if (cleanPaths.length > 0) {
        const cleanSet = new Set(cleanPaths);
        setOpenDocs((prev) => prev.filter((d) => !cleanSet.has(d.path)));
      }
      setActivePath(null);
    } finally {
      closeAllInProgress.current = false;
    }
  }, [
    confirmCloseAll,
    blockDrafts,
    htmlSession,
    onSaveFlushed,
    docxSaver,
    docxSaversRef,
    onDocxSave,
    onDocxSaveAs,
    teardownDoc,
    setOpenDocs,
    setActivePath,
  ]);

  const confirmCloseAllDontSave = useCallback(async () => {
    const snapshot = confirmCloseAll;
    if (!snapshot) return;
    if (closeAllInProgress.current) return;
    closeAllInProgress.current = true;
    setConfirmCloseAll(null);
    try {
      const { orderedPaths, affectedPaths } = snapshot;
      for (const path of affectedPaths) {
        if (blockDrafts.snapshotModified(path).length > 0) {
          await resolveDocumentDrafts(blockDrafts, path, "close-all", "discard");
        }
      }
      for (const p of orderedPaths) {
        const doc = openDocsRef.current.find((d) => d.path === p);
        if (doc) teardownDoc(p, doc);
      }
      const orderedSet = new Set(orderedPaths);
      setOpenDocs((prev) => prev.filter((d) => !orderedSet.has(d.path)));
      setActivePath(null);
    } finally {
      closeAllInProgress.current = false;
    }
  }, [confirmCloseAll, blockDrafts, teardownDoc, setOpenDocs, setActivePath]);

  const confirmCloseAllCancel = useCallback(() => {
    setConfirmCloseAll(null);
  }, []);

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
      void printPdf(doc.assetUrl)
        .then((printed) => {
          if (printed) return;
          logError("print:failed", "pdf");
          toast("Couldn't open print dialog", "error");
        })
        .catch((e) => {
          logError("print:failed", `pdf: ${errorMessage(e)}`);
          toast("Couldn't open print dialog", "error");
        });
      return;
    }
    if (!window.dispatchEvent(new Event("viewright:print", { cancelable: true }))) return;
    // Frame previews claim print above; native documents use the window-level print command.
    logEvent("print:requested", doc?.format ?? "unknown");
    void printCurrentWebview().then((printed) => {
      if (printed) return;
      logError("print:failed");
      toast("Couldn't open print dialog", "error");
    });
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
    prepareSetupRecovery,
    restoreSetupRecovery,
    restoreSession: settings.restoreSession,
    setRestoringSession,
    blockDrafts,
  });

  const quitNow = useCallback(async () => {
    await getCurrentWindow().destroy();
  }, []);

  // Save All before quit: snapshot ordered affected paths, resolve/save every affected
  // document+page in sequence; quit only after every Done + disk write succeeds. Any failure
  // cancels the quit with the tab still open. Single sequential operation per spec.
  const quitSaveAll = useCallback(async () => {
    const ordered = [...openDocsRef.current]
      .filter((doc) => isDirty(doc))
      .sort((a, b) => a.path.localeCompare(b.path));
    // Ensure block-draft ordering is respected: snapshotModified is already sorted by identity key,
    // but ordering the doc list by path matches that deterministic order for the document-level loop.
    for (const doc of ordered) {
      if (doc.format === "html") {
        const ok = await htmlSession.saveAllHtmlPages(doc.path);
        if (!ok) {
          toast(`Quit cancelled — could not save ${doc.displayName}`, "error");
          return;
        }
      } else if (doc.format === "docx") {
        const buffer = await (docxSaversRef.current.get(doc.path) ?? docxSaver.current)?.();
        let saved: string | null = null;
        if (isUntitled(doc.path)) saved = await onDocxSaveAs(doc, buffer ?? undefined);
        else if (buffer) {
          await onDocxSave(doc.path, buffer);
          saved = doc.path;
        }
        if (!saved) {
          toast(`Quit cancelled — could not save ${doc.displayName}`, "error");
          return;
        }
      } else {
        const saved = await onSaveFlushed(doc);
        if (!saved) {
          toast(`Quit cancelled — could not save ${doc.displayName}`, "error");
          return;
        }
      }
    }
    await quitNow();
  }, [
    htmlSession.saveAllHtmlPages,
    isDirty,
    onSaveFlushed,
    quitNow,
    docxSaversRef,
    docxSaver,
    onDocxSaveAs,
    onDocxSave,
  ]);

  // Quit without saving: discard every open block draft, then quit (whole-document edits are
  // dropped by the existing dirty-state semantics).
  const quitDiscardAll = useCallback(async () => {
    for (const draft of blockDrafts.snapshotModified())
      await blockDrafts.resolve(draft.identity, "quit", "discard");
    await quitNow();
  }, [blockDrafts, quitNow]);

  // Draft-confirm dialog (view changes with a modified draft): Done commits, Discard drops,
  // Cancel stays on the current view with the editor open.
  const [draftConfirm, setDraftConfirm] = useState<{
    documentPath: string;
    intent: BlockDraftIntent;
    onResolved: () => void;
  } | null>(null);
  const confirmDraftDone = useCallback(async () => {
    const c = draftConfirm;
    if (!c) return;
    setDraftConfirm(null);
    const outcome = await resolveDocumentDrafts(blockDrafts, c.documentPath, c.intent, "done");
    if (outcome === "resolved") c.onResolved();
  }, [draftConfirm, blockDrafts]);
  const confirmDraftDiscard = useCallback(async () => {
    const c = draftConfirm;
    if (!c) return;
    setDraftConfirm(null);
    const outcome = await resolveDocumentDrafts(blockDrafts, c.documentPath, c.intent, "discard");
    if (outcome === "resolved") c.onResolved();
  }, [draftConfirm, blockDrafts]);
  const confirmDraftCancel = useCallback(() => setDraftConfirm(null), []);
  // Gate a view change on the active document's modified drafts: open the Done/Discard/Cancel
  // chooser when a draft exists, else proceed immediately.
  const requestDraftAwareViewChange = useCallback(
    (path: string, proceed: () => void) => {
      if (blockDrafts.snapshotModified(path).length > 0) {
        setDraftConfirm({ documentPath: path, intent: "view-change", onResolved: proceed });
        return;
      }
      proceed();
    },
    [blockDrafts],
  );

  // Reads editsRef.current (a live ref). Keystrokes never re-render App; the expanded-sidebar rows +
  // the titlebar get LIVE untitled titles by subscribing to this doc's edit slice (LiveTitle/useEditText),
  // which re-renders just that label and re-invokes titleFor with the fresh ref value.
  const titleFor = useCallback(
    (doc: LoadedDocument) =>
      isWebDocument(doc)
        ? doc.displayName
        : isUntitled(doc.path)
          ? untitledTitle(editsRef.current[doc.path] ?? "")
          : displayTitle(doc.path),
    [editsRef],
  );

  return {
    blockDrafts,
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
    onSave: onSaveFlushed,
    onSaveAs: onSaveAsFlushed,
    onDocxSaveAs,
    onPrint,
    onDocxSave,
    onDocxChange,
    onPdfDirtyChange,
    docxSaver,
    docxSaversRef,
    pdfSaversRef,
    pdfSavePlansRef,
    onImageChange,
    imageSaver,
    imageSaversRef,
    onEditImageExternal,
    isDirty,
    hasModifiedDraft,
    snapshotModified,
    snapshotAll: (path?: string) => blockDrafts.snapshotAll(path),
    pendingSavePaths,
    titleFor,
    error,
    openingPath,
    restoringSession,
    setError,
    confirmClose,
    setConfirmClose,
    confirmCloseAll,
    setConfirmCloseAll,
    confirmCloseAllSaveAll,
    confirmCloseAllDontSave,
    confirmCloseAllCancel,
    confirmQuit,
    setConfirmQuit,
    conflict,
    setConflict,
    reload,
    confirmSave,
    confirmDontSave,
    applyReload,
    quitNow,
    quitSaveAll,
    quitDiscardAll,
    draftConfirm,
    setDraftConfirm,
    confirmDraftDone,
    confirmDraftDiscard,
    confirmDraftCancel,
    requestDraftAwareViewChange,
    // HTML site sessions — dialog state owned here; behavior from useHtmlSession.
    htmlConfirm,
    htmlConflict,
    ...htmlSession,
    // MDX component-import grant tracking — reported by the resolver/preview frame, revoked in
    // teardownDoc above.
    trackMdxGrant,
  };
}
