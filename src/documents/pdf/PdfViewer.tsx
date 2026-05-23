import { useCallback, useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
// Vite resolves the worker to a bundled URL — no CDN, fully offline.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css"; // .textLayer positioning + annotation styles
import type { ViewMeta } from "../types";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 5;

const MARK_BG = "rgba(196,106,61,.40)"; // copper @ 40%
const MARK_ACTIVE_BG = "#f0a060";

interface Size {
  w: number;
  h: number;
}
interface Match {
  page: number;
  occ: number; // 0-based occurrence index within that page (text order)
}
/** A node in the PDF's outline (bookmarks). `dest` is a named or explicit destination; `items`
 *  are nested children. Shape mirrors what pdf.js `getOutline()` returns. */
interface OutlineNode {
  title: string;
  bold: boolean;
  italic: boolean;
  dest: string | unknown[] | null;
  url: string | null;
  items: OutlineNode[];
}

/** Wrap every case-insensitive occurrence of `q` inside a rendered text-layer span with <mark>. */
function highlightSpan(span: HTMLElement, q: string) {
  const text = span.textContent ?? "";
  const lower = text.toLowerCase();
  if (!lower.includes(q)) return;
  const frag = document.createDocumentFragment();
  let pos = 0;
  let idx = lower.indexOf(q);
  while (idx !== -1) {
    if (idx > pos) frag.appendChild(document.createTextNode(text.slice(pos, idx)));
    const mark = document.createElement("mark");
    mark.style.cssText = `background:${MARK_BG};color:inherit;border-radius:2px`;
    mark.textContent = text.slice(idx, idx + q.length);
    frag.appendChild(mark);
    pos = idx + q.length;
    idx = lower.indexOf(q, pos);
  }
  if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos)));
  span.replaceChildren(frag);
}

export function PdfViewer({ url, initialView, onViewState }: { url?: string; initialView?: ViewMeta; onViewState?: (m: ViewMeta) => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const restoredRef = useRef(false); // applied initialView page once per document
  const reportReadyRef = useRef(false); // gate reporting until after the initial restore
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const renderedRef = useRef<Map<number, () => void>>(new Map()); // page → cleanup
  const visibleRef = useRef<Set<number>>(new Set());
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const pageTextRef = useRef<Map<number, string>>(new Map()); // page → lowercased text (find cache)
  const queryRef = useRef(""); // committed query, read by renderPage to highlight
  const activeMarkRef = useRef<HTMLElement | null>(null);
  const searchSeqRef = useRef(0); // bumped per search; guards stale overlapping runSearch results

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null); // reactive handle for child panels
  const [numPages, setNumPages] = useState(0);
  const [base, setBase] = useState<Size | null>(null); // first-page size @ scale 1 (placeholder)
  const [pageSizes, setPageSizes] = useState<Map<number, Size>>(new Map()); // measured per-page sizes
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0); // 0 | 90 | 180 | 270, applied to every page
  const [current, setCurrent] = useState(1);
  const [pageDraft, setPageDraft] = useState<string | null>(null); // in-progress page-box edit
  const [error, setError] = useState<string | null>(null);
  const [fitMode, setFitMode] = useState<"width" | "page" | null>("width");
  const currentRaf = useRef<number | null>(null);
  // Password prompt, lifted into React so it renders as an app-native modal (not window.prompt).
  const [pwPrompt, setPwPrompt] = useState<{ retry: boolean; onSubmit: (pw: string) => void; onCancel: () => void } | null>(null);

  // Side panel (outline / thumbnails) + the document's outline tree (null until loaded; [] = none).
  const [panel, setPanel] = useState<null | "outline" | "thumbs">(null);
  const [outline, setOutline] = useState<OutlineNode[] | null>(null);

  // Find state.
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [committedQuery, setCommittedQuery] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const findInputRef = useRef<HTMLInputElement>(null);

  queryRef.current = committedQuery;

  // --- Load document (+ password) -------------------------------------------------
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let passwordCancelled = false;
    renderedRef.current.forEach((cleanup) => cleanup());
    renderedRef.current.clear();
    slotRefs.current.clear();
    visibleRef.current.clear();
    pageTextRef.current.clear();
    pdfRef.current = null;
    restoredRef.current = false;
    reportReadyRef.current = false;
    setError(null);
    setNumPages(0);
    setBase(null);
    setPageSizes(new Map());
    setCurrent(1);
    setMatches([]);
    setPwPrompt(null);
    setOutline(null);
    setPdfDoc(null);
    // URL-based load lets pdf.js issue HTTP range requests against the Tauri asset protocol,
    // fetching pages on demand instead of pulling the whole file into memory up front.
    const task = pdfjs.getDocument({ url });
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
          task.destroy();
        },
      });
    };
    task.promise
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
        if (!cancelled && !passwordCancelled) setError(String(e?.message ?? e));
      });
    return () => {
      cancelled = true;
      renderedRef.current.forEach((cleanup) => cleanup());
      renderedRef.current.clear();
      task.destroy();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, fitMode, rotation]);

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
        const viewport = page.getViewport({ scale, rotation });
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

        const dpr = window.devicePixelRatio || 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        canvas.className = "absolute left-0 top-0";
        slot.appendChild(canvas);

        const ctx = canvas.getContext("2d")!;
        renderTask = page.render({ canvasContext: ctx, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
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
        if (q) textDiv.querySelectorAll<HTMLElement>("span").forEach((s) => highlightSpan(s, q));
      } catch {
        /* a cancelled/failed page render is non-fatal */
      }
    },
    [scale, rotation],
  );

  // --- Virtualization: render pages near the viewport, drop the rest --------------
  // Re-runs on committedQuery so highlights apply/clear on already-visible pages.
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
  }, [base, scale, numPages, renderPage, committedQuery]);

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

  const goToPage = (n: number) => {
    const p = Math.max(1, Math.min(numPages, n));
    slotRefs.current.get(p)?.scrollIntoView({ block: "start" });
    setCurrent(p);
  };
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
    if (Number.isFinite(n) && n >= 1) goToPage(n);
    setPageDraft(null);
  };
  const zoom = (delta: number) => {
    setFitMode(null);
    setScale((s) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +(s + delta).toFixed(2))));
  };
  // Rotate all pages by ±90°, normalized to 0/90/180/270. Fit recomputes via the rotation dep.
  const rotate = (delta: number) => setRotation((r) => (((r + delta) % 360) + 360) % 360);

  // --- Find: extract text, count matches, navigate -------------------------------
  // NOTE (approximate by design): the match COUNT comes from each page's getTextContent() items
  // joined with a space, while the highlight <mark>s are applied per rendered text-layer span. A
  // query that straddles a text-item/span boundary can be counted but not visibly highlighted (and
  // vice versa). This is accepted as approximate PDF search — exact parity would require building
  // both from one shared item→DOM mapping. The page-nav fallback always lands on the right page.
  const runSearch = useCallback(async (raw: string) => {
    const pdf = pdfRef.current;
    const q = raw.trim().toLowerCase();
    const seq = ++searchSeqRef.current; // supersede any in-flight search (rapid typing on big docs)
    if (!pdf || !q) {
      setMatches([]);
      setActiveIdx(0);
      return;
    }
    for (let n = 1; n <= pdf.numPages; n++) {
      if (searchSeqRef.current !== seq) return; // a newer query started — abandon this one
      if (pageTextRef.current.has(n)) continue;
      try {
        const page = await pdf.getPage(n);
        const tc = await page.getTextContent();
        const s = tc.items.map((it) => ("str" in it ? it.str : "")).join(" ").toLowerCase();
        pageTextRef.current.set(n, s);
      } catch {
        pageTextRef.current.set(n, "");
      }
    }
    if (searchSeqRef.current !== seq) return; // superseded during extraction — don't clobber newer matches
    const found: Match[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const text = pageTextRef.current.get(n) ?? "";
      let idx = text.indexOf(q);
      let occ = 0;
      while (idx !== -1) {
        found.push({ page: n, occ });
        occ++;
        idx = text.indexOf(q, idx + q.length);
      }
    }
    setMatches(found);
    setActiveIdx(0);
  }, []);

  // Debounce typed query → committed query (drives search + highlight re-render).
  useEffect(() => {
    const t = setTimeout(() => setCommittedQuery(query.trim().toLowerCase()), 250);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    void runSearch(committedQuery);
  }, [committedQuery, runSearch]);

  // Scroll the active match into view + emphasize it, once its page has rendered + highlighted.
  useEffect(() => {
    if (matches.length === 0) return;
    const m = matches[activeIdx];
    if (!m) return;
    goToPage(m.page);
    let raf = 0;
    let tries = 0;
    const tick = () => {
      const slot = slotRefs.current.get(m.page);
      const marks = slot?.querySelectorAll<HTMLElement>("mark");
      if (marks && marks.length > m.occ) {
        if (activeMarkRef.current && activeMarkRef.current !== marks[m.occ]) {
          activeMarkRef.current.style.background = MARK_BG;
          activeMarkRef.current.style.color = "inherit";
        }
        const el = marks[m.occ];
        el.style.background = MARK_ACTIVE_BG;
        el.style.color = "#111";
        el.scrollIntoView({ block: "center" });
        activeMarkRef.current = el;
        return;
      }
      // else: goToPage(m.page) above already navigated to the page (guaranteed fallback); we just
      // couldn't pinpoint the exact occurrence within ~1s of frames.
      if (tries++ < 60) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIdx, matches]);

  const stepMatch = (delta: number) => {
    if (matches.length === 0) return;
    setActiveIdx((i) => (i + delta + matches.length) % matches.length);
  };
  const closeFind = () => {
    setFindOpen(false);
    setQuery("");
    setCommittedQuery("");
    setMatches([]);
    activeMarkRef.current = null;
  };

  // Keyboard: Home/End page nav (in the scroll area), Ctrl/Cmd+F find, Esc close find.
  useEffect(() => {
    const el = scrollRef.current;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
      } else if (e.key === "Home" && el && document.activeElement === el) {
        goToPage(1);
        e.preventDefault();
      } else if (e.key === "End" && el && document.activeElement === el) {
        goToPage(numPages);
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numPages]);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, numPages]);

  // Report page/zoom/fit upward so the app can persist it (debounced there). Gated until the
  // initial restore ran so we don't immediately overwrite the saved position with the default.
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
      {/* Toolbar */}
      <div className="no-print flex items-center justify-between border-b border-line px-4 py-1.5 font-mono text-xs text-muted">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setPanel((p) => (p === "thumbs" ? null : "thumbs"))}
            className={`rounded px-2 py-0.5 ${panel === "thumbs" ? "text-copper-hi" : "hover:text-paper"}`}
            title="Page thumbnails"
          >
            pages
          </button>
          <button
            onClick={() => setPanel((p) => (p === "outline" ? null : "outline"))}
            disabled={!outline || outline.length === 0}
            className={`rounded px-2 py-0.5 ${panel === "outline" ? "text-copper-hi" : "hover:text-paper"} disabled:opacity-30`}
            title={outline && outline.length === 0 ? "No outline in this PDF" : "Outline (bookmarks)"}
          >
            outline
          </button>
          <span className="mx-1 text-muted-2">|</span>
          <input
            type="number"
            value={pageDraft ?? current}
            onChange={(e) => setPageDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitPageDraft();
                (e.target as HTMLInputElement).blur();
              }
            }}
            onBlur={commitPageDraft}
            className="w-12 rounded border border-line bg-ink px-1 py-0.5 text-center text-paper outline-none focus:border-copper"
          />
          <span className="text-muted-2">/ {numPages || "…"}</span>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => zoom(-0.15)} className="rounded px-2 py-0.5 hover:text-paper">−</button>
          <span className="w-12 text-center text-muted-2">{Math.round(scale * 100)}%</span>
          <button onClick={() => zoom(0.15)} className="rounded px-2 py-0.5 hover:text-paper">+</button>
          <span className="mx-1 text-muted-2">|</span>
          <button onClick={() => setFitMode("width")} className={`rounded px-2 py-0.5 ${fitMode === "width" ? "text-copper-hi" : "hover:text-paper"}`}>fit width</button>
          <button onClick={() => setFitMode("page")} className={`rounded px-2 py-0.5 ${fitMode === "page" ? "text-copper-hi" : "hover:text-paper"}`}>fit page</button>
          <span className="mx-1 text-muted-2">|</span>
          <button onClick={() => rotate(-90)} className="rounded px-2 py-0.5 hover:text-paper" title="Rotate left">↺</button>
          <button onClick={() => rotate(90)} className="rounded px-2 py-0.5 hover:text-paper" title="Rotate right">↻</button>
          <span className="mx-1 text-muted-2">|</span>
          <button
            onClick={() => {
              setFindOpen(true);
              requestAnimationFrame(() => findInputRef.current?.focus());
            }}
            className={`rounded px-2 py-0.5 ${findOpen ? "text-copper-hi" : "hover:text-paper"}`}
            title="Find (Ctrl+F)"
          >
            find
          </button>
        </div>
      </div>

      {/* Find bar */}
      {findOpen && (
        <div className="no-print flex items-center gap-2 border-b border-line bg-panel px-4 py-1.5 font-mono text-xs text-muted">
          <input
            ref={findInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                stepMatch(e.shiftKey ? -1 : 1);
              } else if (e.key === "Escape") {
                e.preventDefault();
                closeFind();
              }
            }}
            placeholder="Find in document…"
            className="w-56 rounded border border-line bg-ink px-2 py-0.5 text-paper outline-none focus:border-copper"
          />
          <span className="min-w-16 text-center text-muted-2">
            {committedQuery ? (matches.length ? `${activeIdx + 1} / ${matches.length}` : "0 / 0") : ""}
          </span>
          <button onClick={() => stepMatch(-1)} disabled={!matches.length} className="rounded px-2 py-0.5 hover:text-paper disabled:opacity-40" title="Previous (Shift+Enter)">↑</button>
          <button onClick={() => stepMatch(1)} disabled={!matches.length} className="rounded px-2 py-0.5 hover:text-paper disabled:opacity-40" title="Next (Enter)">↓</button>
          <button onClick={closeFind} className="ml-auto rounded px-2 py-0.5 hover:text-paper" title="Close (Esc)">✕</button>
        </div>
      )}

      {/* Body: optional side panel + page scroll area */}
      <div className="flex min-h-0 flex-1">
        {panel && (
          <aside className={`no-print shrink-0 overflow-hidden border-r border-line bg-panel ${panel === "outline" ? "w-64" : "w-44"}`}>
            {panel === "outline" && outline && outline.length > 0 && (
              <div className="h-full overflow-auto py-2 font-mono text-xs">
                <OutlineTree nodes={outline} onSelect={goToDest} />
              </div>
            )}
            {panel === "thumbs" && pdfDoc && (
              <Thumbnails pdf={pdfDoc} numPages={numPages} current={current} rotation={rotation} onSelect={goToPage} />
            )}
          </aside>
        )}

        {/* Pages */}
        <div ref={scrollRef} tabIndex={0} className="min-h-0 flex-1 overflow-auto bg-ink/40 outline-none">
          <div className="flex flex-col items-center gap-4 py-6">
            {base &&
              Array.from({ length: numPages }, (_, i) => i + 1).map((n) => {
                // Unrendered slots fall back to base; swap its dims on 90°/270° so the placeholder
                // reserves the rotated footprint and the page doesn't jump when it renders.
                const fallback = rotation % 180 !== 0 ? { w: base.h, h: base.w } : base;
                const sz = pageSizes.get(n) ?? fallback;
                return (
                  <div
                    key={n}
                    data-page={n}
                    ref={(el) => {
                      if (el) slotRefs.current.set(n, el);
                      else slotRefs.current.delete(n);
                    }}
                    className="relative bg-white shadow"
                    style={{ width: sz.w * scale, height: sz.h * scale }}
                  />
                );
              })}
          </div>
        </div>
      </div>

      {pwPrompt && <PasswordPrompt retry={pwPrompt.retry} onSubmit={pwPrompt.onSubmit} onCancel={pwPrompt.onCancel} />}
    </div>
  );
}

const THUMB_W = 130; // CSS px width of a thumbnail canvas

// Page-thumbnail rail. Lazily renders each page to a small canvas as it scrolls into the rail
// (IntersectionObserver), caches the result, and re-renders when rotation changes. Clicking a
// thumbnail navigates the main view; the current page is highlighted and scrolled into view.
function Thumbnails({
  pdf,
  numPages,
  current,
  rotation,
  onSelect,
}: {
  pdf: PDFDocumentProxy;
  numPages: number;
  current: number;
  rotation: number;
  onSelect: (n: number) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const renderedRef = useRef<Set<number>>(new Set());

  const renderThumb = useCallback(
    async (n: number) => {
      if (renderedRef.current.has(n)) return;
      renderedRef.current.add(n);
      const slot = slotRefs.current.get(n);
      if (!slot) return;
      try {
        const page = await pdf.getPage(n);
        const unit = page.getViewport({ scale: 1, rotation });
        const scale = THUMB_W / unit.width;
        const vp = page.getViewport({ scale, rotation });
        const dpr = window.devicePixelRatio || 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(vp.width * dpr);
        canvas.height = Math.floor(vp.height * dpr);
        canvas.style.width = `${vp.width}px`;
        canvas.style.height = `${vp.height}px`;
        const ctx = canvas.getContext("2d")!;
        await page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined }).promise;
        slot.querySelector("canvas")?.remove();
        slot.appendChild(canvas);
      } catch {
        renderedRef.current.delete(n); // allow a retry on the next intersection
      }
    },
    [pdf, rotation],
  );

  // (Re)render visible thumbnails. Re-runs when rotation changes: clear the cache + existing
  // canvases so each page re-rasterizes at the new orientation.
  useEffect(() => {
    renderedRef.current.clear();
    slotRefs.current.forEach((el) => el.querySelector("canvas")?.remove());
    const root = rootRef.current;
    if (!root) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) void renderThumb(Number((e.target as HTMLElement).dataset.page));
        }
      },
      { root, rootMargin: "200px 0px" },
    );
    slotRefs.current.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [renderThumb, numPages]);

  // Keep the current page's thumbnail visible as the main view scrolls.
  useEffect(() => {
    slotRefs.current.get(current)?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [current]);

  return (
    <div ref={rootRef} className="h-full overflow-auto py-2 font-mono text-[11px]">
      {Array.from({ length: numPages }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          onClick={() => onSelect(n)}
          className="flex w-full flex-col items-center gap-1 py-1.5"
          title={`Page ${n}`}
        >
          <div
            data-page={n}
            ref={(el) => {
              if (el) slotRefs.current.set(n, el);
              else slotRefs.current.delete(n);
            }}
            className={`flex items-center justify-center overflow-hidden border bg-white ${n === current ? "border-copper" : "border-line"}`}
            style={{ width: THUMB_W, minHeight: Math.round(THUMB_W * 1.3) }}
          />
          <span className={n === current ? "text-copper-hi" : "text-muted-2"}>{n}</span>
        </button>
      ))}
    </div>
  );
}

// Recursive outline (bookmarks) tree. Each node with a destination is a clickable row; nodes with
// children get an expand/collapse chevron (expanded by default).
function OutlineTree({ nodes, onSelect, depth = 0 }: { nodes: OutlineNode[]; onSelect: (dest: string | unknown[] | null) => void; depth?: number }) {
  return (
    <ul>
      {nodes.map((node, i) => (
        <OutlineRow key={i} node={node} onSelect={onSelect} depth={depth} />
      ))}
    </ul>
  );
}

function OutlineRow({ node, onSelect, depth }: { node: OutlineNode; onSelect: (dest: string | unknown[] | null) => void; depth: number }) {
  const [open, setOpen] = useState(true);
  const hasKids = node.items && node.items.length > 0;
  return (
    <li>
      <div className="flex items-center text-muted hover:text-paper" style={{ paddingLeft: depth * 12 + 4 }}>
        {hasKids ? (
          <button onClick={() => setOpen((o) => !o)} className="w-4 shrink-0 text-muted-2 hover:text-paper" title={open ? "Collapse" : "Expand"}>
            {open ? "▾" : "▸"}
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <button
          onClick={() => onSelect(node.dest)}
          disabled={!node.dest}
          className={`flex-1 truncate py-1 pr-2 text-left ${node.bold ? "font-semibold" : ""} ${node.italic ? "italic" : ""} disabled:cursor-default disabled:opacity-60`}
          title={node.title}
        >
          {node.title || "Untitled"}
        </button>
      </div>
      {hasKids && open && <OutlineTree nodes={node.items} onSelect={onSelect} depth={depth + 1} />}
    </li>
  );
}

// App-native PDF password modal (replaces window.prompt). Keyboard-accessible: autofocus, Enter to
// submit, Esc to cancel.
function PasswordPrompt({ retry, onSubmit, onCancel }: { retry: boolean; onSubmit: (pw: string) => void; onCancel: () => void }) {
  const [pw, setPw] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div className="w-[400px] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-1 font-serif text-lg font-semibold text-paper">Password required</p>
        <p className="mb-4 text-sm text-muted">
          {retry ? "Incorrect password. Try again." : "This PDF is password-protected."}
        </p>
        <input
          ref={inputRef}
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (pw) onSubmit(pw);
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCancel();
            }
          }}
          placeholder="Password"
          className="mb-5 w-full rounded border border-line bg-ink px-3 py-1.5 font-mono text-sm text-paper outline-none focus:border-copper"
        />
        <div className="flex justify-end gap-2 font-mono text-xs">
          <button onClick={onCancel} className="rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
            Cancel
          </button>
          <button onClick={() => pw && onSubmit(pw)} disabled={!pw} className="rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30 disabled:opacity-40">
            Unlock
          </button>
        </div>
      </div>
    </div>
  );
}
