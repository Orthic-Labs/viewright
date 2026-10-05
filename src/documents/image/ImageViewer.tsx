import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { LoadedDocument } from "../types";
import type { ImageSaveFunction } from "./imageSave";
import { defaultCrop } from "./cropMath";
import { ImageViewerShell } from "./ImageViewerShell";
import type { ImageTool } from "./ImageViewerToolbar";
import {
  exportNativeImageEdit,
  hasNativeImageEdits,
  initialNativeImageEdit,
  sameNativeImageEdit,
  cropSourceSize,
  type ImageAdjustments,
  type CropRect,
  type NativeImageEdit,
  type TextLayer,
  type ExportResize,
} from "./nativeImageEdit";
import {
  actualSizeTransform,
  canPan,
  clampOffset,
  fitTransform,
  initialImageTransform,
  rotateTransform,
  zoomAtPoint,
  type ImageSize,
  type ImageTransform,
} from "./imageViewerState";
import { DEFAULT_IMAGE_FONT_ID } from "./imageFonts";
import { useDecodedImageSwap } from "./useDecodedImageSwap";
import { useImageSiblingPaging } from "./useImageSiblingPaging";
import { printImageDataUrl } from "../../app/documentPrinting";
import { logError } from "../../state/diagnostics";
import { toast } from "../../state/toastBus";
import { acquireResource, updateResource } from "../../app/resourceCensus";
import { getImageEditSnapshot, setImageEditSnapshot } from "./imageEditStore";

const CENTER_ZOOM_STEP = 1.2;

interface Props {
  doc: LoadedDocument;
  active?: boolean;
  onChange: () => void;
  registerSave: (fn: ImageSaveFunction | null) => void;
  /** Page to the previous/next image in the same folder, replacing this tab in place. */
  onOpenSibling?: (currentPath: string, targetPath: string) => void;
  /** Wave 2 Read mode: no edit tools — zoom/fit/paging stay, the stage is pure view. */
  readOnly?: boolean;
}

export function ImageViewer({
  doc,
  active = true,
  onChange,
  registerSave,
  onOpenSibling,
  readOnly = false,
}: Props) {
  const displaySrc = doc.assetUrl || doc.content;
  const exportSrc = doc.content || displaySrc;
  const [shownSrc, setShownSrc] = useState(displaySrc);
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const textSeqRef = useRef(0);
  const [viewport, setViewport] = useState<ImageSize>({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState<ImageSize | null>(null);
  const [view, setView] = useState<ImageTransform>(() => initialImageTransform());
  const initialSnapshot = getImageEditSnapshot(doc.path);
  const [edit, setEditState] = useState<NativeImageEdit>(
    () => initialSnapshot?.edit ?? initialNativeImageEdit(),
  );
  // Resolve edits during their event, so history & parent notifications never run in render.
  const editRef = useRef(edit);
  const setEdit = useCallback(
    (next: NativeImageEdit | ((current: NativeImageEdit) => NativeImageEdit)) => {
      const value = typeof next === "function" ? next(editRef.current) : next;
      editRef.current = value;
      setEditState(value);
    },
    [],
  );
  const [tool, setTool] = useState<ImageTool>("view");
  // Wave 2 Read mode forces the stage back to the plain view tool — crop drafts, text-layer
  // selection and tool panels all key off `activeTool`, so they can never engage in Read.
  const activeTool = readOnly ? "view" : tool;
  const [cropRatio, setCropRatio] = useState<number | null>(null);
  const [cropDraft, setCropDraft] = useState<CropRect | null>(null);
  const [selectedText, setSelectedText] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [canUndoEdit, setCanUndoEdit] = useState(() => (initialSnapshot?.undo.length ?? 0) > 0);
  const [canRedoEdit, setCanRedoEdit] = useState(() => (initialSnapshot?.redo.length ?? 0) > 0);
  const undoStackRef = useRef<NativeImageEdit[]>(
    initialSnapshot?.undo ? [...initialSnapshot.undo] : [],
  );
  const redoStackRef = useRef<NativeImageEdit[]>(
    initialSnapshot?.redo ? [...initialSnapshot.redo] : [],
  );
  const edited = hasNativeImageEdits(edit);

  // The decoded image's edit recipe and undo/redo stacks now live in the external
  // imageEditStore keyed by document path, so an edited image reports stateExternalized: true
  // and is evictable while dirty — the store restores the exact recipe and history on remount.
  const censusRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const release = acquireResource({
      kind: "image-viewer",
      documentPath: doc.path,
      format: "image",
    });
    censusRef.current = release;
    return () => {
      release();
      censusRef.current = null;
    };
  }, [doc.path]);
  useEffect(() => {
    if (censusRef.current)
      updateResource(censusRef.current, { dirty: edited, stateExternalized: true });
  }, [edited]);
  // When the document path changes (sibling paging replaces the tab in place), hydrate
  // from the external store so each image has isolated history.
  useEffect(() => {
    const snapshot = getImageEditSnapshot(doc.path);
    if (snapshot) {
      undoStackRef.current = [...snapshot.undo];
      redoStackRef.current = [...snapshot.redo];
      setCanUndoEdit(snapshot.undo.length > 0);
      setCanRedoEdit(snapshot.redo.length > 0);
      setEdit(snapshot.edit);
    } else {
      undoStackRef.current = [];
      redoStackRef.current = [];
      setCanUndoEdit(false);
      setCanRedoEdit(false);
      setEdit(initialNativeImageEdit());
    }
    // Reset transient UI tied to the previous image; the recipe itself comes from the store.
    setTool("view");
    setCropDraft(null);
    setSelectedText(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.path, setEdit]);
  const displaySize = useMemo(
    () => (imageSize ? cropSourceSize(imageSize, edit.crop) : null),
    [edit.crop, imageSize],
  );
  const stageSize = activeTool === "crop" && imageSize ? imageSize : displaySize;
  const selectedLayer = useMemo(
    () => edit.text.find((layer) => layer.id === selectedText) ?? null,
    [edit.text, selectedText],
  );
  const ready = stageSize !== null && viewport.width > 0 && viewport.height > 0;
  const panning =
    stageSize && ready && activeTool === "view" ? canPan(view, viewport, stageSize) : false;
  const { siblingIndex, siblingTotal, canPrev, canNext, goSibling, pageFromHorizontalWheel } =
    useImageSiblingPaging({
      active,
      currentPath: doc.path,
      tool: activeTool,
      panning: !!panning,
      onOpenSibling,
    });

  const resetForDecodedImage = useCallback(
    (nextSrc: string, nextSize: ImageSize) => {
      // Sibling paging keeps this viewer mounted while its path changes. The path effect above
      // hydrates a stored recipe, but the async decode callback runs afterward; never let that
      // callback replace an existing sibling recipe/history with a blank one.
      const snapshot = getImageEditSnapshot(doc.path);
      if (snapshot) {
        undoStackRef.current = [...snapshot.undo];
        redoStackRef.current = [...snapshot.redo];
        setCanUndoEdit(snapshot.undo.length > 0);
        setCanRedoEdit(snapshot.redo.length > 0);
        setEdit(snapshot.edit);
      } else {
        undoStackRef.current = [];
        redoStackRef.current = [];
        setCanUndoEdit(false);
        setCanRedoEdit(false);
        const nextEdit = initialNativeImageEdit();
        setEdit(nextEdit);
        setImageEditSnapshot(doc.path, { edit: nextEdit, undo: [], redo: [] });
      }
      setTool("view");
      setCropDraft(null);
      setSelectedText(null);
      setImageSize(nextSize);
      setView(initialImageTransform());
      setShownSrc(nextSrc);
    },
    [doc.path, setEdit],
  );
  useDecodedImageSwap({
    documentPath: doc.path,
    displaySrc,
    shownSrc,
    imageSize,
    onDecodedSwap: resetForDecodedImage,
  });

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const update = () => setViewport({ width: frame.clientWidth, height: frame.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!stageSize || !ready) return;
    setView((current) =>
      current.mode === "fit"
        ? fitTransform(current, viewport, stageSize)
        : clampOffset(current, viewport, stageSize),
    );
  }, [ready, stageSize, viewport]);

  useEffect(() => {
    if (!active) return;
    const onPrint = (event: Event) => {
      if (!exportSrc) return;
      event.preventDefault();
      // Bake crop/filters/text into a single canvas (the same export exportNativeImageEdit uses for
      // Save/Save As) rather than printing the on-screen stage or its asset:// image directly — see
      // documentPrinting.ts printImageDataUrl for why those came up blank.
      void exportNativeImageEdit(exportSrc, edit, "png")
        .then((payload) => {
          const blob = new Blob([payload.buffer], { type: payload.mime });
          return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
        })
        .then((dataUrl) => printImageDataUrl(dataUrl))
        .then((printed) => {
          if (printed) return;
          logError("print:failed");
          toast("Couldn't open print dialog", "error");
        })
        .catch(() => {
          logError("print:failed");
          toast("Couldn't open print dialog", "error");
        });
    };
    window.addEventListener("viewright:print", onPrint);
    return () => window.removeEventListener("viewright:print", onPrint);
  }, [active, exportSrc, edit]);

  useLayoutEffect(() => {
    if (!exportSrc) {
      registerSave(null);
      return;
    }
    registerSave((outputExt = "png") => exportNativeImageEdit(exportSrc, edit, outputExt));
    return () => registerSave(null);
  }, [edit, exportSrc, registerSave]);

  const mutateEdit = useCallback(
    (fn: (current: NativeImageEdit) => NativeImageEdit) => {
      setEdit((current) => {
        const next = fn(current);
        if (!sameNativeImageEdit(next, current)) {
          undoStackRef.current.push(current);
          redoStackRef.current = []; // a fresh edit forks history — drop the redo branch
          setCanRedoEdit(false);
          setCanUndoEdit(true);
          setImageEditSnapshot(doc.path, { edit: next, undo: [...undoStackRef.current], redo: [] });
          onChange();
        }
        return next;
      });
    },
    [doc.path, onChange, setEdit],
  );

  const withReadyState = useCallback(
    (fn: (current: ImageTransform, viewport: ImageSize, image: ImageSize) => ImageTransform) => {
      if (!stageSize || viewport.width <= 0 || viewport.height <= 0) return;
      setView((current) => fn(current, viewport, stageSize));
    },
    [stageSize, viewport],
  );

  const fit = useCallback(
    () => withReadyState((current, v, image) => fitTransform(current, v, image)),
    [withReadyState],
  );
  const actual = useCallback(
    () => withReadyState((current, v, image) => actualSizeTransform(current, v, image)),
    [withReadyState],
  );
  const zoomAtCenter = useCallback(
    (factor: number) =>
      withReadyState((current, v, image) =>
        zoomAtPoint(current, v, image, current.zoom * factor, { x: v.width / 2, y: v.height / 2 }),
      ),
    [withReadyState],
  );
  const zoomToPercent = useCallback(
    (percent: number) =>
      withReadyState((current, v, image) =>
        zoomAtPoint(current, v, image, percent / 100, { x: v.width / 2, y: v.height / 2 }),
      ),
    [withReadyState],
  );
  const reset = useCallback(() => {
    if (edited && !window.confirm("Reset all image edits?")) return;
    if (edited) {
      undoStackRef.current.push(edit);
      redoStackRef.current = [];
      setCanRedoEdit(false);
      setCanUndoEdit(true);
    }
    const next = initialNativeImageEdit();
    setEdit(next);
    setImageEditSnapshot(doc.path, { edit: next, undo: [...undoStackRef.current], redo: [] });
    setTool("view");
    setCropDraft(null);
    setSelectedText(null);
    withReadyState((_, v, image) => fitTransform(initialImageTransform(), v, image));
    onChange();
  }, [doc.path, edit, edited, onChange, withReadyState, setEdit]);

  const undoEdit = useCallback(() => {
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    setEdit((current) => {
      redoStackRef.current.push(current);
      setImageEditSnapshot(doc.path, {
        edit: previous,
        undo: [...undoStackRef.current],
        redo: [...redoStackRef.current],
      });
      return previous;
    });
    setCanRedoEdit(true);
    setCanUndoEdit(undoStackRef.current.length > 0);
    onChange();
  }, [doc.path, onChange, setEdit]);

  const redoEdit = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    setEdit((current) => {
      undoStackRef.current.push(current);
      setImageEditSnapshot(doc.path, {
        edit: next,
        undo: [...undoStackRef.current],
        redo: [...redoStackRef.current],
      });
      return next;
    });
    setCanUndoEdit(true);
    setCanRedoEdit(redoStackRef.current.length > 0);
    onChange();
  }, [doc.path, onChange, setEdit]);

  const rotate = (delta: number) => {
    mutateEdit((current) => ({ ...current, rotation: (current.rotation + delta + 360) % 360 }));
    withReadyState((current, v, image) => rotateTransform(current, delta, v, image));
  };

  const addText = () => {
    const id = `text-${Date.now().toString(36)}-${textSeqRef.current++}`;
    const visible = displaySize ?? imageSize;
    const width = visible ? Math.min(360, Math.max(160, Math.round(visible.width * 0.42))) : 240;
    const offset = Math.min(edit.text.length, 6) * 0.035;
    const centerX =
      imageSize && edit.crop ? (edit.crop.x + edit.crop.width / 2) / imageSize.width : 0.5;
    const centerY =
      imageSize && edit.crop ? (edit.crop.y + edit.crop.height / 2) / imageSize.height : 0.5;
    const x = Math.min(0.85, centerX + offset);
    const y = Math.min(0.85, centerY + offset);
    const layer: TextLayer = {
      id,
      text: "Text",
      fontFamily: DEFAULT_IMAGE_FONT_ID,
      x,
      y,
      width,
      size: 56,
      color: "#ffffff",
      bold: true,
      angle: 0,
    };
    mutateEdit((current) => ({ ...current, text: [...current.text, layer] }));
    setSelectedText(id);
  };

  const setActiveTool = (next: ImageTool) => {
    if (readOnly) return;
    if (next === "crop" && imageSize) {
      setCropDraft(edit.crop ?? defaultCrop(imageSize, cropRatio));
    } else {
      setCropDraft(null);
    }
    if (next === "text") {
      if (tool === "text" || edit.text.length === 0) addText();
    }
    setTool(next);
  };

  const setCropRatioAndDraft = (ratio: number | null) => {
    setCropRatio(ratio);
    if (imageSize) setCropDraft(defaultCrop(imageSize, ratio));
  };

  const applyCrop = () => {
    if (cropDraft) mutateEdit((current) => ({ ...current, crop: cropDraft }));
    setCropDraft(null);
    setTool("view");
  };

  const cancelCrop = () => {
    setCropDraft(null);
    setTool("view");
  };

  const clearCrop = () => {
    mutateEdit((current) => ({ ...current, crop: null }));
    setCropDraft(null);
    setTool("view");
  };

  const patchSelectedText = useCallback(
    (patch: Partial<TextLayer>) => {
      if (!selectedText) return;
      mutateEdit((current) => ({
        ...current,
        text: current.text.map((layer) =>
          layer.id === selectedText ? { ...layer, ...patch } : layer,
        ),
      }));
    },
    [mutateEdit, selectedText],
  );

  const deleteSelectedText = useCallback(() => {
    if (!selectedText) return;
    mutateEdit((current) => ({
      ...current,
      text: current.text.filter((layer) => layer.id !== selectedText),
    }));
    setSelectedText(null);
  }, [mutateEdit, selectedText]);

  // Entering Read mid-edit drops transient tool state — the recipe/undo stack is preserved, only
  // the in-flight interaction clears.
  useEffect(() => {
    if (!readOnly) return;
    setTool("view");
    setCropDraft(null);
    setSelectedText(null);
  }, [readOnly]);

  useEffect(() => {
    if (!active) return;
    if (activeTool !== "text" || !selectedText) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.key !== "Delete" && event.key !== "Backspace")) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      deleteSelectedText();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [active, activeTool, deleteSelectedText, selectedText]);

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (!stageSize || viewport.width <= 0 || viewport.height <= 0) return;
    // A horizontal gesture (trackpad swipe, or Shift+wheel) pages to a sibling image — but only when
    // the picture isn't zoomed past fit, where horizontal scroll should pan the image instead.
    const horizontalDelta =
      event.deltaX !== 0 && Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : event.shiftKey
          ? event.deltaY
          : 0;
    if (pageFromHorizontalWheel(horizontalDelta)) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    frameRef.current?.focus();
    const rect = event.currentTarget.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const factor = Math.exp(-event.deltaY * 0.0015);
    setView((current) => zoomAtPoint(current, viewport, stageSize, current.zoom * factor, point));
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    frameRef.current?.focus();
    if (!stageSize || !panning || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: view.offsetX,
      originY: view.offsetY,
    };
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !stageSize || viewport.width <= 0 || viewport.height <= 0) return;
    setView((current) =>
      clampOffset(
        {
          ...current,
          offsetX: drag.originX + event.clientX - drag.startX,
          offsetY: drag.originY + event.clientY - drag.startY,
          mode: "free",
        },
        viewport,
        stageSize,
      ),
    );
  };

  const stopDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const panBy = (dx: number, dy: number) =>
    withReadyState((current, v, image) =>
      clampOffset(
        { ...current, offsetX: current.offsetX + dx, offsetY: current.offsetY + dy, mode: "free" },
        v,
        image,
      ),
    );
  const patchTextLayer = (id: string, patch: Partial<TextLayer>) =>
    mutateEdit((current) => ({
      ...current,
      text: current.text.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)),
    }));
  const flipX = useCallback(
    () => mutateEdit((current) => ({ ...current, flipX: !current.flipX })),
    [mutateEdit],
  );
  const flipY = useCallback(
    () => mutateEdit((current) => ({ ...current, flipY: !current.flipY })),
    [mutateEdit],
  );
  const updateAdjustment = useCallback(
    (key: keyof ImageAdjustments, value: number) =>
      mutateEdit((current) => ({
        ...current,
        adjustments: { ...current.adjustments, [key]: value },
      })),
    [mutateEdit],
  );
  const updateResize = useCallback(
    (resize: ExportResize) => mutateEdit((current) => ({ ...current, resize })),
    [mutateEdit],
  );
  const imageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const next = {
      width: Math.max(1, img.naturalWidth || img.width || 1),
      height: Math.max(1, img.naturalHeight || img.height || 1),
    };
    setImageSize((current) => {
      if (current?.width === next.width && current.height === next.height) return current;
      setView(initialImageTransform());
      return next;
    });
  };

  if (!displaySrc)
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-2">
        No image data.
      </div>
    );

  return (
    <ImageViewerShell
      displayName={doc.displayName}
      displaySrc={shownSrc || displaySrc}
      frameRef={frameRef}
      siblingIndex={siblingIndex}
      siblingTotal={siblingTotal}
      canPrev={canPrev}
      canNext={canNext}
      dragging={dragging}
      panning={!!panning}
      ready={ready}
      edited={edited}
      canUndoEdit={canUndoEdit}
      canRedoEdit={canRedoEdit}
      view={view}
      stageSize={stageSize}
      imageSize={imageSize}
      tool={activeTool}
      readOnly={readOnly}
      edit={edit}
      cropDraft={cropDraft}
      cropRatio={cropRatio}
      selectedText={selectedText}
      selectedLayer={selectedLayer}
      onTool={setActiveTool}
      onFit={fit}
      onActual={actual}
      onZoomIn={() => zoomAtCenter(CENTER_ZOOM_STEP)}
      onZoomOut={() => zoomAtCenter(1 / CENTER_ZOOM_STEP)}
      onZoomPreset={zoomToPercent}
      onRotateLeft={() => rotate(-90)}
      onRotateRight={() => rotate(90)}
      onFlipX={flipX}
      onFlipY={flipY}
      onReset={reset}
      onUndo={undoEdit}
      onRedo={redoEdit}
      onCropRatio={setCropRatioAndDraft}
      onCropApply={applyCrop}
      onCropCancel={cancelCrop}
      onCropClear={clearCrop}
      onAddText={addText}
      onTextPatch={patchSelectedText}
      onTextDelete={deleteSelectedText}
      onAdjustment={updateAdjustment}
      onResize={updateResize}
      onPageSibling={goSibling}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerStop={stopDrag}
      onKeyPan={panBy}
      onImageLoad={imageLoad}
      onCropChange={setCropDraft}
      onTextSelect={setSelectedText}
      onTextChange={patchTextLayer}
    />
  );
}
