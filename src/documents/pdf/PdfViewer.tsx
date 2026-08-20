import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import "pdfjs-dist/web/pdf_viewer.css"; // .textLayer positioning + annotation styles
import type { SearchProvider, ViewMeta } from "../types";
import { ZOOM_MIN, ZOOM_MAX, boundedCanvasDpr, highlightSpan, viewportRotation } from "./pdfShared";
import { PdfToolbar } from "./PdfToolbar";
import { PdfViewerBody } from "./PdfViewerBody";
import { PdfPasswordPrompt } from "./PdfPasswordPrompt";
import { usePdfDocumentLoader } from "./usePdfDocumentLoader";
import { createPdfLinkService, type PdfLinkActions, type PdfLinkService } from "./pdfLinkService";
import { usePdfSearch } from "./usePdfSearch";
import { usePdfViewControls } from "./usePdfViewControls";
// Worker-src setup lives in pdfPrinting.ts (module side effect), the one shared resolution point
// for both the viewer and the print path — see its comment for why the worker URL must never be
// resolved twice through different chunks.
import "./pdfPrinting";
import { printPdfDocument } from "./pdfPrinting";
import { acquireResource } from "../../app/resourceCensus";
import {
  isPdfBenchEnabled,
  markPdfBenchError,
  markPdfBenchFirstCanvasPaint,
  registerPdfBenchLatePageNavigator,
} from "./pdfBench";

// Pages whose canvas render exceeds this are exempt from scroll-out unload. The
// unload-on-scroll-out strategy assumes re-rendering is ~20 ms; a page with a
// huge embedded image (measured: one 6352×3068 image = ~4.7 s per render,
// re-paid on EVERY re-entry because it exceeds pdf.js's decoded-image cache cap)
// breaks that assumption, so those keep their canvas alive across scroll-out.
const COSTLY_RENDER_MS = 250;
// At most this many costly pages stay rendered while off-screen (stalest evicted
// first). A kept page holds one display-resolution canvas (~15 MB at 150 dpi),
// so the worst-case extra memory is bounded at ~4 canvases.
const MAX_KEPT_COSTLY = 4;

export function nearestVisiblePdfPage(
  root: HTMLElement,
  slots: ReadonlyMap<number, HTMLElement>,
  visiblePages: ReadonlySet<number>,
  fallbackPage: number,
): number {
  const rootRect = root.getBoundingClientRect();
  const centerY = rootRect.top + rootRect.height / 2;
  let bestPage = fallbackPage;
  let bestDistance = Number.POSITIVE_INFINITY;
  const pages = visiblePages.size > 0 ? visiblePages : slots.keys();

  for (const page of pages) {
    const slot = slots.get(page);
    if (!slot) continue;
    const rect = slot.getBoundingClientRect();
    if (rect.bottom < rootRect.top || rect.top > rootRect.bottom) continue;
    const distance = Math.abs(rect.top + rect.height / 2 - centerY);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestPage = page;
    }
  }
  return bestPage;
}

export function PdfViewer({
  documentPath,
  url,
  active = true,
  initialView,
  onViewState,
  registerPrint,
  registerSearchProvider,
  findBar,
  findMode,
  onRequestFind,
  onRequestReplace,
}: {
  documentPath: string;
  url?: string;
  active?: boolean;
  initialView?: ViewMeta;
  onViewState?: (m: ViewMeta) => void;
  /** Register a print function that uses THIS pane's already-loaded PDFDocumentProxy — see
   *  documentPrinting.ts printPdfDocument. */
  registerPrint?: (fn: (() => Promise<boolean>) | null) => void;
  registerSearchProvider?: (provider: SearchProvider | null) => void;
  /** Shared FindBar element, floated over content below toolbar triggers. */
  findBar?: ReactNode;
  findMode?: "find" | "replace";
  onRequestFind?: () => void;
  onRequestReplace?: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const benchmarkEnabled = isPdfBenchEnabled();
  const effectiveInitialView = benchmarkEnabled ? undefined : initialView;
  const restoredRef = useRef(false); // applied initialView page once per document
  const reportReadyRef = useRef(false); // gate reporting until after the initial restore
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const renderedRef = useRef<Map<number, () => void>>(new Map()); // page → cleanup
  const visibleRef = useRef<Set<number>>(new Set());
  const benchmarkRenderRef = useRef<Set<number>>(new Set());
  // Pages whose last canvas render exceeded COSTLY_RENDER_MS, → last-touched
  // timestamp. Used to exempt them from scroll-out unload (see the observer).
  const costlyRef = useRef<Map<number, number>>(new Map());
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  // Census attribution only; renderPage must not re-create itself when the URL changes.
  const documentPathRef = useRef(documentPath);
  documentPathRef.current = documentPath;

  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0); // 0 | 90 | 180 | 270, applied to every page
  const [current, setCurrent] = useState(1);
  const [pageDraft, setPageDraft] = useState<string | null>(null); // in-progress page-box edit
  const [pageShake, setPageShake] = useState(false); // brief shake on an invalid page-box entry
  const [fitMode, setFitMode] = useState<"width" | "page" | null>("width");
  const [scaleDraft, setScaleDraft] = useState(() => String(Math.round(100 * 100)));
  const currentRaf = useRef<number | null>(null);

  const [panel, setPanel] = useState<null | "outline" | "thumbs">(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem("vr.pdf.panel") : null;
    return saved === "outline" || saved === "thumbs" ? saved : null;
  });
  useEffect(() => {
    try {
      if (panel) localStorage.setItem("vr.pdf.panel", panel);
      else localStorage.removeItem("vr.pdf.panel");
    } catch {
      /* ignore */
    }
  }, [panel]);

  const {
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
  } = usePdfDocumentLoader({
    documentPath,
    url,
    initialView: effectiveInitialView,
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
  });

  useEffect(() => {
    if (!registerPrint) return;
    registerPrint(async () => {
      const doc = pdfRef.current;
      if (!doc) return false;
      return printPdfDocument(doc);
    });
    return () => registerPrint(null);
  }, [registerPrint]);

  const goToPage = useCallback(
    (n: number) => {
      const p = Math.max(1, Math.min(numPages, n));
      slotRefs.current.get(p)?.scrollIntoView({ block: "start" });
      setCurrent(p);
    },
    [numPages],
  );

  // Link service for the per-page annotation layer. The service object must stay stable (it is
  // captured by renderPage, whose dependency list must not grow), so it delegates through a ref
  // that an effect below keeps pointed at the live navigation callbacks.
  const linkActionsRef = useRef<PdfLinkActions>({
    goToDest: () => {},
    goToPage: () => {},
    currentPage: () => 1,
    pagesCount: () => 1,
  });
  const linkServiceRef = useRef<PdfLinkService | null>(null);
  if (!linkServiceRef.current) {
    linkServiceRef.current = createPdfLinkService({
      goToDest: (dest) => linkActionsRef.current.goToDest(dest),
      goToPage: (n) => linkActionsRef.current.goToPage(n),
      currentPage: () => linkActionsRef.current.currentPage(),
      pagesCount: () => linkActionsRef.current.pagesCount(),
    });
  }

  // Find lives in its own hook (owns the match model + committed query). It returns the committed
  // query (highlight re-render dependency) and a ref the per-page render reads to apply <mark>s.
  const { queryRef, optionsRef } = usePdfSearch({
    url,
    pdfRef,
    slotRefs,
    scrollRef,
    goToPage,
    registerSearchProvider,
  });

  // --- Fit-to-width: compute scale from the container width ----------------------
  const applyFit = useCallback(
    (mode: "width" | "page") => {
      const el = scrollRef.current;
      if (!el || !base) return;
      // On 90°/270° rotation the page's effective footprint has width/height swapped.
      const swap = rotation % 180 !== 0;
      const bw = swap ? base.h : base.w;
      const bh = swap ? base.w : base.h;
      const availW = el.clientWidth - 48; // page horizontal margin
      const availH = el.clientHeight - 48;
      const next = mode === "width" ? availW / bw : Math.min(availW / bw, availH / bh);
      setScale(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next)));
    },
    [base, rotation],
  );

  useEffect(() => {
    if (base && fitMode) applyFit(fitMode);
  }, [base, fitMode, applyFit]);

  // Recompute fit on container resize. rAF-coalesced: ResizeObserver can fire many times per frame
  // during an interactive window drag, and each call previously re-rasterized every visible page —
  // collapse to at most one applyFit per animation frame.
  useEffect(() => {
    if (!fitMode) return;
    const el = scrollRef.current;
    if (!el) return;
    let raf: number | null = null;
    const ro = new ResizeObserver(() => {
      if (raf != null) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        applyFit(fitMode);
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (raf != null) cancelAnimationFrame(raf);
    };
  }, [fitMode, applyFit]);

  // Measured page sizes are recorded at render time for the *current* rotation. When rotation
  // changes, those are stale — drop them so every slot falls back to the rotation-aware base
  // until its page re-renders. (Safe on initial load too: pages aren't rendered yet.)
  useEffect(() => {
    setPageSizes(new Map());
  }, [setPageSizes]);

  // --- Render a single page (canvas @ DPR + positioned text layer) ----------------
  const renderPage = useCallback(
    async (n: number) => {
      const pdf = pdfRef.current;
      const slot = slotRefs.current.get(n);
      if (!pdf || !slot || renderedRef.current.has(n)) return;

      let disposed = false;
      let renderTask: ReturnType<
        Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]
      > | null = null;
      let textLayer: pdfjs.TextLayer | null = null;
      // Page rasters are the dominant PDF allocation, so the census tracks each live canvas
      // and its estimated bytes rather than only counting rendered slots.
      let releaseCanvasCensus: (() => void) | null = null;
      const cleanup = () => {
        disposed = true;
        renderTask?.cancel();
        textLayer?.cancel();
        releaseCanvasCensus?.();
        releaseCanvasCensus = null;
        slot.replaceChildren();
        renderedRef.current.delete(n);
      };
      renderedRef.current.set(n, cleanup);

      try {
        const page = await pdf.getPage(n);
        if (disposed) return;
        const pageRotation = viewportRotation(page.rotate, rotation);
        const viewport = page.getViewport({ scale, rotation: pageRotation });
        slot.style.width = `${viewport.width}px`;
        slot.style.height = `${viewport.height}px`;
        slot.style.setProperty("--scale-factor", String(scale));
        // pdf.js 6.x sizes the annotation layer with these three vars, normally defined on the
        // library's own `.pdfViewer .page` selector — our slots aren't inside one, so set them
        // here or the layer computes 0x0 and every link collapses to an unclickable point.
        slot.style.setProperty("--total-scale-factor", String(scale * (page.userUnit ?? 1)));
        slot.style.setProperty("--scale-round-x", "1px");
        slot.style.setProperty("--scale-round-y", "1px");

        // Record the page's intrinsic size so its slot reserves correct space even before render —
        // this is what stops mixed-orientation PDFs from jumping as you scroll (D1).
        const iw = viewport.width / scale;
        const ih = viewport.height / scale;
        setPageSizes((prev) => {
          const ex = prev.get(n);
          if (ex && Math.abs(ex.w - iw) < 0.5 && Math.abs(ex.h - ih) < 0.5) return prev;
          const next = new Map(prev);
          next.set(n, { w: iw, h: ih });
          return next;
        });

        const dpr = boundedCanvasDpr(viewport, window.devicePixelRatio || 1);
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        canvas.className = "absolute left-0 top-0";
        slot.appendChild(canvas);
        releaseCanvasCensus = acquireResource({
          kind: "pdf-page-canvas",
          documentPath: documentPathRef.current,
          format: "pdf",
          estimatedBytes: canvas.width * canvas.height * 4,
        });

        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const renderStart = performance.now();
        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          // pdf.js display intent schedules operator-list work through requestAnimationFrame, which
          // macOS pauses for background benchmark windows. Print intent uses the same canvas path
          // without rAF; every transport receives this identical benchmark-only render treatment.
          intent: isPdfBenchEnabled() ? "print" : "display",
        });
        await renderTask.promise;
        if (disposed) return;
        markPdfBenchFirstCanvasPaint(documentPathRef.current, n);
        // An expensive render marks the page for scroll-out keep-alive; a page
        // that later renders fast again (e.g. after a zoom-out shrank the raster
        // work) demotes itself so the slot goes back to normal unloading.
        if (performance.now() - renderStart > COSTLY_RENDER_MS) {
          costlyRef.current.set(n, performance.now());
        } else {
          costlyRef.current.delete(n);
        }

        const textDiv = document.createElement("div");
        textDiv.className = "textLayer";
        slot.appendChild(textDiv);
        textLayer = new pdfjs.TextLayer({
          textContentSource: page.streamTextContent(),
          container: textDiv,
          viewport,
        });
        await textLayer.render();
        if (disposed) return;

        // Apply find highlights to this freshly-rendered text layer.
        const q = queryRef.current;
        if (q)
          textDiv
            .querySelectorAll<HTMLElement>("span")
            .forEach((s) => highlightSpan(s, q, optionsRef.current));

        // Annotation layer: interactive DOM (clickable links, note popups) on top of the canvas.
        // Visual appearances are already painted into the canvas by page.render; this layer only
        // adds the hit targets, so renderForms stays off and editing managers stay null.
        const annotations = await page.getAnnotations({ intent: "display" });
        if (disposed || annotations.length === 0) return;
        const annotationDiv = document.createElement("div");
        annotationDiv.className = "annotationLayer";
        slot.appendChild(annotationDiv);
        const layerViewport = viewport.clone({ dontFlip: true });
        const annotationLayer = new pdfjs.AnnotationLayer({
          div: annotationDiv,
          accessibilityManager: null,
          annotationCanvasMap: null,
          annotationEditorUIManager: null,
          page,
          viewport: layerViewport,
          structTreeLayer: null,
          commentManager: null,
          linkService: linkServiceRef.current,
          annotationStorage: null,
        });
        await annotationLayer.render({
          annotations,
          div: annotationDiv,
          page,
          viewport: layerViewport,
          // The declared param type is pdf.js's own web-viewer class; the layer only calls the
          // IPDFLinkService surface our structural service implements (see pdfLinkService.ts).
          linkService: linkServiceRef.current as unknown as Parameters<
            pdfjs.AnnotationLayer["render"]
          >[0]["linkService"],
          renderForms: false,
          imageResourcesPath: "",
        });
      } catch (e) {
        if (!disposed) {
          if (benchmarkEnabled) markPdfBenchError(documentPathRef.current, e);
          const message = String((e as { message?: unknown })?.message ?? e);
          setRenderErrors((prev) => {
            const next = new Map(prev);
            next.set(n, message);
            return next;
          });
        }
      }
    },
    [
      benchmarkEnabled,
      scale,
      rotation,
      setPageSizes,
      setRenderErrors,
      queryRef.current,
      optionsRef.current,
    ],
  );

  // Native transport measurements must not depend on WKWebView's occlusion-throttled observer.
  // Render page 1 explicitly; renderedRef keeps this idempotent with normal visible-page delivery.
  useEffect(() => {
    if (!benchmarkEnabled || !base || numPages <= 0) return;
    benchmarkRenderRef.current.add(1);
    void renderPage(1).finally(() => benchmarkRenderRef.current.delete(1));
  }, [base, benchmarkEnabled, numPages, renderPage]);

  // The dev-only PDF benchmark asks the live viewer to visit a late page after first paint. Force
  // that exact page through the same renderer as a visible intersection: WKWebView may throttle
  // IntersectionObserver while an unattended benchmark window is occluded, which otherwise turns
  // transport timing into a foreground-focus measurement. Keep ownership on this mounted document
  // so a stale pane cannot navigate or render a later tab.
  useEffect(() => {
    registerPdfBenchLatePageNavigator((requested) => {
      if (numPages <= 0 || !Number.isFinite(requested)) return null;
      const page = Math.max(1, Math.min(numPages, Math.trunc(requested)));
      if (page !== current) goToPage(page);
      benchmarkRenderRef.current.add(page);
      void renderPage(page).finally(() => benchmarkRenderRef.current.delete(page));
      return page;
    });
    return () => registerPdfBenchLatePageNavigator(null);
  }, [current, goToPage, numPages, renderPage]);

  // --- Virtualization: render pages near the viewport, drop the rest --------------
  // NB: committedQuery is intentionally NOT a dependency. Tearing down + re-rasterizing every
  // rendered page on each query change caused a visible page jitter while typing in find. Highlights
  // are now applied in place by usePdfSearch (and by renderPage for pages that scroll in fresh).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !base) return;
    renderedRef.current.forEach((cleanup) => cleanup());

    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const n = Number((e.target as HTMLElement).dataset.page);
          if (e.isIntersecting) {
            visibleRef.current.add(n);
            void renderPage(n);
          } else {
            visibleRef.current.delete(n);
            if (benchmarkRenderRef.current.has(n)) continue;
            if (costlyRef.current.has(n)) {
              // Keep expensive pages rendered across scroll-out — re-rendering
              // one costs seconds, not the ~20 ms the unload strategy assumes.
              // Bound memory by evicting the stalest kept page beyond the cap.
              costlyRef.current.set(n, performance.now());
              const kept = [...costlyRef.current.keys()].filter(
                (p) => p !== n && renderedRef.current.has(p) && !visibleRef.current.has(p),
              );
              if (kept.length >= MAX_KEPT_COSTLY) {
                kept.sort(
                  (a, b) => (costlyRef.current.get(a) ?? 0) - (costlyRef.current.get(b) ?? 0),
                );
                renderedRef.current.get(kept[0])?.();
              }
            } else {
              renderedRef.current.get(n)?.(); // unload off-screen page
            }
          }
        }
      },
      { root, rootMargin: "150% 0px" },
    );
    slotRefs.current.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [base, renderPage]);

  const updateCurrentPage = useCallback(() => {
    const root = scrollRef.current;
    if (!root || slotRefs.current.size === 0) return;
    const bestPage = nearestVisiblePdfPage(root, slotRefs.current, visibleRef.current, current);
    setCurrent((prev) => (prev === bestPage ? prev : bestPage));
  }, [current]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !base) return;
    const onScroll = () => {
      if (currentRaf.current != null) return;
      currentRaf.current = requestAnimationFrame(() => {
        currentRaf.current = null;
        updateCurrentPage();
      });
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    updateCurrentPage();
    return () => {
      root.removeEventListener("scroll", onScroll);
      if (currentRaf.current != null) {
        cancelAnimationFrame(currentRaf.current);
        currentRaf.current = null;
      }
    };
  }, [base, updateCurrentPage]);

  const { goToDest, commitPageDraft, zoom, commitScaleDraft, onWheelZoom, rotate } =
    usePdfViewControls({
      active,
      numPages,
      pageDraft,
      scale,
      scaleDraft,
      scrollRef,
      pdfRef,
      goToPage,
      setPageDraft,
      setPageShake,
      setScale,
      setScaleDraft,
      setFitMode,
      setRotation,
    });

  // Keep the link service's delegate pointed at the live navigation callbacks and page state.
  useEffect(() => {
    linkActionsRef.current = {
      goToDest,
      goToPage,
      currentPage: () => current,
      pagesCount: () => numPages,
    };
  }, [goToDest, goToPage, current, numPages]);

  // Restore the saved page once the document is loaded and its slots exist (run once per doc).
  useEffect(() => {
    if (restoredRef.current || !base || numPages === 0) return;
    restoredRef.current = true;
    const page = effectiveInitialView?.page;
    if (!page || page <= 1) {
      reportReadyRef.current = true;
      return;
    }
    let raf = 0;
    let tries = 0;
    const target = Math.min(page, numPages);
    const tick = () => {
      const slot = slotRefs.current.get(target);
      if (slot) {
        slot.scrollIntoView({ block: "start" });
        setCurrent(target);
        reportReadyRef.current = true;
        return;
      }
      if (tries++ < 30) raf = requestAnimationFrame(tick);
      else reportReadyRef.current = true;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [base, numPages, effectiveInitialView?.page]);

  // Report page/zoom/fit/rotation upward so the app can persist it (debounced there). Gated until
  // the initial restore ran so we don't immediately overwrite the saved position with the default.
  useEffect(() => {
    if (benchmarkEnabled || !reportReadyRef.current || !onViewState) return;
    onViewState({ page: current, scale, fit: fitMode, rotation });
  }, [benchmarkEnabled, current, scale, fitMode, rotation, onViewState]);

  if (!url) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-2">
        Open via the desktop app.
      </div>
    );
  }
  if (error) return <div className="m-4 text-sm text-copper-hi">PDF error: {error}</div>;

  return (
    <div className="flex h-full flex-col">
      <PdfToolbar
        panel={panel}
        hasOutline={!!outline && outline.length > 0}
        current={current}
        numPages={numPages}
        pageDraft={pageDraft}
        pageShake={pageShake}
        scaleDraft={scaleDraft}
        fitMode={fitMode}
        onTogglePanel={(p) => setPanel((cur) => (cur === p ? null : p))}
        onPageDraftChange={setPageDraft}
        onCommitPageDraft={commitPageDraft}
        onZoom={zoom}
        onScaleDraftChange={setScaleDraft}
        onCommitScaleDraft={commitScaleDraft}
        onSetFit={setFitMode}
        onRotate={rotate}
        findBar={findBar}
        findMode={findMode}
        onRequestFind={onRequestFind}
        onRequestReplace={onRequestReplace}
      />

      <PdfViewerBody
        panel={panel}
        outline={outline}
        pdfDoc={pdfDoc}
        numPages={numPages}
        current={current}
        rotation={rotation}
        base={base}
        pageSizes={pageSizes}
        scale={scale}
        renderErrors={renderErrors}
        scrollRef={scrollRef}
        slotRefs={slotRefs}
        onSelectDestination={goToDest}
        onSelectPage={goToPage}
        onWheel={onWheelZoom}
      />

      {pwPrompt && (
        <PdfPasswordPrompt
          retry={pwPrompt.retry}
          onSubmit={pwPrompt.onSubmit}
          onCancel={pwPrompt.onCancel}
        />
      )}
    </div>
  );
}
