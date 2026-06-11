import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { writeDocumentBytes } from "../state/bridge";
import { errorMessage } from "../state/errors";
import type { ImageSaveFunction, ImageSavePayload } from "../documents/image/imageSave";

interface FormatDirtyStateDeps {
  setError: Dispatch<SetStateAction<string | null>>;
  setDocxDirty: Dispatch<SetStateAction<Set<string>>>;
  markSelfSaved: (path: string) => void;
  refreshFingerprint: (path: string) => void;
}

export function useFormatDirtyState({
  setError,
  setDocxDirty,
  markSelfSaved,
  refreshFingerprint,
}: FormatDirtyStateDeps) {
  const docxSaver = useRef<(() => Promise<ArrayBuffer | null>) | null>(null);
  const imageSaver = useRef<ImageSaveFunction | null>(null);
  const [imageDirty, setImageDirty] = useState<Set<string>>(new Set());
  const imageDirtyRef = useRef<Set<string>>(new Set());
  const writeImageDirty = useCallback((next: SetStateAction<Set<string>>) => {
    const value = typeof next === "function" ? (next as (prev: Set<string>) => Set<string>)(imageDirtyRef.current) : next;
    imageDirtyRef.current = value;
    setImageDirty(value);
  }, []);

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
    },
    [setDocxDirty],
  );

  const onImageChange = useCallback((path: string) => {
    writeImageDirty((s) => (s.has(path) ? s : new Set(s).add(path)));
  }, [writeImageDirty]);

  const clearImageDirty = useCallback((path: string) => {
    writeImageDirty((s) => {
      if (!s.has(path)) return s;
      const n = new Set(s);
      n.delete(path);
      return n;
    });
  }, [writeImageDirty]);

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
    imageDirty,
    imageDirtyRef,
    onDocxSave,
    onDocxChange,
    onImageChange,
    clearImageDirty,
    writeImagePayload,
  };
}
