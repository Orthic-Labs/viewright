import { useCallback, useEffect, useRef, useState } from "react";
import { saveViewState } from "../state/library";
import { isUntitled, type LoadedDocument, type ViewMeta, type ViewMode } from "../documents/types";

/**
 * Per-format view state: preview/source mode per doc, plus the persisted visible location
 * (text/markdown/html scroll via the outer scroll container; PDF page/zoom/fit reported by the
 * viewer). Persisted per file (debounced) so reopening restores where you were. Returns the state
 * setter + refs so the document-IO flows can seed view state when a file opens/saves.
 */
export function useViewState(activePath: string | null, openDocs: LoadedDocument[]) {
  const [views, setViews] = useState<Record<string, ViewMode>>({});
  // contentScrollRef is the outer scroll container for the non-PDF viewers (PDF scrolls internally
  // and reports page/zoom/fit through onPdfViewState).
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const viewMetaRef = useRef<Record<string, ViewMeta>>({});
  const viewsRef = useRef<Record<string, ViewMode>>({});
  const viewSaveTimer = useRef<number | null>(null);

  const persistViewMeta = useCallback((path: string) => {
    if (isUntitled(path)) return;
    if (viewSaveTimer.current) window.clearTimeout(viewSaveTimer.current);
    viewSaveTimer.current = window.setTimeout(() => {
      void saveViewState(path, viewsRef.current[path] ?? "preview", viewMetaRef.current[path]);
    }, 400);
  }, []);

  // Restore the saved scroll position for the active non-PDF doc once its content is in the DOM.
  // Best-effort for tall async-rendered content (e.g. Markdown); PDF restores page/zoom internally.
  useEffect(() => {
    const el = contentScrollRef.current;
    if (!el || !activePath) return;
    const doc = openDocs.find((d) => d.path === activePath);
    if (!doc || doc.format === "pdf" || doc.format === "web") return;
    const target = viewMetaRef.current[activePath]?.scroll ?? 0;
    const raf = requestAnimationFrame(() => {
      el.scrollTop = target;
    });
    return () => cancelAnimationFrame(raf);
  }, [activePath, openDocs]);

  const onChangeView = useCallback(
    async (next: ViewMode) => {
      if (!activePath) return;
      setViews((v) => ({ ...v, [activePath]: next }));
      viewsRef.current[activePath] = next;
      if (!isUntitled(activePath)) await saveViewState(activePath, next, viewMetaRef.current[activePath]);
    },
    [activePath],
  );

  // Capture the non-PDF scroll position for the active doc (PDF reports its own page/zoom/fit).
  const onContentScroll = useCallback(() => {
    const el = contentScrollRef.current;
    if (!el || !activePath || isUntitled(activePath)) return;
    const doc = openDocs.find((d) => d.path === activePath);
    if (!doc || doc.format === "pdf" || doc.format === "web") return;
    viewMetaRef.current[activePath] = { ...(viewMetaRef.current[activePath] ?? {}), scroll: el.scrollTop };
    persistViewMeta(activePath);
  }, [activePath, openDocs, persistViewMeta]);

  // Merge PDF view state (page/zoom/fit) reported by the viewer, and persist it.
  const onPdfViewState = useCallback(
    (m: ViewMeta) => {
      if (!activePath) return;
      viewMetaRef.current[activePath] = { ...(viewMetaRef.current[activePath] ?? {}), ...m };
      persistViewMeta(activePath);
    },
    [activePath, persistViewMeta],
  );

  return { views, setViews, viewsRef, viewMetaRef, persistViewMeta, contentScrollRef, onChangeView, onContentScroll, onPdfViewState };
}
