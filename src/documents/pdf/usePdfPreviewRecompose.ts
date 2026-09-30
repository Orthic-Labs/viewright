import { useCallback, useEffect, useRef, type MutableRefObject } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PDF_JS_WASM_URL } from "./pdfJsAssets";
import { recomposePdfPreview } from "./pdfSave";
import { composePdfPreview } from "../../state/tauriBridge";
import { logError } from "../../state/diagnostics";
import { errorMessage } from "../../state/errors";
import type { usePdfEditSession } from "./usePdfEditSession";

interface PdfPreviewRecomposeDeps {
  documentPath: string;
  editSession: ReturnType<typeof usePdfEditSession>;
  /** Best-known document_sha256 (§5.1) — populated from every inspected page graph. */
  sourceShaRef: MutableRefObject<string | null>;
  /** Guards against concurrent publishes racing: a superseded call discards its own task. */
  previewSeqRef: MutableRefObject<number>;
  previewLoadingTaskRef: MutableRefObject<ReturnType<typeof pdfjs.getDocument> | null>;
  previewDocRef: MutableRefObject<PDFDocumentProxy | null>;
  previewPagesRef: MutableRefObject<Set<number>>;
  renderedRef: MutableRefObject<Map<number, () => void>>;
  /** Indirection to the per-page renderer so this path never grows renderPage's dep list. */
  renderPageRef: MutableRefObject<(n: number) => Promise<void>>;
}

/**
 * §9.4 in-memory candidate preview: recompose the candidate document from the committed-but-unsaved
 * source commands and re-render each affected page on every source-history mutation (commit, undo,
 * redo — anything that calls `editSession.publish()`). Extracted from PdfViewer verbatim — no
 * behavior change.
 */
export function usePdfPreviewRecompose({
  documentPath,
  editSession,
  sourceShaRef,
  previewSeqRef,
  previewLoadingTaskRef,
  previewDocRef,
  previewPagesRef,
  renderedRef,
  renderPageRef,
}: PdfPreviewRecomposeDeps) {
  const onPublish = editSession.onPublish;
  // Mirrors editSession.session.sourceCommands on every render. `publish()` (from commitDraft, or
  // from the addCommands `post` above on undo/redo) fires SYNCHRONOUSLY inside the same call that
  // just invoked `setSession`, i.e. before React has re-rendered — so a listener reading
  // `editSession.session` directly would see the state from BEFORE this mutation. Deferring the
  // read to a microtask (below) lets React's synchronous end-of-event-handler flush happen first,
  // by which point this ref (updated every render, during the render itself) is current.
  const sourceCommandsRef = useRef(editSession.session.sourceCommands);
  sourceCommandsRef.current = editSession.session.sourceCommands;

  // A publish can leave work queued behind React's render, while pdf.js can keep a loading task
  // alive long after its caller has gone away. Keep hook lifetime separate from the shared preview
  // sequence so document switches & unmounts invalidate both queued work & in-flight loads.
  const mountedRef = useRef(false);
  const lifecycleRef = useRef(0);
  const queueEpochRef = useRef(0);
  const pendingLoadingTaskRef = useRef<ReturnType<typeof pdfjs.getDocument> | null>(null);
  const destroyedLoadingTasksRef = useRef<WeakSet<object>>(new WeakSet());

  const destroyLoadingTask = useCallback((task: ReturnType<typeof pdfjs.getDocument> | null) => {
    if (!task || destroyedLoadingTasksRef.current.has(task)) return;
    destroyedLoadingTasksRef.current.add(task);
    if (task.destroyed) return;
    try {
      void task.destroy().catch(() => undefined);
    } catch {
      // Destruction is best-effort during unmount/path replacement.
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refs arrive as stable hook params
  const clearPreview = useCallback(() => {
    previewSeqRef.current += 1;
    const pending = pendingLoadingTaskRef.current;
    pendingLoadingTaskRef.current = null;
    const published = previewLoadingTaskRef.current;
    previewLoadingTaskRef.current = null;
    previewDocRef.current = null;
    previewPagesRef.current = new Set();
    destroyLoadingTask(pending);
    if (published !== pending) destroyLoadingTask(published);
  }, [destroyLoadingTask]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refs arrive as stable hook params
  const handleRecomposePreview = useCallback(
    async (lifecycle: number) => {
      const isCurrent = () => mountedRef.current && lifecycleRef.current === lifecycle;
      if (!isCurrent()) return;
      const sha = sourceShaRef.current;
      if (!sha) return; // nothing inspected yet — no possible edits either
      const seq = ++previewSeqRef.current;
      const previousPending = pendingLoadingTaskRef.current;
      pendingLoadingTaskRef.current = null;
      destroyLoadingTask(previousPending);
      let task: ReturnType<typeof pdfjs.getDocument> | null = null;
      try {
        const composed = await recomposePdfPreview(
          { composePdfPreview },
          documentPath,
          sha,
          sourceCommandsRef.current,
        );
        if (!isCurrent() || previewSeqRef.current !== seq) return; // superseded while composing
        task = pdfjs.getDocument({
          data: composed.candidateBytes.slice(),
          wasmUrl: PDF_JS_WASM_URL,
        });
        pendingLoadingTaskRef.current = task;
        const doc = await task.promise;
        if (!isCurrent() || previewSeqRef.current !== seq) {
          if (pendingLoadingTaskRef.current === task) pendingLoadingTaskRef.current = null;
          destroyLoadingTask(task); // superseded while loading — this call's own task
          return;
        }
        if (pendingLoadingTaskRef.current === task) pendingLoadingTaskRef.current = null;
        const previousPublished = previewLoadingTaskRef.current;
        // An undo can remove the last command, making the new candidate's affected-pages list
        // empty. Re-render pages from the previous candidate too, so those slots switch back to
        // the on-disk document instead of retaining stale edited pixels.
        const pagesToRender = new Set([...previewPagesRef.current, ...composed.affectedPages]);
        previewLoadingTaskRef.current = task;
        previewDocRef.current = doc;
        previewPagesRef.current = new Set(composed.affectedPages);
        destroyLoadingTask(previousPublished);
        for (const n of pagesToRender) {
          renderedRef.current.get(n)?.();
          void renderPageRef.current(n);
        }
      } catch (e) {
        if (pendingLoadingTaskRef.current === task) pendingLoadingTaskRef.current = null;
        destroyLoadingTask(task);
        if (isCurrent() && previewSeqRef.current === seq) {
          logError("pdf-editor:preview", errorMessage(e));
        }
      }
    },
    [destroyLoadingTask, documentPath],
  );

  useEffect(() => {
    mountedRef.current = true;
    const lifecycle = ++lifecycleRef.current;
    const unsubscribe = onPublish(() => {
      const queueEpoch = queueEpochRef.current;
      queueMicrotask(() => {
        if (
          mountedRef.current &&
          lifecycleRef.current === lifecycle &&
          queueEpochRef.current === queueEpoch
        ) {
          void handleRecomposePreview(lifecycle);
        }
      });
    });
    return () => {
      unsubscribe();
      mountedRef.current = false;
      lifecycleRef.current += 1;
      clearPreview();
    };
  }, [clearPreview, handleRecomposePreview, onPublish]);

  // Save commits invalidate queued/in-flight candidate work without destroying the currently
  // published preview. If reload fails, that preview remains visible as last-known-good evidence;
  // a successful reload clears it after the fresh document is installed. Later source publishes
  // remain valid because lifecycleRef is deliberately left untouched.
  const invalidatePreview = useCallback(() => {
    queueEpochRef.current += 1;
    previewSeqRef.current += 1;
    const pending = pendingLoadingTaskRef.current;
    pendingLoadingTaskRef.current = null;
    destroyLoadingTask(pending);
  }, [destroyLoadingTask, previewSeqRef]);

  return { invalidatePreview };
}
