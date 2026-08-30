import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import {
  isBackendUnavailable,
  isProbablyScannedPage,
  ocrAvailable,
  ocrPage,
  renderPageToPng,
  type OcrLine,
} from "./pdfOcr";
import { viewportRotation } from "./pdfShared";

export type PdfOcrStatus = "idle" | "running" | "done" | "error";

export interface PdfOcrPageState {
  status: PdfOcrStatus;
  error?: string;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return typeof error === "string" ? error : String(error);
}

/**
 * The OCR backend receives a raster in the same orientation as the viewer. pdfOcr's rasterizer is
 * deliberately a small, already-shipped primitive that accepts a PDF page, so wrap only
 * getViewport here to inject the current page + user rotation without changing that contract.
 */
function pageForRotation(page: PDFPageProxy, rotation: number): PDFPageProxy {
  const rotated = Object.create(page) as PDFPageProxy;
  Object.defineProperty(rotated, "getViewport", {
    configurable: true,
    value: (parameters: Parameters<PDFPageProxy["getViewport"]>[0]) => {
      const { scale = 1, ...rest } = parameters ?? {};
      return page.getViewport({ ...rest, scale, rotation });
    },
  });
  return rotated;
}

export function usePdfOcr({
  documentId,
  pdfDoc,
  pdfRef,
  current,
  rotation,
  setPageText,
  invalidatePageText,
}: {
  documentId: string;
  pdfDoc: PDFDocumentProxy | null;
  pdfRef: React.MutableRefObject<PDFDocumentProxy | null>;
  current: number;
  rotation: number;
  setPageText: (page: number, text: string) => void;
  invalidatePageText: (page: number) => void;
}) {
  const [availability, setAvailability] = useState<boolean | null>(null);
  const [scannedPages, setScannedPages] = useState<Map<number, boolean>>(new Map());
  const [pageStates, setPageStates] = useState<Map<number, PdfOcrPageState>>(new Map());
  const [linesByPage, setLinesByPage] = useState<Map<number, OcrLine[]>>(new Map());
  const [currentPageScanned, setCurrentPageScanned] = useState(false);

  const generationRef = useRef(0);
  const scanRequestRef = useRef(0);
  const previousRotationRef = useRef(rotation);
  const linesByPageRef = useRef(linesByPage);
  const scannedPagesRef = useRef(scannedPages);
  const pageStatesRef = useRef(pageStates);
  linesByPageRef.current = linesByPage;
  scannedPagesRef.current = scannedPages;
  pageStatesRef.current = pageStates;

  useEffect(() => {
    generationRef.current += 1;
    scanRequestRef.current += 1;
    previousRotationRef.current = rotation;
    setAvailability(null);
    setScannedPages(new Map());
    setPageStates(new Map());
    setLinesByPage(new Map());
    setCurrentPageScanned(false);

    let cancelled = false;
    void ocrAvailable()
      .then((available) => {
        if (!cancelled) setAvailability(available);
      })
      .catch(() => {
        // ocrAvailable is a non-throwing capability check, but retain the safe fallback if a
        // future bridge implementation violates that contract.
        if (!cancelled) setAvailability(false);
      });
    return () => {
      cancelled = true;
    };
    // documentId is the lifecycle boundary; the current rotation is only used to seed the ref.
    // biome-ignore lint/correctness/useExhaustiveDependencies: reset OCR state per document.
  }, [documentId]);

  // Geometry from a previous rotation is no longer valid. Do not transform it: the backend's
  // normalized coordinates describe the raster orientation, so recognition must run again.
  useEffect(() => {
    if (previousRotationRef.current === rotation) return;
    previousRotationRef.current = rotation;
    generationRef.current += 1;
    scanRequestRef.current += 1;
    const recognizedPages = [...linesByPageRef.current.keys()];
    for (const page of recognizedPages) invalidatePageText(page);
    if (recognizedPages.length > 0) {
      setLinesByPage((previous) => {
        const next = new Map(previous);
        for (const page of recognizedPages) next.delete(page);
        return next;
      });
    }
    setPageStates((previous) => {
      const next = new Map(previous);
      for (const [page, state] of next) {
        if (state.status === "done" || state.status === "running") {
          next.set(page, { status: "idle" });
        }
      }
      return next;
    });
  }, [invalidatePageText, rotation]);

  // Detection is cheap and is not recognition: it only determines whether the current page has an
  // image with no usable text. It runs for the current page only, and never starts OCR itself.
  useEffect(() => {
    if (availability !== true || !pdfDoc || current < 1 || current > pdfDoc.numPages) {
      setCurrentPageScanned(false);
      return;
    }
    const known = scannedPagesRef.current.get(current);
    if (known !== undefined) {
      setCurrentPageScanned(known);
      return;
    }
    const request = ++scanRequestRef.current;
    let cancelled = false;
    void pdfDoc
      .getPage(current)
      .then((page) => isProbablyScannedPage(page))
      .then((scanned) => {
        if (cancelled || request !== scanRequestRef.current) return;
        setScannedPages((previous) => {
          const next = new Map(previous);
          next.set(current, scanned);
          return next;
        });
        setCurrentPageScanned(scanned);
      })
      .catch(() => {
        if (!cancelled && request === scanRequestRef.current) setCurrentPageScanned(false);
      });
    return () => {
      cancelled = true;
    };
  }, [availability, current, pdfDoc]);

  const setState = useCallback((page: number, state: PdfOcrPageState) => {
    setPageStates((previous) => {
      const next = new Map(previous);
      next.set(page, state);
      return next;
    });
  }, []);

  const recognizeCurrentPage = useCallback(async () => {
    const pageNumber = current;
    const pdf = pdfRef.current ?? pdfDoc;
    if (
      availability !== true ||
      !pdf ||
      !currentPageScanned ||
      (pageStatesRef.current.get(pageNumber)?.status === "running")
    ) {
      return;
    }

    const generation = generationRef.current;
    setState(pageNumber, { status: "running" });
    try {
      const page = await pdf.getPage(pageNumber);
      const rotatedPage = pageForRotation(
        page,
        viewportRotation(page.rotate, rotation),
      );
      const png = await renderPageToPng(rotatedPage);
      const lines = await ocrPage(new Uint8Array(await png.arrayBuffer()));
      if (generation !== generationRef.current || pdfRef.current !== pdf) return;
      setLinesByPage((previous) => new Map(previous).set(pageNumber, lines));
      setState(pageNumber, { status: "done" });
      setPageText(pageNumber, lines.map((line) => line.text).join(" "));
    } catch (error) {
      if (generation !== generationRef.current) return;
      const message = errorMessage(error);
      setState(pageNumber, { status: "error", error: message });
    }
  }, [availability, current, currentPageScanned, pdfDoc, pdfRef, rotation, setPageText, setState]);

  const currentPageState = pageStates.get(current) ?? { status: "idle" as const };
  const currentError = currentPageState.status === "error" ? currentPageState.error : undefined;
  return {
    ocrAvailable: availability === true,
    availabilityResolved: availability !== null,
    currentPageScanned,
    currentPageState,
    currentError,
    currentErrorIsBackendUnavailable: currentError ? isBackendUnavailable(currentError) : false,
    linesByPage,
    pageStates,
    recognizeCurrentPage,
  };
}
