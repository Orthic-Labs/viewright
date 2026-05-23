import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { SearchProvider } from "../types";
import { MARK_ACTIVE_BG, MARK_BG, highlightSpan, type Match } from "./pdfShared";

/**
 * PDF find, exposed as the app's shared `SearchProvider`. Owns the match model and the committed
 * query (which the viewer's render path reads via the returned `queryRef` to draw <mark>s, and uses
 * as a dependency to re-highlight already-rendered pages). Page text is extracted once per page and
 * cached; rapid typing supersedes in-flight runs via a sequence guard. Read-only — no replace.
 *
 * The viewer passes in the shared `pdfRef`/`slotRefs` and a `goToPage` so the active match can be
 * scrolled into view. Search state resets whenever `url` changes (new document).
 */
export function usePdfSearch({
  url,
  pdfRef,
  slotRefs,
  scrollRef,
  goToPage,
  registerSearchProvider,
}: {
  url?: string;
  pdfRef: React.MutableRefObject<PDFDocumentProxy | null>;
  slotRefs: React.MutableRefObject<Map<number, HTMLDivElement>>;
  scrollRef: React.RefObject<HTMLDivElement>;
  goToPage: (n: number) => void;
  registerSearchProvider?: (provider: SearchProvider | null) => void;
}) {
  const [committedQuery, setCommittedQuery] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  const pageTextRef = useRef<Map<number, string>>(new Map()); // page → lowercased text (find cache)
  const queryRef = useRef(""); // committed query, read by the viewer's renderPage to highlight
  const activeMarkRef = useRef<HTMLElement | null>(null);
  const searchSeqRef = useRef(0); // bumped per search; guards stale overlapping runSearch results
  const matchesLenRef = useRef(0); // live match count for stable next()/prev() provider methods

  queryRef.current = committedQuery;
  matchesLenRef.current = matches.length;

  // --- Find: extract text, count matches, navigate -------------------------------
  // NOTE (approximate by design): the match COUNT comes from each page's getTextContent() items
  // joined with a space, while the highlight <mark>s are applied per rendered text-layer span. A
  // query that straddles a text-item/span boundary can be counted but not visibly highlighted (and
  // vice versa). This is accepted as approximate PDF search — exact parity would require building
  // both from one shared item→DOM mapping. The page-nav fallback always lands on the right page.
  const runSearch = useCallback(
    async (raw: string): Promise<Match[]> => {
      const pdf = pdfRef.current;
      const q = raw.trim().toLowerCase();
      const seq = ++searchSeqRef.current; // supersede any in-flight search (rapid typing on big docs)
      if (!pdf || !q) {
        setMatches([]);
        setActiveIdx(0);
        return [];
      }
      for (let n = 1; n <= pdf.numPages; n++) {
        if (searchSeqRef.current !== seq) return []; // a newer query started — abandon this one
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
      if (searchSeqRef.current !== seq) return []; // superseded during extraction — don't clobber newer matches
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
      return found;
    },
    [pdfRef],
  );

  // SearchProvider for the app's shared FindBar. find() sets the committed query (drives the
  // <mark> highlight render) and runs the page-text search; next/prev step the active match (read
  // the live count from a ref so the methods stay referentially stable — FindBar re-finds when the
  // provider identity changes). PDF search is read-only, so no replace.
  const providerFind = useCallback(
    async (raw: string) => {
      setCommittedQuery(raw.trim().toLowerCase());
      const found = await runSearch(raw);
      return { count: found.length };
    },
    [runSearch],
  );
  const providerNext = useCallback(() => {
    setActiveIdx((i) => (matchesLenRef.current ? (i + 1) % matchesLenRef.current : 0));
  }, []);
  const providerPrev = useCallback(() => {
    setActiveIdx((i) => (matchesLenRef.current ? (i - 1 + matchesLenRef.current) % matchesLenRef.current : 0));
  }, []);
  const providerClose = useCallback(() => {
    setCommittedQuery("");
    setMatches([]);
    setActiveIdx(0);
    activeMarkRef.current = null;
  }, []);
  const searchProvider = useMemo<SearchProvider>(
    () => ({ kind: "pdf", canReplace: false, find: providerFind, next: providerNext, prev: providerPrev, close: providerClose }),
    [providerFind, providerNext, providerPrev, providerClose],
  );
  // Re-register on `url` change too: switching documents fires DocumentRouter's cleanup (which
  // nulls the provider), so we must re-assert ours for the new document. Effect setups run
  // child-first, so this re-register lands after the parent's cleanup.
  useEffect(() => {
    if (!registerSearchProvider) return;
    registerSearchProvider(searchProvider);
    return () => registerSearchProvider(null);
  }, [registerSearchProvider, searchProvider, url]);

  // Reset all search state when the document changes.
  useEffect(() => {
    pageTextRef.current.clear();
    searchSeqRef.current++;
    activeMarkRef.current = null;
    setCommittedQuery("");
    setMatches([]);
    setActiveIdx(0);
  }, [url]);

  // Re-apply highlights to all *currently-rendered* text layers whenever the query changes — in
  // place, without tearing pages down (that teardown was the typing jitter). Pages that scroll in
  // afterward are highlighted by renderPage via queryRef. Empty query flattens stale marks away.
  useEffect(() => {
    const q = committedQuery;
    slotRefs.current.forEach((slot) => {
      const layer = slot.querySelector<HTMLElement>(".textLayer");
      if (!layer) return;
      layer.querySelectorAll<HTMLElement>("span").forEach((span) => {
        if (q) highlightSpan(span, q);
        else if (span.childElementCount > 0) span.replaceChildren(document.createTextNode(span.textContent ?? ""));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [committedQuery]);

  // Emphasize the active match and bring it into view. Only scrolls when the match isn't already
  // visible — so typing letter-by-letter (each keystroke re-runs this) doesn't keep yanking the
  // page around once the first match is on screen. `goToPage` is used only as a fallback when the
  // match's page hasn't rendered yet (so its <mark> doesn't exist to scroll to).
  useEffect(() => {
    if (matches.length === 0) return;
    const m = matches[activeIdx];
    if (!m) return;
    let raf = 0;
    let tries = 0;
    let navigated = false;
    const tick = () => {
      const slot = slotRefs.current.get(m.page);
      const marks = slot?.querySelectorAll<HTMLElement>("mark");
      if (marks && marks.length > m.occ) {
        if (activeMarkRef.current && activeMarkRef.current !== marks[m.occ]) {
          activeMarkRef.current.style.background = MARK_BG;
        }
        const el = marks[m.occ];
        el.style.background = MARK_ACTIVE_BG;
        activeMarkRef.current = el;
        // Scroll only if the mark sits outside the visible scroll area.
        const root = scrollRef.current;
        if (root) {
          const er = el.getBoundingClientRect();
          const cr = root.getBoundingClientRect();
          if (er.top < cr.top || er.bottom > cr.bottom) el.scrollIntoView({ block: "center" });
        }
        return;
      }
      // Mark not found yet — nudge to the page once, then keep waiting for it to render.
      if (!navigated) {
        goToPage(m.page);
        navigated = true;
      }
      if (tries++ < 60) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIdx, matches]);

  // `committedQuery` drives the viewer's highlight re-render dependency; `queryRef` is read by its
  // per-page render to apply <mark>s as pages render in.
  return { committedQuery, queryRef };
}
