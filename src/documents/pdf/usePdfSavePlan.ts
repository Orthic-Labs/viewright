import { useCallback, useEffect, type MutableRefObject } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PDF_JS_WASM_URL } from "./pdfJsAssets";
import { prepareAndVerifyPdfSave } from "./pdfSave";
import type { PdfCommitResult, PdfEditCommand, PdfPageGraph, PdfSavePlan } from "./pdfEditModel";
// New PDF-edit backend commands (docs/PDF-EDITOR-NOW.md §10.1-§10.3), imported by name from
// tauriBridge.ts against the frozen type contract in pdfEditModel.ts.
import { preparePdfSave, commitPdfSave, qaReloadPdfBytes } from "../../state/tauriBridge";
import { logError } from "../../state/diagnostics";
import { errorMessage } from "../../state/errors";
import type { usePdfEditSession } from "./usePdfEditSession";
import type { usePdfEditor } from "./usePdfEditor";

interface PdfSavePlanDeps {
  documentPath: string;
  url?: string;
  editSession: ReturnType<typeof usePdfEditSession>;
  pdfEditor: ReturnType<typeof usePdfEditor>;
  /** Every explicit "commit the active draft" call site routes through this single function. */
  handleCommitDraft: () => PdfEditCommand | null;
  /** Rust source graph cache (per page) — cleared on document switch and after commit. */
  pageGraphsRef: MutableRefObject<Map<number, PdfPageGraph>>;
  /** Best-known document_sha256 (§5.1), refreshed to the committed revision's sha after Save. */
  sourceShaRef: MutableRefObject<string | null>;
  visibleRef: MutableRefObject<Set<number>>;
  renderedRef: MutableRefObject<Map<number, () => void>>;
  /** Indirection to the per-page renderer so this path never grows renderPage's dep list. */
  renderPageRef: MutableRefObject<(n: number) => Promise<void>>;
  previewLoadingTaskRef: MutableRefObject<ReturnType<typeof pdfjs.getDocument> | null>;
  previewDocRef: MutableRefObject<PDFDocumentProxy | null>;
  previewPagesRef: MutableRefObject<Set<number>>;
  /** Post-commit affected pages, drained by the `[pdfEditor.ready, pdfDoc]` catch-up effect. */
  pendingReloadRerenderPagesRef: MutableRefObject<Set<number> | null>;
  /** Deferred document swap that disposes the stale task only after React commits the new pdfDoc. */
  replaceDocument: (doc: PDFDocumentProxy, task: ReturnType<typeof pdfjs.getDocument>) => void;
  /** Register this pane's full two-phase source/OCR edit save plan (§10.1-§10.3). */
  registerPdfSavePlan?: (fn: (() => Promise<PdfSavePlan>) | null) => void;
}

/**
 * §10 save orchestration — additive PdfSavePlan registration: commit the active draft, gather
 * source commands + annotation bytes, run the two-phase prepare/verify/commit, then reload the
 * document from disk truth and re-render affected pages. Extracted from PdfViewer verbatim — no
 * behavior change.
 */
export function usePdfSavePlan({
  documentPath,
  url,
  editSession,
  pdfEditor,
  handleCommitDraft,
  pageGraphsRef,
  sourceShaRef,
  visibleRef,
  renderedRef,
  renderPageRef,
  previewLoadingTaskRef,
  previewDocRef,
  previewPagesRef,
  pendingReloadRerenderPagesRef,
  replaceDocument,
  registerPdfSavePlan,
}: PdfSavePlanDeps) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: refs arrive as stable hook params
  const buildSavePlan = useCallback(async (): Promise<PdfSavePlan> => {
    const committed = handleCommitDraft(); // §10.1 step 1: commit active valid draft first
    const sourceCommands = committed
      ? [...editSession.session.sourceCommands, committed]
      : editSession.session.sourceCommands;
    // An annotation-only save (or a save right after Save As, before any page was ever clicked for
    // source editing) never populated sourceShaRef via handlePageClick's inspectPage call — inspect
    // page 1 now so `expectedSourceSha256` isn't sent empty, which the backend rejects as StaleSource.
    if (!sourceShaRef.current) {
      try {
        const graph = await editSession.inspectPage(1);
        pageGraphsRef.current.set(1, graph);
        sourceShaRef.current = graph.documentSha256;
      } catch (e) {
        logError("pdf-editor:inspect", errorMessage(e));
      }
    }
    // pdf.js warns when saveDocument() is called with empty annotation storage. Native
    // source-command composition does not consume this byte channel, but Tauri still requires a
    // non-empty raw body on WKWebView's successful response path, so source-only saves send one
    // sentinel byte while real annotation saves serialize their actual PDF bytes.
    const hasAnnotationEdits = pdfEditor.dirty;
    const annotationPdfBytes = hasAnnotationEdits
      ? ((await pdfEditor.saveBytes()) ?? new Uint8Array())
      : new Uint8Array([0]);
    // `commit_pdf_save` never returns affected pages (tauriBridge.ts's `commitPdfSave` always
    // returns `[]` — the backend result type carries no such field). Derive them locally instead,
    // same rule tauriBridge's own preview path uses, plus every currently visible page when real
    // annotation edits were serialized (those can touch any visible page, not just source-edited
    // ones).
    const affectedPages = new Set<number>();
    for (const command of sourceCommands) {
      affectedPages.add(command.kind === "replaceSourceText" ? command.locator.page : command.page);
    }
    if (hasAnnotationEdits) {
      for (const page of visibleRef.current) affectedPages.add(page);
    }
    const plan = await prepareAndVerifyPdfSave(
      { preparePdfSave, commitPdfSave },
      {
        sourcePath: documentPath,
        expectedSourceSha256: sourceShaRef.current ?? "",
        annotationPdfBytes,
        sourceCommands,
      },
    );
    return {
      commit: async (targetPath?: string): Promise<PdfCommitResult> => {
        const result = await plan.commit(targetPath);
        await plan.didCommit(result);
        // §10.3: successful commit refreshes graph/revision, clears annotation dirty state, &
        // checkpoints sourceDigest regardless of whether the pdf.js reload below succeeds — the
        // disk write itself already happened.
        pageGraphsRef.current = new Map();
        sourceShaRef.current = result.revision.documentSha256;
        editSession.resetForDocument();
        editSession.checkpoint();
        let reloaded = false;
        if (url) {
          try {
            // The backend stream `url` is a revocable token that re-resolves to the same
            // (now-committed) file (see tauriBridge's stream-token comment) — re-fetching it gives
            // a fresh PDFDocumentProxy reflecting disk truth without needing useDocumentSaver.ts
            // (a sibling lane) to push bytes back into this component. `replaceDocument` defers
            // disposing the stale task until React has committed this fresh `pdfDoc`, so pages
            // still rendering off the old document mid-swap can't crash against a destroyed worker.
            //
            // Browser QA has no such revocable token: `url` there is a static `data:` URL captured
            // once at document-open time, so re-fetching it would always reload the ORIGINAL
            // pre-edit bytes — silently discarding every annotation just committed, and (worse)
            // breaking a second save's incremental-update prefix check against the QA disk's
            // now-updated bytes. `qaReloadPdfBytes` resolves to `null` outside QA mode, so this is a
            // no-op fallback to the ordinary `url` reload for the real Tauri app.
            const qaBytes = await qaReloadPdfBytes(documentPath);
            // `.slice()`: pdf.js's worker transport can transfer (detach) the backing ArrayBuffer
            // of `data` — `qaBytes` is a live reference into the QA disk's stored bytes (never
            // copied on read, so later saves keep seeing the same array), so handing it over
            // directly would corrupt that entry the moment this load transfers it. Same convention
            // `handleRecomposePreview` above already uses for its own `data:` load.
            const freshTask = qaBytes
              ? pdfjs.getDocument({ data: qaBytes.slice(), wasmUrl: PDF_JS_WASM_URL })
              : pdfjs.getDocument({ url, wasmUrl: PDF_JS_WASM_URL });
            const fresh = await freshTask.promise;
            replaceDocument(fresh, freshTask);
            reloaded = true;
          } catch (e) {
            logError("pdf-editor:reload", errorMessage(e));
          }
        }
        // Only drop the in-memory candidate preview once the fresh on-disk document is actually
        // showing — if the reload above failed, keep it so previously-edited pages keep rendering
        // from the (still-valid) candidate instead of silently reverting to stale pre-edit content.
        if (reloaded) {
          void previewLoadingTaskRef.current?.destroy();
          previewLoadingTaskRef.current = null;
          previewDocRef.current = null;
          previewPagesRef.current = new Set();
        }
        if (reloaded) {
          // Defer to the `[pdfEditor.ready, pdfDoc]` catch-up effect (below) instead of rendering
          // here: rendering synchronously, right after `replaceDocument`, races React's own
          // processing of the `pdfDoc` swap — see that effect's doc comment.
          pendingReloadRerenderPagesRef.current = new Set(affectedPages);
        } else {
          for (const n of affectedPages) {
            renderedRef.current.get(n)?.();
            void renderPageRef.current(n);
          }
        }
        return result;
      },
      didCommit: async () => {
        /* no-op seam — see pdfSave.ts doc comment; app-level bookkeeping owns this. */
      },
    };
  }, [documentPath, editSession, handleCommitDraft, pdfEditor, url, replaceDocument]);

  useEffect(() => {
    if (!registerPdfSavePlan) return;
    registerPdfSavePlan(buildSavePlan);
    return () => registerPdfSavePlan(null);
  }, [registerPdfSavePlan, buildSavePlan]);
}
