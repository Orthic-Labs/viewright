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
  // Mirrors editSession.session.sourceCommands on every render. `publish()` (from commitDraft, or
  // from the addCommands `post` above on undo/redo) fires SYNCHRONOUSLY inside the same call that
  // just invoked `setSession`, i.e. before React has re-rendered — so a listener reading
  // `editSession.session` directly would see the state from BEFORE this mutation. Deferring the
  // read to a microtask (below) lets React's synchronous end-of-event-handler flush happen first,
  // by which point this ref (updated every render, during the render itself) is current.
  const sourceCommandsRef = useRef(editSession.session.sourceCommands);
  sourceCommandsRef.current = editSession.session.sourceCommands;

  // biome-ignore lint/correctness/useExhaustiveDependencies: refs arrive as stable hook params
  const handleRecomposePreview = useCallback(async () => {
    const sha = sourceShaRef.current;
    if (!sha) return; // nothing inspected yet — no possible edits either
    const seq = ++previewSeqRef.current;
    try {
      const composed = await recomposePdfPreview(
        { composePdfPreview },
        documentPath,
        sha,
        sourceCommandsRef.current,
      );
      if (previewSeqRef.current !== seq) return; // superseded while composing
      const task = pdfjs.getDocument({
        data: composed.candidateBytes.slice(),
        wasmUrl: PDF_JS_WASM_URL,
      });
      const doc = await task.promise;
      if (previewSeqRef.current !== seq) {
        void task.destroy(); // superseded while loading — this call's own task, not the shared ref
        return;
      }
      void previewLoadingTaskRef.current?.destroy();
      previewLoadingTaskRef.current = task;
      previewDocRef.current = doc;
      previewPagesRef.current = new Set(composed.affectedPages);
      for (const n of composed.affectedPages) {
        renderedRef.current.get(n)?.();
        void renderPageRef.current(n);
      }
    } catch (e) {
      if (previewSeqRef.current === seq) logError("pdf-editor:preview", errorMessage(e));
    }
  }, [documentPath]);

  useEffect(() => {
    return editSession.onPublish(() => {
      queueMicrotask(() => void handleRecomposePreview());
    });
  }, [editSession, handleRecomposePreview]);
}
