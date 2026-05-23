import { useCallback, useRef, useState } from "react";
import type { LoadedDocument } from "../documents/types";

/**
 * The shared open-document state: tabs (openDocs + activePath), per-path unsaved TXT buffers
 * (edits, with a synchronous editsRef mirror so a save/close in the same tick as a keystroke reads
 * the latest text), and the DOCX dirty set. Owned separately so useViewState/useLibrary can take
 * activePath/openDocs while useDocuments takes the setters (breaks the otherwise-circular wiring).
 */
export function useDocumentTabs() {
  const [openDocs, setOpenDocs] = useState<LoadedDocument[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({}); // unsaved txt content per path
  const editsRef = useRef<Record<string, string>>({});
  const writeEdits = useCallback((updater: (prev: Record<string, string>) => Record<string, string>) => {
    editsRef.current = updater(editsRef.current);
    setEdits(editsRef.current);
  }, []);
  const [docxDirty, setDocxDirty] = useState<Set<string>>(new Set());

  return { openDocs, setOpenDocs, activePath, setActivePath, edits, editsRef, writeEdits, docxDirty, setDocxDirty };
}

export type DocumentTabs = ReturnType<typeof useDocumentTabs>;
