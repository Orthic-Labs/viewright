import { useCallback, useRef, type Dispatch, type SetStateAction } from "react";
import { writeDocumentBytes } from "../state/tauriBridge";
import { errorMessage } from "../state/errors";
import type { ImageSaveFunction, ImageSavePayload } from "../documents/image/imageSave";
import type { PdfSaveFunction } from "../documents/pdf/pdfEditor";
import type { PdfSavePlan } from "../documents/pdf/pdfEditModel";

interface FormatDirtyStateDeps {
  setError: Dispatch<SetStateAction<string | null>>;
  setDocxDirty: Dispatch<SetStateAction<Set<string>>>;
  setPdfDirty: Dispatch<SetStateAction<Set<string>>>;
  setImageDirty: Dispatch<SetStateAction<Set<string>>>;
  markSelfSaved: (path: string) => void;
  refreshFingerprint: (path: string) => void;
  onDirty?: (path: string) => void;
}

export function useFormatDirtyState({
  setError,
  setDocxDirty,
  setPdfDirty,
  setImageDirty,
  markSelfSaved,
  refreshFingerprint,
  onDirty,
}: FormatDirtyStateDeps) {
  const docxSaver = useRef<(() => Promise<ArrayBuffer | null>) | null>(null);
  const pdfSaversRef = useRef<Map<string, PdfSaveFunction>>(new Map());
  const pdfSavePlansRef = useRef<Map<string, () => Promise<PdfSavePlan>>>(new Map());
  const imageSaver = useRef<ImageSaveFunction | null>(null);
  const docxSaversRef = useRef<Map<string, () => Promise<ArrayBuffer | null>>>(new Map());
  const imageSaversRef = useRef<Map<string, ImageSaveFunction>>(new Map());
  const writeImageDirty = setImageDirty;

  const onDocxSave = useCallback(
    async (path: string, buffer: ArrayBuffer) => {
      try {
        await writeDocumentBytes(path, buffer);
        markSelfSaved(path);
        refreshFingerprint(path);
        setDocxDirty((s) => {
          if (!s.has(path)) return s;
          const n = new Set(s);
          n.delete(path);
          return n;
        });
      } catch (e) {
        setError(errorMessage(e));
      }
    },
    [markSelfSaved, refreshFingerprint, setDocxDirty, setError],
  );

  const onDocxChange = useCallback(
    (path: string) => {
      setDocxDirty((s) => (s.has(path) ? s : new Set(s).add(path)));
      onDirty?.(path);
    },
    [onDirty, setDocxDirty],
  );

  const onPdfDirtyChange = useCallback(
    (path: string, dirty: boolean) => {
      setPdfDirty((paths) => {
        if (dirty === paths.has(path)) return paths;
        const next = new Set(paths);
        if (dirty) next.add(path);
        else next.delete(path);
        return next;
      });
      if (dirty) onDirty?.(path);
    },
    [onDirty, setPdfDirty],
  );

  const onImageChange = useCallback(
    (path: string) => {
      writeImageDirty((s) => (s.has(path) ? s : new Set(s).add(path)));
      onDirty?.(path);
    },
    [onDirty, writeImageDirty],
  );

  const clearImageDirty = useCallback(
    (path: string) => {
      writeImageDirty((s) => {
        if (!s.has(path)) return s;
        const n = new Set(s);
        n.delete(path);
        return n;
      });
    },
    [writeImageDirty],
  );

  const restoreImageDirty = useCallback(
    (path: string) => {
      writeImageDirty((s) => (s.has(path) ? s : new Set(s).add(path)));
    },
    [writeImageDirty],
  );

  const writeImagePayload = useCallback(
    async (path: string, payload: ImageSavePayload) => {
      await writeDocumentBytes(path, payload.buffer);
      markSelfSaved(path);
      refreshFingerprint(path);
      clearImageDirty(path);
    },
    [clearImageDirty, markSelfSaved, refreshFingerprint],
  );

  return {
    docxSaver,
    imageSaver,
    docxSaversRef,
    pdfSaversRef,
    pdfSavePlansRef,
    imageSaversRef,
    onDocxSave,
    onDocxChange,
    onPdfDirtyChange,
    onImageChange,
    clearImageDirty,
    restoreImageDirty,
    writeImagePayload,
  };
}
