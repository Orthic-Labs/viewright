import {
  useEffect,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ViewMeta } from "../types";
import type { OutlineNode, Size } from "./pdfShared";
import { acquireResource } from "../../app/resourceCensus";
import {
  beginPdfBench,
  getPdfBenchLoadMode,
  markPdfBenchDocumentReady,
  markPdfBenchError,
} from "./pdfBench";
import { preparePdfLoading, type PreparedPdfLoading } from "./pdfBenchTransport";

/** Benchmark-only password injection; production & manual unlocks always use the prompt. */
export function getPdfBenchPassword(): string | null {
  if (!import.meta.env.DEV || import.meta.env.VITE_PDF_BENCH_AUTOPILOT !== "1") return null;
  const password = import.meta.env.VITE_PDF_BENCH_PASSWORD as string | undefined;
  return password ? password : null;
}

// pdf.js fetches its image decoders (jbig2/openjpeg/qcms) by exact filename from this directory.
// The `pdfjsWasmAssets` Vite plugin serves them verbatim at /pdfjs/ in both dev and build.
const pdfJsWasmUrl = "/pdfjs/";

interface UsePdfDocumentLoaderArgs {
  documentPath: string;
  url?: string;
  initialView?: ViewMeta;
  pdfRef: MutableRefObject<PDFDocumentProxy | null>;
  renderedRef: MutableRefObject<Map<number, () => void>>;
  slotRefs: MutableRefObject<Map<number, HTMLDivElement>>;
  visibleRef: MutableRefObject<Set<number>>;
  restoredRef: MutableRefObject<boolean>;
  reportReadyRef: MutableRefObject<boolean>;
  setCurrent: Dispatch<SetStateAction<number>>;
  setScale: Dispatch<SetStateAction<number>>;
  setRotation: Dispatch<SetStateAction<number>>;
  setFitMode: Dispatch<SetStateAction<"width" | "page" | null>>;
}

export function usePdfDocumentLoader({
  documentPath,
  url,
  initialView,
  pdfRef,
  renderedRef,
  slotRefs,
  visibleRef,
  restoredRef,
  reportReadyRef,
  setCurrent,
  setScale,
  setRotation,
  setFitMode,
}: UsePdfDocumentLoaderArgs) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [base, setBase] = useState<Size | null>(null);
  const [pageSizes, setPageSizes] = useState<Map<number, Size>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [renderErrors, setRenderErrors] = useState<Map<number, string>>(new Map());
  const [pwPrompt, setPwPrompt] = useState<{
    retry: boolean;
    onSubmit: (pw: string) => void;
    onCancel: () => void;
  } | null>(null);
  const [outline, setOutline] = useState<OutlineNode[] | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let passwordCancelled = false;
    renderedRef.current.forEach((cleanup) => cleanup());
    renderedRef.current.clear();
    slotRefs.current.clear();
    visibleRef.current.clear();
    pdfRef.current = null;
    restoredRef.current = false;
    reportReadyRef.current = false;
    setError(null);
    setRenderErrors(new Map());
    setNumPages(0);
    setBase(null);
    setPageSizes(new Map());
    setCurrent(1);
    setPwPrompt(null);
    setOutline(null);
    setPdfDoc(null);

    const controller = new AbortController();
    let task: ReturnType<typeof pdfjs.getDocument> | null = null;
    let preparedLoad: PreparedPdfLoading | null = null;
    // One document proxy + its worker per open PDF. Released in the effect cleanup below so a
    // cold-unmounted PDF pane provably stops counting against resident cost.
    let releaseDocumentCensus: (() => void) | null = null;
    let releaseWorkerCensus: (() => void) | null = null;
    const load = async () => {
      const mode = getPdfBenchLoadMode();
      await beginPdfBench(documentPath, pdfjs.version, mode);
      if (cancelled) {
        const error = new Error("PDF load cancelled");
        error.name = "AbortError";
        throw error;
      }
      preparedLoad = await preparePdfLoading({
        url,
        mode,
        signal: controller.signal,
        wasmUrl: pdfJsWasmUrl,
      });
      task = preparedLoad.task;
      releaseWorkerCensus = acquireResource({
        kind: "pdf-worker",
        documentPath,
        format: "pdf",
      });
      task.onPassword = (updatePassword: (p: string) => void, reason: number) => {
        const benchPassword = getPdfBenchPassword();
        if (benchPassword) {
          updatePassword(benchPassword);
          return;
        }
        setPwPrompt({
          retry: reason === 2,
          onSubmit: (pw: string) => {
            setPwPrompt(null);
            updatePassword(pw);
          },
          onCancel: () => {
            passwordCancelled = true;
            setPwPrompt(null);
            setError("Password required to open this PDF.");
            if (preparedLoad) preparedLoad.dispose();
            else void task?.destroy();
          },
        });
      };
      return preparedLoad.promise;
    };

    load()
      .then(async (doc) => {
        if (cancelled) return;
        markPdfBenchDocumentReady(documentPath);
        setPwPrompt(null);
        pdfRef.current = doc;
        releaseDocumentCensus = acquireResource({
          kind: "pdf-document",
          documentPath,
          format: "pdf",
        });
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        doc
          .getOutline()
          .then((o) => {
            if (!cancelled) setOutline((o as OutlineNode[] | null) ?? []);
          })
          .catch(() => {
            if (!cancelled) setOutline([]);
          });
        const first = await doc.getPage(1);
        const v = first.getViewport({ scale: 1 });
        if (!cancelled) {
          setBase({ w: v.width, h: v.height });
          setRotation((((initialView?.rotation ?? 0) % 360) + 360) % 360);
          if (initialView?.fit) setFitMode(initialView.fit);
          else if (initialView?.scale) {
            setScale(initialView.scale);
            setFitMode(null);
          }
        }
      })
      .catch((e) => {
        if (!cancelled && !passwordCancelled && (e as { name?: string })?.name !== "AbortError") {
          markPdfBenchError(documentPath, e);
          setError(String((e as { message?: unknown })?.message ?? e));
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      renderedRef.current.forEach((cleanup) => cleanup());
      renderedRef.current.clear();
      if (preparedLoad) preparedLoad.dispose();
      else void task?.destroy();
      releaseDocumentCensus?.();
      releaseDocumentCensus = null;
      releaseWorkerCensus?.();
      releaseWorkerCensus = null;
      pdfRef.current = null;
    };
  }, [
    documentPath,
    url,
    slotRefs.current.clear,
    setScale,
    visibleRef.current.clear,
    setRotation,
    setFitMode,
    setCurrent,
    restoredRef,
    reportReadyRef,
    pdfRef,
    renderedRef.current.forEach,
    initialView?.scale,
    renderedRef.current.clear,
    initialView?.rotation,
    initialView?.fit,
  ]);

  return {
    pdfDoc,
    numPages,
    base,
    pageSizes,
    setPageSizes,
    error,
    renderErrors,
    setRenderErrors,
    pwPrompt,
    outline,
  };
}
