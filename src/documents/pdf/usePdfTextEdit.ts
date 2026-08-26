import { useCallback, useState } from "react";
import { editPdfText } from "../../state/tauriBridge";
import {
  formatNotFoundReason,
  formatSkipReason,
  type PdfTextEditSelection,
} from "./pdfTextEdit";

export interface PdfTextEditState {
  /** "Edit text" mode toggle — view-first invariant: defaults to false (off) on every document, an
   *  explicit opt-in from the toolbar, matching the annotation-editor tools' "none" default. */
  active: boolean;
  setActive: (active: boolean) => void;
  /** The text-layer span currently selected for inline editing, or null when nothing is selected. */
  selection: PdfTextEditSelection | null;
  selectSpan: (selection: PdfTextEditSelection) => void;
  clearSelection: () => void;
  /** True while an edit is in flight (disables the inline input to prevent a double-submit). */
  submitting: boolean;
  /** Result of the most recent apply attempt: null (nothing tried yet), or a user-facing message —
   *  success, glyph-coverage skip, or not-found — set honestly from the backend's response, never
   *  optimistically. */
  status: { kind: "applied" | "skipped" | "not-found" | "error"; message: string } | null;
  clearStatus: () => void;
  /** Send the selected span's original text + new replacement to the backend, reload is left to
   *  the app's existing external-file-change watch (edit_pdf_text writes through the same atomic
   *  path as other saves, so the already-watched document path picks up the change on its own). */
  applyEdit: (replacement: string) => Promise<void>;
}

export function usePdfTextEdit({ documentPath }: { documentPath: string }): PdfTextEditState {
  const [active, setActiveState] = useState(false);
  const [selection, setSelection] = useState<PdfTextEditSelection | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<PdfTextEditState["status"]>(null);

  const setActive = useCallback((next: boolean) => {
    setActiveState(next);
    setSelection(null);
    setStatus(null);
  }, []);

  const selectSpan = useCallback((next: PdfTextEditSelection) => {
    setSelection(next);
    setStatus(null);
  }, []);

  const clearSelection = useCallback(() => {
    setSelection(null);
  }, []);

  const clearStatus = useCallback(() => setStatus(null), []);

  const applyEdit = useCallback(
    async (replacement: string) => {
      const target = selection?.original;
      if (!target || replacement === target) {
        setSelection(null);
        return;
      }
      setSubmitting(true);
      try {
        const location =
          selection && selection.occurrenceIndex !== undefined
            ? { page: selection.page, occurrenceIndex: selection.occurrenceIndex }
            : undefined;
        const result = await editPdfText(documentPath, [{ target, replacement, location }]);
        if (result.editsApplied > 0) {
          setStatus({ kind: "applied", message: "Text updated." });
        } else if (result.editsSkipped.length > 0) {
          setStatus({ kind: "skipped", message: formatSkipReason(result.editsSkipped[0]) });
        } else {
          setStatus({
            kind: "not-found",
            message: formatNotFoundReason(result.editsNotFound[0] ?? target),
          });
        }
      } catch (e) {
        setStatus({
          kind: "error",
          message: `Couldn't apply this edit: ${String((e as { message?: unknown })?.message ?? e)}`,
        });
      } finally {
        setSubmitting(false);
        setSelection(null);
      }
    },
    [documentPath, selection],
  );

  return {
    active,
    setActive,
    selection,
    selectSpan,
    clearSelection,
    submitting,
    status,
    clearStatus,
    applyEdit,
  };
}
