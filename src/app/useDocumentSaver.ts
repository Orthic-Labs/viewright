import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import {
  baseName,
  formatFromPath,
  isUntitled,
  safeFileStem,
  untitledTitle,
  type LoadedDocument,
  type ViewMode,
} from "../documents/types";
import { isWebDocument } from "../documents/web/webUrl";
import {
  readDocument,
  writeDocument,
  writeDocumentBytes,
  saveFileDialog,
  regrantSavedTarget,
  fileFingerprint,
} from "../state/tauriBridge";
import { recordRecent } from "../state/library";
import type { DocumentTabs } from "./useDocumentTabs";
import { defaultImageSaveName, editableImageOutputForPath } from "../documents/image/imageSave";
import { clearDraft, clearFileDraft } from "./documentDrafts";
import { errorMessage } from "../state/errors";
import { logEvent, logPerf } from "../state/diagnostics";
import { toast } from "../state/toastBus";
import { incDiskWrites } from "../documents/perfEventCounters";
import type { ImageSaveFunction, ImageSavePayload } from "../documents/image/imageSave";
import { resolveDocumentDrafts } from "./draftResolution";
import type { BlockDraftRegistry } from "./blockDrafts";
import type { PdfSaveFunction } from "../documents/pdf/pdfEditor";
import type { PdfSavePlan } from "../documents/pdf/pdfEditModel";

// Save-As default name for an untitled buffer: seed the dialog with the same first-line title shown in
// the tab/titlebar (filesystem-sanitized), or "untitled.<ext>" when the buffer is empty/unusable.
function untitledSaveName(text: string, ext: string): string {
  const stem = safeFileStem(untitledTitle(text));
  return stem && stem !== "Untitled" ? `${stem}.${ext}` : `untitled.${ext}`;
}

interface DocumentSaverDeps {
  editsRef: DocumentTabs["editsRef"];
  writeEdits: DocumentTabs["writeEdits"];
  setDocxDirty: DocumentTabs["setDocxDirty"];
  setPdfDirty: DocumentTabs["setPdfDirty"];
  pdfDirtyRef: DocumentTabs["pdfDirtyRef"];
  setOpenDocs: DocumentTabs["setOpenDocs"];
  setActivePath: DocumentTabs["setActivePath"];
  setViews: Dispatch<SetStateAction<Record<string, ViewMode>>>;
  setError: Dispatch<SetStateAction<string | null>>;
  fingerprints: MutableRefObject<Map<string, { mtimeMs: number; size: number }>>;
  refreshLibrary: () => Promise<void>;
  imageSaver: MutableRefObject<ImageSaveFunction | null>;
  imageSaversRef: MutableRefObject<Map<string, ImageSaveFunction>>;
  docxSaver: MutableRefObject<(() => Promise<ArrayBuffer | null>) | null>;
  docxSaversRef: MutableRefObject<Map<string, () => Promise<ArrayBuffer | null>>>;
  pdfSaversRef: MutableRefObject<Map<string, PdfSaveFunction>>;
  pdfSavePlansRef: MutableRefObject<Map<string, () => Promise<PdfSavePlan>>>;
  clearImageDirty: (path: string) => void;
  writeImagePayload: (path: string, payload: ImageSavePayload) => Promise<void>;
  releaseReplacedBackingPath: (oldPath: string, newPath: string) => void;
  withTabKey: <T extends LoadedDocument>(doc: T, existingKey?: string) => T;
  blockDrafts?: BlockDraftRegistry;
}

/**
 * Save / Save-As across every document format: text/markdown/mdx (writeDocument), DOCX (bytes +
 * Save-As tab replacement), and images (payload write + Save-As tab replacement). Extracted verbatim
 * from useDocuments — bodies, error handling, toasts, and fingerprint/dirty bookkeeping are unchanged.
 * `markSelfSaved` + `refreshFingerprint` are owned here (this hook is the only writer of self-saved
 * echo suppression and post-write fingerprints for save operations); `refreshFingerprint` is also
 * exposed so the orchestrator's reload/reload-adjacent code can reuse the exact same fingerprint map.
 */
export function useDocumentSaver({
  editsRef,
  writeEdits,
  setDocxDirty,
  setPdfDirty,
  pdfDirtyRef,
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
  clearImageDirty,
  writeImagePayload,
  releaseReplacedBackingPath,
  withTabKey,
  blockDrafts,
}: DocumentSaverDeps) {
  const selfSaved = useRef<Set<string>>(new Set());
  const inFlightSaves = useRef<Map<string, Promise<string | null>>>(new Map());
  const pendingSaveCounts = useRef<Map<string, number>>(new Map());
  const [pendingSavePaths, setPendingSavePaths] = useState<Set<string>>(() => new Set());

  const runSaveOnce = useCallback(
    (path: string, key: string, operation: () => Promise<string | null>) => {
      const existing = inFlightSaves.current.get(key);
      if (existing) return existing;
      pendingSaveCounts.current.set(path, (pendingSaveCounts.current.get(path) ?? 0) + 1);
      setPendingSavePaths((prev) => (prev.has(path) ? prev : new Set(prev).add(path)));
      const pending = operation().finally(() => {
        if (inFlightSaves.current.get(key) === pending) inFlightSaves.current.delete(key);
        const remaining = (pendingSaveCounts.current.get(path) ?? 1) - 1;
        if (remaining > 0) return pendingSaveCounts.current.set(path, remaining);
        pendingSaveCounts.current.delete(path);
        setPendingSavePaths((prev) => {
          if (!prev.has(path)) return prev;
          const next = new Set(prev);
          next.delete(path);
          return next;
        });
      });
      inFlightSaves.current.set(key, pending);
      return pending;
    },
    [],
  );

  const markSelfSaved = useCallback((path: string) => {
    selfSaved.current.add(path);
    setTimeout(() => selfSaved.current.delete(path), 500);
  }, []);

  // Capture a file's current fingerprint after our own write so a later activation doesn't mistake
  // our save for an external change. A miss just means the next activation reloads.
  const refreshFingerprint = useCallback(
    (path: string) => {
      void fileFingerprint(path)
        .then((fp) => {
          if (fp) fingerprints.current.set(path, fp);
        })
        .catch((e) => {
          logEvent("fingerprint:error", errorMessage(e));
        });
    },
    [fingerprints],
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
        incDiskWrites(1);
        const readableTarget = (await regrantSavedTarget(target)) ?? target;
        const loaded = await readDocument(readableTarget);
        if (loaded.fingerprint) fingerprints.current.set(target, loaded.fingerprint);
        releaseReplacedBackingPath(doc.path, target);
        setOpenDocs((prev) =>
          prev.map((d) => (d.path === doc.path ? withTabKey(loaded, d.tabKey) : d)),
        );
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
    [
      clearImageDirty,
      refreshLibrary,
      releaseReplacedBackingPath,
      setActivePath,
      setOpenDocs,
      setViews,
      writeImagePayload,
      withTabKey,
      imageSaver,
      fingerprints,
      setError,
    ],
  );

  const onSaveAsRef = useRef<((doc: LoadedDocument) => Promise<string | null>) | null>(null);

  const performSave = useCallback(
    async (
      doc: LoadedDocument,
      options: { silent?: boolean; resolveDrafts?: boolean } = {},
    ): Promise<string | null> => {
      const startedAt = performance.now();
      logEvent("save:start", `${doc.format}:${doc.displayName}`);
      if (isWebDocument(doc)) return null;
      // A manual save resolves the target document's block drafts first (Done → commit → then the
      // save writes the committed source). Autosave passes resolveDrafts:false — it must never
      // commit a draft. Failed/cancelled resolution stops the write entirely.
      if (options.resolveDrafts !== false && blockDrafts) {
        const outcome = await resolveDocumentDrafts(blockDrafts, doc.path, "manual-save", "done");
        if (outcome !== "resolved") return null;
      }
      if (doc.format === "image") {
        const output = editableImageOutputForPath(doc.path);
        if (!output) return onImageSaveAs(doc);
        // Lifecycle routes can save a background tab. Its mounted saver remains registered by path,
        // while imageSaver only mirrors the active tab.
        const payload = await (imageSaversRef.current.get(doc.path) ?? imageSaver.current)?.(
          output,
        );
        if (!payload) return null;
        try {
          await writeImagePayload(doc.path, payload);
          incDiskWrites(1);
          logPerf("save:image", startedAt, doc.displayName);
          if (!options.silent) toast(`Saved ${baseName(doc.path)}`, "success");
          return doc.path;
        } catch (e) {
          const message = errorMessage(e);
          setError(message);
          logPerf("save:error", startedAt, message);
          return null;
        }
      }
      if (doc.format === "pdf") {
        // A failed save must not fabricate a dirty state: only re-add `doc.path` to `pdfDirty` on
        // failure if it was ALREADY dirty before this attempt started (there are real unsaved
        // edits to preserve). Pressing Save on an already-clean PDF that fails for unrelated
        // reasons (e.g. a disk/permission error) must not flip its tab to "unsaved".
        const wasDirty = pdfDirtyRef.current.has(doc.path);
        const buildPlan = pdfSavePlansRef.current.get(doc.path);
        if (buildPlan) {
          try {
            const plan = await buildPlan();
            const result = await plan.commit();
            await plan.didCommit(result);
            incDiskWrites(1);
            markSelfSaved(result.committedPath);
            refreshFingerprint(result.committedPath);
            setPdfDirty((paths) => {
              if (!paths.has(doc.path)) return paths;
              const next = new Set(paths);
              next.delete(doc.path);
              return next;
            });
            logPerf("save:pdf", startedAt, doc.displayName);
            if (!options.silent) toast(`Saved ${baseName(result.committedPath)}`, "success");
            return result.committedPath;
          } catch (e) {
            if (wasDirty) {
              setPdfDirty((paths) => (paths.has(doc.path) ? paths : new Set(paths).add(doc.path)));
            }
            const message = errorMessage(e);
            setError(message);
            logPerf("save:error", startedAt, message);
            return null;
          }
        }
        const bytes = await pdfSaversRef.current.get(doc.path)?.();
        if (!bytes) {
          if (wasDirty) {
            setPdfDirty((paths) => (paths.has(doc.path) ? paths : new Set(paths).add(doc.path)));
          }
          setError("PDF edits could not be serialized.");
          return null;
        }
        try {
          await writeDocumentBytes(doc.path, bytes.slice().buffer);
          incDiskWrites(1);
          markSelfSaved(doc.path);
          refreshFingerprint(doc.path);
          setPdfDirty((paths) => {
            if (!paths.has(doc.path)) return paths;
            const next = new Set(paths);
            next.delete(doc.path);
            return next;
          });
          logPerf("save:pdf", startedAt, doc.displayName);
          if (!options.silent) toast(`Saved ${baseName(doc.path)}`, "success");
          return doc.path;
        } catch (e) {
          if (wasDirty) {
            setPdfDirty((paths) => (paths.has(doc.path) ? paths : new Set(paths).add(doc.path)));
          }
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
        incDiskWrites(1);
        selfSaved.current.add(doc.path);
        setTimeout(() => selfSaved.current.delete(doc.path), 500);
        refreshFingerprint(doc.path);
        clearDraft(doc.path);
        clearFileDraft(doc.path);
        setOpenDocs((prev) =>
          prev.map((d) => (d.path === doc.path ? { ...d, content: text, encoding: written } : d)),
        );
        writeEdits((e) => ({ ...e, [doc.path]: text }));
        logPerf("save:text", startedAt, doc.displayName);
        if (!options.silent) toast(`Saved ${baseName(doc.path)}`, "success");
        return doc.path;
      } catch (e) {
        const message = errorMessage(e);
        setError(message);
        logPerf("save:error", startedAt, message);
        return null;
      }
    },
    [
      writeEdits,
      editsRef,
      setOpenDocs,
      writeImagePayload,
      onImageSaveAs,
      imageSaver,
      imageSaversRef,
      pdfSaversRef,
      pdfSavePlansRef,
      pdfDirtyRef,
      refreshFingerprint,
      markSelfSaved,
      setPdfDirty,
      setError,
      blockDrafts,
    ],
  );

  const onSave = useCallback(
    (doc: LoadedDocument, options: { silent?: boolean; resolveDrafts?: boolean } = {}) =>
      runSaveOnce(doc.path, `save:${doc.path}`, () => performSave(doc, options)),
    [performSave, runSaveOnce],
  );

  // DOCX Save As: grab the live bytes from the editor, write them to a chosen path, then REPLACE the
  // active tab with the saved copy (mirrors text Save As — Word-style "you're now editing the new
  // file", not two tabs). Re-reading the saved file mints a fresh revocable stream token.
  const performDocxSaveAs = useCallback(
    async (doc: LoadedDocument, buffer?: ArrayBuffer): Promise<string | null> => {
      // Save As may be reached from Close All/quit for a background DOCX tab. Read its path-owned
      // saver instead of whichever tab is active.
      const ab = buffer ?? (await (docxSaversRef.current.get(doc.path) ?? docxSaver.current)?.());
      if (!ab) return null;
      const target = await saveFileDialog(
        isUntitled(doc.path)
          ? untitledSaveName(editsRef.current[doc.path] ?? "", "docx")
          : baseName(doc.path),
        "docx",
      );
      if (!target) return null;
      try {
        await writeDocumentBytes(target, ab);
        incDiskWrites(1);
        const readableTarget = (await regrantSavedTarget(target)) ?? target;
        markSelfSaved(readableTarget);
        const loaded = await readDocument(readableTarget);
        if (loaded.fingerprint) fingerprints.current.set(target, loaded.fingerprint);
        releaseReplacedBackingPath(doc.path, target);
        setOpenDocs((prev) =>
          prev.map((d) => (d.path === doc.path ? withTabKey(loaded, d.tabKey) : d)),
        );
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
    [
      markSelfSaved,
      refreshLibrary,
      releaseReplacedBackingPath,
      setOpenDocs,
      setViews,
      setDocxDirty,
      setActivePath,
      withTabKey,
      docxSaver,
      docxSaversRef,
      editsRef,
      fingerprints,
      setError,
    ],
  );

  const onDocxSaveAs = useCallback(
    (doc: LoadedDocument, buffer?: ArrayBuffer) =>
      runSaveOnce(doc.path, `docx-save-as:${doc.path}`, () => performDocxSaveAs(doc, buffer)),
    [performDocxSaveAs, runSaveOnce],
  );

  const performSaveAs = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      if (isWebDocument(doc)) return null;
      if (doc.format === "docx") return onDocxSaveAs(doc);
      if (doc.format === "image") return onImageSaveAs(doc);
      if (doc.format === "pdf") {
        const target = await saveFileDialog(baseName(doc.path), "pdf");
        if (!target) return null;
        // Same "don't fabricate dirty on failure" rule as performSave above.
        const wasDirty = pdfDirtyRef.current.has(doc.path);
        const buildPlan = pdfSavePlansRef.current.get(doc.path);
        if (buildPlan) {
          try {
            const plan = await buildPlan();
            const result = await plan.commit(target);
            await plan.didCommit(result);
            incDiskWrites(1);
            const readableTarget = (await regrantSavedTarget(result.committedPath)) ?? target;
            markSelfSaved(readableTarget);
            const loaded = await readDocument(readableTarget);
            if (loaded.fingerprint) fingerprints.current.set(target, loaded.fingerprint);
            releaseReplacedBackingPath(doc.path, target);
            setOpenDocs((prev) =>
              prev.map((d) => (d.path === doc.path ? withTabKey(loaded, d.tabKey) : d)),
            );
            setViews((views) => ({ ...views, [target]: views[doc.path] ?? "preview" }));
            setPdfDirty((paths) => {
              if (!paths.has(doc.path)) return paths;
              const next = new Set(paths);
              next.delete(doc.path);
              return next;
            });
            setActivePath(target);
            await recordRecent(loaded);
            await refreshLibrary();
            toast(`Saved ${baseName(target)}`, "success");
            return target;
          } catch (e) {
            if (wasDirty) {
              setPdfDirty((paths) => (paths.has(doc.path) ? paths : new Set(paths).add(doc.path)));
            }
            setError(errorMessage(e));
            return null;
          }
        }
        const bytes = await pdfSaversRef.current.get(doc.path)?.();
        if (!bytes) {
          if (wasDirty) {
            setPdfDirty((paths) => (paths.has(doc.path) ? paths : new Set(paths).add(doc.path)));
          }
          setError("PDF edits could not be serialized.");
          return null;
        }
        try {
          await writeDocumentBytes(target, bytes.slice().buffer);
          incDiskWrites(1);
          const readableTarget = (await regrantSavedTarget(target)) ?? target;
          markSelfSaved(readableTarget);
          const loaded = await readDocument(readableTarget);
          if (loaded.fingerprint) fingerprints.current.set(target, loaded.fingerprint);
          releaseReplacedBackingPath(doc.path, target);
          setOpenDocs((prev) =>
            prev.map((d) => (d.path === doc.path ? withTabKey(loaded, d.tabKey) : d)),
          );
          setViews((views) => ({ ...views, [target]: views[doc.path] ?? "preview" }));
          setPdfDirty((paths) => {
            if (!paths.has(doc.path)) return paths;
            const next = new Set(paths);
            next.delete(doc.path);
            return next;
          });
          setActivePath(target);
          await recordRecent(loaded);
          await refreshLibrary();
          toast(`Saved ${baseName(target)}`, "success");
          return target;
        } catch (e) {
          if (wasDirty) {
            setPdfDirty((paths) => (paths.has(doc.path) ? paths : new Set(paths).add(doc.path)));
          }
          setError(errorMessage(e));
          return null;
        }
      }
      const text = editsRef.current[doc.path] ?? doc.content;
      const target = await saveFileDialog(
        isUntitled(doc.path)
          ? untitledSaveName(
              editsRef.current[doc.path] ?? "",
              doc.format === "mdx" ? "mdx" : doc.format,
            )
          : baseName(doc.path),
        doc.format,
      );
      if (!target) return null;
      try {
        const written = await writeDocument(target, text, doc.encoding);
        incDiskWrites(1);
        markSelfSaved(target); // suppress the watcher echo from our own write on the newly-watched target
        refreshFingerprint(target);
        releaseReplacedBackingPath(doc.path, target);
        const newDoc: LoadedDocument = {
          path: target,
          displayName: baseName(target),
          format: formatFromPath(target),
          content: text,
          encoding: written,
        };
        setOpenDocs((prev) =>
          prev.map((d) => (d.path === doc.path ? withTabKey(newDoc, d.tabKey) : d)),
        );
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
    [
      refreshLibrary,
      markSelfSaved,
      releaseReplacedBackingPath,
      writeEdits,
      onDocxSaveAs,
      onImageSaveAs,
      pdfSaversRef,
      pdfSavePlansRef,
      pdfDirtyRef,
      setPdfDirty,
      editsRef,
      setOpenDocs,
      setViews,
      setActivePath,
      refreshFingerprint,
      withTabKey,
      setError,
      fingerprints.current.set,
    ],
  );
  const onSaveAs = useCallback(
    (doc: LoadedDocument) => runSaveOnce(doc.path, `save-as:${doc.path}`, () => performSaveAs(doc)),
    [performSaveAs, runSaveOnce],
  );
  onSaveAsRef.current = onSaveAs;

  return {
    onSave,
    onSaveAs,
    onDocxSaveAs,
    onImageSaveAs,
    markSelfSaved,
    refreshFingerprint,
    selfSaved,
    pendingSavePaths,
  };
}
