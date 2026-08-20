import {
  useCallback,
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { ZOOM_MAX, ZOOM_MIN } from "./pdfShared";

interface UsePdfViewControlsArgs {
  active: boolean;
  numPages: number;
  pageDraft: string | null;
  scale: number;
  scaleDraft: string;
  scrollRef: MutableRefObject<HTMLDivElement | null>;
  pdfRef: MutableRefObject<PDFDocumentProxy | null>;
  goToPage: (page: number) => void;
  setPageDraft: Dispatch<SetStateAction<string | null>>;
  setPageShake: Dispatch<SetStateAction<boolean>>;
  setScale: Dispatch<SetStateAction<number>>;
  setScaleDraft: Dispatch<SetStateAction<string>>;
  setFitMode: Dispatch<SetStateAction<"width" | "page" | null>>;
  setRotation: Dispatch<SetStateAction<number>>;
}

export function isPdfTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    (target instanceof HTMLElement && target.isContentEditable) ||
    target.closest("[contenteditable='true']") !== null
  );
}

export function usePdfViewControls({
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
}: UsePdfViewControlsArgs) {
  const goToDest = useCallback(
    async (dest: string | unknown[] | null) => {
      const pdf = pdfRef.current;
      if (!pdf || !dest) return;
      try {
        const explicit = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
        const ref = Array.isArray(explicit) ? explicit[0] : null;
        if (!ref) return;
        const pageIndex = await pdf.getPageIndex(
          ref as Parameters<PDFDocumentProxy["getPageIndex"]>[0],
        );
        goToPage(pageIndex + 1);
      } catch {
        /* malformed destination - ignore */
      }
    },
    [goToPage, pdfRef],
  );

  const commitPageDraft = useCallback(() => {
    if (pageDraft == null) return;
    const n = Number(pageDraft);
    if (Number.isFinite(n) && n >= 1 && (numPages === 0 || n <= numPages)) {
      goToPage(n);
    } else {
      setPageShake(true);
      window.setTimeout(() => setPageShake(false), 360);
    }
    setPageDraft(null);
  }, [goToPage, numPages, pageDraft, setPageDraft, setPageShake]);

  const zoom = useCallback(
    (delta: number) => {
      setFitMode(null);
      setScale((s) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +(s + delta).toFixed(2))));
    },
    [setFitMode, setScale],
  );

  useEffect(() => {
    setScaleDraft(String(Math.round(scale * 100)));
  }, [scale, setScaleDraft]);

  const commitScaleDraft = useCallback(() => {
    const parsed = Number.parseInt(scaleDraft, 10);
    if (Number.isNaN(parsed)) {
      setScaleDraft(String(Math.round(scale * 100)));
      return;
    }
    const clamped = Math.max(
      Math.round(ZOOM_MIN * 100),
      Math.min(Math.round(ZOOM_MAX * 100), parsed),
    );
    setFitMode(null);
    setScale(clamped / 100);
    setScaleDraft(String(clamped));
  }, [scale, scaleDraft, setFitMode, setScale, setScaleDraft]);

  const onWheelZoom = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      event.stopPropagation();
      zoom(event.deltaY < 0 ? 0.1 : -0.1);
    },
    [zoom],
  );

  const rotate = useCallback(
    (delta: number) => setRotation((r) => (((r + delta) % 360) + 360) % 360),
    [setRotation],
  );

  useEffect(() => {
    if (!active) return;
    const el = scrollRef.current;
    const onKey = (event: KeyboardEvent) => {
      if (isPdfTypingTarget(event.target)) return;
      if (event.key === "Home" && el && document.activeElement === el) {
        goToPage(1);
        event.preventDefault();
      } else if (event.key === "End" && el && document.activeElement === el) {
        goToPage(numPages);
        event.preventDefault();
      } else if ((event.ctrlKey || event.metaKey) && (event.key === "=" || event.key === "+")) {
        setFitMode(null);
        setScale((s) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +(s + 0.15).toFixed(2))));
        event.preventDefault();
      } else if ((event.ctrlKey || event.metaKey) && event.key === "-") {
        setFitMode(null);
        setScale((s) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +(s - 0.15).toFixed(2))));
        event.preventDefault();
      } else if ((event.ctrlKey || event.metaKey) && event.key === "0") {
        setFitMode("width");
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, goToPage, numPages, scrollRef, setFitMode, setScale]);

  return { goToDest, commitPageDraft, zoom, commitScaleDraft, onWheelZoom, rotate };
}
