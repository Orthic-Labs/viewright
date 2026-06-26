import { useCallback, useEffect, useRef, useState, type ReactNode, type WheelEvent as ReactWheelEvent } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
// Vite resolves the worker to a bundled URL — no CDN, fully offline.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css"; // .textLayer positioning + annotation styles
import type { SearchProvider, ViewMeta } from "../types";
import { ZOOM_MIN, ZOOM_MAX, boundedCanvasDpr, highlightSpan, viewportRotation, type OutlineNode, type Size } from "./pdfShared";
import { PdfToolbar } from "./PdfToolbar";
import { PdfViewerBody } from "./PdfViewerBody";
import { PdfPasswordPrompt } from "./PdfPasswordPrompt";
import { usePdfSearch } from "./usePdfSearch";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

// pdf.js fetches its image decoders (jbig2/openjpeg/qcms) by exact filename from this directory.
// The `pdfjsWasmAssets` Vite plugin serves them verbatim at /pdfjs/ in both dev and build, so the
// names match what pdf.js requests — content-hashed asset URLs would 404 and scanned pages would
// paint blank. Absolute (origin-rooted) so the worker resolves it regardless of its own location.
const pdfJsWasmUrl = "/pdfjs/";

export function PdfViewer({
  url,
  active = true,
  initialView,
  onViewState,
  registerSearchProvider,
  findBar,
}: {
  url?: string;
  active?: boolean;
  initialView?: ViewMeta;
  onViewState?: (m: ViewMeta) => void;
  registerSearchProvider?: (provider: SearchProvider | null) => void;
  /** Shared FindBar element (or null), rendered floating top-right of the page area. */
  findBar?: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const restoredRef = useRef(false); // applied initialView page once per document
  const reportReadyRef = useRef(false); // gate reporting until after the initial restore
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const renderedRef = useRef<Map<number, () => void>>(new Map()); // page → cleanup
  const visibleRef = useRef<Set<number>>(new Set());
  const pdfRef = useRef<PDFDocumentProxy | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null); // reactive handle for child panels
  const [numPages, setNumPages] = useState(0);
  const [base, setBase] = useState<Size | null>(null); // first-page size @ scale 1 (placeholder)
  const [pageSizes, setPageSizes] = useState<Map<number, Size>>(new Map()); // measured per-page sizes
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0); // 0 | 90 | 180 | 270, applied to every page
  const [current, setCurrent] = useState(1);
  const [pageDraft, setPageDraft] = useState<string | null>(null); // in-progress page-box edit
  const [pageShake, setPageShake] = useState(false); // brief shake on an invalid page-box entry
  const [error, setError] = useState<string | null>(null);
  const [renderErrors, setRenderErrors] = useState<Map<number, string>>(new Map());
  const [fitMode, setFitMode] = useState<"width" | "page" | null>("width");
  const [scaleDraft, setScaleDraft] = useState(() => String(Math.round(100 * 100)));
  const currentRaf = useRef<number | null>(null);
  // Password prompt, lifted into React so it renders as an app-native modal (not window.prompt).
  const [pwPrompt, setPwPrompt] = useState<{ retry: boolean; onSubmit: (pw: string) => void; onCancel: () => void } | null>(null);

  // Side panel (outline / thumbnails) + the document's outline tree (null until loaded; [] = none).
  // The panel choice persists across docs/sessions so a thumbnails/outline user keeps their layout.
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
  const [outline, setOutline] = useState<OutlineNode[] | null>(null);

  const goToPage = useCallback((n: number) => {
    const p = Math.max(1, Math.min(numPages, n));
    slotRefs.current.get(p)?.scrollIntoView({ block: "start" });
    setCurrent(p);
  }, [numPages]);

  // Find lives in its own hook (owns the match model + committed query). It returns the committed
  // query (highlight re-render dependency) and a ref the per-page render reads to apply <mark>s.
  const { queryRef, optionsRef } = usePdfSearch({ url, pdfRef, slotRefs, scrollRef, goToPage, registerSearchProvider });

  // --- Load document (+ password) -------------------------------------------------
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
    // Fetch the brokered bytes once in the renderer, then hand pdf.js a Uint8Array. This avoids
    // pdf.js worker/range fetching through the custom Tauri protocol, which was fragile for scanned
    // image-only pages even when the document metadata and text pages loaded.
    const controller = new AbortController();
    let task: ReturnType<typeof pdfjs.getDocument> | null = null;
    const load = async () => {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`PDF fetch failed: ${res.status} ${res.statusText}`.trim());
      const data = new Uint8Array(await res.arrayBuffer());
      if (cancelled) throw new Error("PDF load cancelled");
      task = pdfjs.getDocument({
        data,
        wasmUrl: pdfJsWasmUrl,
        useWorkerFetch: false,
        isOffscreenCanvasSupported: false,
        isImageDecoderSupported: false,
      });
      task.onPassword = (updatePassword: (p: string) => void, reason: number) => {
        // Surface an in-app modal instead of the native window.prompt. pdf.js re-invokes this with
        // reason===2 on a wrong password, so the modal just re-opens in retry mode.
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
            task?.destroy();
          },
        });
      };
      return task.promise;
    };
    load()
      .then(async (doc) => {
        if (cancelled) return;
        setPwPrompt(null);
        pdfRef.current = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        // Outline (bookmarks) — null when the PDF has none; drives the outline side panel.
        doc.getOutline().then((o) => {
          if (!cancelled) setOutline((o as OutlineNode[] | null) ?? []);
        }).catch(() => { if (!cancelled) setOutline([]); });
        const first = await doc.getPage(1);
        const v = first.getViewport({ scale: 1 });
        if (!cancelled) {
          setBase({ w: v.width, h: v.height });
          // Restore zoom/fit/rotation from saved state (page restore happens once slots mount, below).
          setRotation(((initialView?.rotation ?? 0) % 360 + 360) % 360);
          if (initialView?.fit) setFitMode(initialView.fit);
          else if (initialView?.scale) {
            setScale(initialView.scale);
            setFitMode(null);
          }
        }
      })
      .catch((e) => {
        if (!cancelled && !passwordCancelled && (e as { name?: string })?.name !== "AbortError") setError(String((e as { message?: unknown })?.message ?? e));
      });
    return () => {
      cancelled = true;
      controller.abort();
      renderedRef.current.forEach((cleanup) => cleanup());
      renderedRef.current.clear();
      task?.destroy();
      pdfRef.current = null;
    };
  }, [url]);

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
  }, [base, fitMode, rotation, applyFit]);

  // Recompute fit on container resize.
  useEffect(() => {
    if (!fitMode) return;
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => applyFit(fitMode));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitMode, applyFit]);

  // Measured page sizes are recorded at render time for the *current* rotation. When rotation
  // changes, those are stale — drop them so every slot falls back to the rotation-aware base
  // until its page re-renders. (Safe on initial load too: pages aren't rendered yet.)
  useEffect(() => {
    setPageSizes(new Map());
  }, [rotation]);

  // --- Render a single page (canvas @ DPR + positioned text layer) ----------------
  const renderPage = useCallback(
    async (n: number) => {
      const pdf = pdfRef.current;
      const slot = slotRefs.current.get(n);
      if (!pdf || !slot || renderedRef.current.has(n)) return;

      let disposed = false;
      let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | null = null;
      let textLayer: pdfjs.TextLayer | null = null;
      const cleanup = () => {
        disposed = true;
        renderTask?.cancel();
        textLayer?.cancel();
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

        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        renderTask = page.render({ canvas, canvasContext: ctx, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
        await renderTask.promise;
        if (disposed) return;

        const textDiv = document.createElement("div");
        textDiv.className = "textLayer";
        slot.appendChild(textDiv);
        textLayer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: textDiv, viewport });
        await textLayer.render();
        if (disposed) return;

        // Apply find highlights to this freshly-rendered text layer.
        const q = queryRef.current;
        if (q) textDiv.querySelectorAll<HTMLElement>("span").forEach((s) => highlightSpan(s, q, optionsRef.current));
      } catch (e) {
        if (!disposed) {
          const message = String((e as { message?: unknown })?.message ?? e);
          setRenderErrors((prev) => {
            const next = new Map(prev);
            next.set(n, message);
            return next;
          });
        }
      }
    },
    [scale, rotation],
  );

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
            renderedRef.current.get(n)?.(); // unload off-screen page
          }
        }
      },
      { root, rootMargin: "150% 0px" },
    );
    slotRefs.current.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [base, scale, numPages, renderPage]);

  const updateCurrentPage = useCallback(() => {
    const root = scrollRef.current;
    if (!root || slotRefs.current.size === 0) return;
    const rootRect = root.getBoundingClientRect();
    const centerY = rootRect.top + rootRect.height / 2;
    let bestPage = current;
    let bestDistance = Number.POSITIVE_INFINITY;

    slotRefs.current.forEach((slot, page) => {
      const rect = slot.getBoundingClientRect();
      if (rect.bottom < rootRect.top || rect.top > rootRect.bottom) return;
      const distance = Math.abs(rect.top + rect.height / 2 - centerY);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestPage = page;
      }
    });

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
  }, [base, scale, updateCurrentPage]);

  // Navigate to an outline destination. `dest` is either a named destination (string → resolve via
  // getDestination) or an explicit array whose first element is a page ref → getPageIndex.
  const goToDest = async (dest: string | unknown[] | null) => {
    const pdf = pdfRef.current;
    if (!pdf || !dest) return;
    try {
      const explicit = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
      const ref = Array.isArray(explicit) ? explicit[0] : null;
      if (!ref) return;
      const pageIndex = await pdf.getPageIndex(ref as Parameters<PDFDocumentProxy["getPageIndex"]>[0]);
      goToPage(pageIndex + 1);
    } catch {
      /* malformed destination — ignore */
    }
  };

  // Commit the page box only on Enter/blur — typing "12" shouldn't jump to page 1 then 12 mid-entry.
  const commitPageDraft = () => {
    if (pageDraft == null) return;
    const n = Number(pageDraft);
    if (Number.isFinite(n) && n >= 1 && (numPages === 0 || n <= numPages)) {
      goToPage(n);
    } else {
      // Out-of-range / non-numeric: shake the box instead of silently snapping or going nowhere.
      setPageShake(true);
      window.setTimeout(() => setPageShake(false), 360);
    }
    setPageDraft(null);
  };
  const zoom = (delta: number) => {
    setFitMode(null);
    setScale((s) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +(s + delta).toFixed(2))));
  };
  // Keep scaleDraft in sync with the actual scale (from zoom, fit, wheel).
  useEffect(() => {
    setScaleDraft(String(Math.round(scale * 100)));
  }, [scale]);
  const commitScaleDraft = () => {
    const parsed = Number.parseInt(scaleDraft, 10);
    if (Number.isNaN(parsed)) { setScaleDraft(String(Math.round(scale * 100))); return; }
    const clamped = Math.max(Math.round(ZOOM_MIN * 100), Math.min(Math.round(ZOOM_MAX * 100), parsed));
    setFitMode(null);
    setScale(clamped / 100);
    setScaleDraft(String(clamped));
  };
  const onWheelZoom = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    zoom(e.deltaY < 0 ? 0.1 : -0.1);
  };
  // Rotate all pages by ±90°, normalized to 0/90/180/270. Fit recomputes via the rotation dep.
  const rotate = (delta: number) => setRotation((r) => (((r + delta) % 360) + 360) % 360);

  // Keyboard: Home/End page nav, Ctrl/Cmd + =/+/-/0 zoom when the scroll area is focused.
  useEffect(() => {
    if (!active) return;
    const el = scrollRef.current;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingTarget =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          target.closest("[contenteditable='true']"));
      if (isTypingTarget) return;
      if (e.key === "Home" && el && document.activeElement === el) {
        goToPage(1);
        e.preventDefault();
      } else if (e.key === "End" && el && document.activeElement === el) {
        goToPage(numPages);
        e.preventDefault();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+")) {
        setFitMode(null);
        setScale((s) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +(s + 0.15).toFixed(2))));
        e.preventDefault();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "-") {
        setFitMode(null);
        setScale((s) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +(s - 0.15).toFixed(2))));
        e.preventDefault();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        setFitMode("width");
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, goToPage, numPages]);

  // Restore the saved page once the document is loaded and its slots exist (run once per doc).
  useEffect(() => {
    if (restoredRef.current || !base || numPages === 0) return;
    restoredRef.current = true;
    const page = initialView?.page;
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
  }, [base, numPages, initialView?.page]);

  // Report page/zoom/fit/rotation upward so the app can persist it (debounced there). Gated until
  // the initial restore ran so we don't immediately overwrite the saved position with the default.
  useEffect(() => {
    if (!reportReadyRef.current || !onViewState) return;
    onViewState({ page: current, scale, fit: fitMode, rotation });
  }, [current, scale, fitMode, rotation, onViewState]);

  if (!url) {
    return <div className="flex h-full items-center justify-center font-mono text-sm text-muted-2">Open via the desktop app.</div>;
  }
  if (error) return <div className="m-4 font-mono text-sm text-copper-hi">PDF error: {error}</div>;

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
      />

      <PdfViewerBody
        findBar={findBar}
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

      {pwPrompt && <PdfPasswordPrompt retry={pwPrompt.retry} onSubmit={pwPrompt.onSubmit} onCancel={pwPrompt.onCancel} />}
    </div>
  );
}
