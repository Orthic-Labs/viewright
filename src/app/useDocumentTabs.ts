import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import type { FileFingerprint, LoadedDocument } from "../documents/types";

/** One editable source buffer for a single local HTML page within a site session. The ENTRY page is
 *  not stored here — it keeps using the shared `edits` buffer (and its save/encoding/conflict path).
 *  These are the NAVIGATED sub-pages, which the entry tab roams to in Interactive/Safe mode. */
export interface HtmlPageBuffer {
  /** Last on-disk content (what a clean buffer equals; updated on save/discard). */
  original: string;
  /** Live, editable content. Dirty when `edited !== original`. */
  edited: string;
  /** Encoding the page was read as — preserved on save (mirrors the entry doc's encoding handling). */
  encoding: string;
  /** On-disk identity captured at read/save time, for the sub-page conflict + watcher flow. */
  fingerprint?: FileFingerprint;
}

/** entryPath → (pagePath → buffer). Keyed under the owning entry tab so closing the tab drops the
 *  whole session in one step and Save All scopes to exactly that session. */
export type HtmlSessionPages = Record<string, Record<string, HtmlPageBuffer>>;

/**
 * The shared open-document state: tabs (openDocs + activePath), per-path unsaved TXT buffers
 * (edits, with a synchronous editsRef mirror so a save/close in the same tick as a keystroke reads
 * the latest text), the DOCX dirty set, and the per-HTML-session sub-page buffers. Owned separately
 * so useViewState/useLibrary can take activePath/openDocs while useDocuments takes the setters
 * (breaks the otherwise-circular wiring).
 */
export function useDocumentTabs() {
  const [openDocs, setOpenDocs] = useState<LoadedDocument[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({}); // unsaved txt content per path
  const editsRef = useRef<Record<string, string>>({});
  const editsFlushRef = useRef<number | null>(null);
  const writeEdits = useCallback((updater: (prev: Record<string, string>) => Record<string, string>) => {
    editsRef.current = updater(editsRef.current);
    if (editsFlushRef.current != null) window.clearTimeout(editsFlushRef.current);
    editsFlushRef.current = window.setTimeout(() => {
      editsFlushRef.current = null;
      setEdits(editsRef.current);
    }, 150);
  }, []);
  useEffect(
    () => () => {
      if (editsFlushRef.current != null) window.clearTimeout(editsFlushRef.current);
    },
    [],
  );
  const [docxDirty, setDocxDirtyState] = useState<Set<string>>(new Set());
  const docxDirtyRef = useRef<Set<string>>(new Set());
  const setDocxDirty = useCallback((next: SetStateAction<Set<string>>) => {
    const value = typeof next === "function" ? (next as (prev: Set<string>) => Set<string>)(docxDirtyRef.current) : next;
    docxDirtyRef.current = value;
    setDocxDirtyState(value);
  }, []);

  // HTML site sessions. Sub-page buffers live here (App level), not inside HtmlDocument, because only
  // the active document is mounted — component state would be lost on a tab switch and invisible to
  // the window-quit guard. The synchronous htmlPagesRef mirror lets a save/close read the latest
  // edits in the same tick as a keystroke (same pattern as editsRef).
  const [htmlPages, setHtmlPages] = useState<HtmlSessionPages>({});
  const htmlPagesRef = useRef<HtmlSessionPages>({});
  const writeHtmlPages = useCallback((updater: (prev: HtmlSessionPages) => HtmlSessionPages) => {
    htmlPagesRef.current = updater(htmlPagesRef.current);
    setHtmlPages(htmlPagesRef.current);
  }, []);
  // entryPath → the in-site page currently shown in that HTML tab (roams as the user navigates).
  // App needs it for Ctrl+S / Save targeting and the per-page dirty indicator.
  const [htmlActivePage, setHtmlActivePage] = useState<Record<string, string>>({});
  // entryPath → counter bumped on save/apply/navigation to force HtmlDocument to rebuild its preview
  // from the current buffer. While the source drawer is open, live edits ALSO rebuild after a ~250ms
  // debounce without a bump (and CSS hot-applies with no reload) — see HtmlDocument's live-preview effect.
  const [htmlApplyNonce, setHtmlApplyNonce] = useState<Record<string, number>>({});

  return {
    openDocs,
    setOpenDocs,
    activePath,
    setActivePath,
    edits,
    editsRef,
    writeEdits,
    docxDirty,
    docxDirtyRef,
    setDocxDirty,
    htmlPages,
    htmlPagesRef,
    writeHtmlPages,
    htmlActivePage,
    setHtmlActivePage,
    htmlApplyNonce,
    setHtmlApplyNonce,
  };
}

export type DocumentTabs = ReturnType<typeof useDocumentTabs>;
