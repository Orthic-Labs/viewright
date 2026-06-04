import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type SyntheticEvent, type WheelEvent as ReactWheelEvent } from "react";
import type { LoadedDocument } from "../types";
import type { ImageSaveFunction } from "./imageSave";
import { defaultCrop } from "./ImageCropTool";
import { ImageViewerStage } from "./ImageViewerStage";
import { ImageViewerToolbar, type ImageTool } from "./ImageViewerToolbar";
import {
  exportNativeImageEdit,
  hasNativeImageEdits,
  initialNativeImageEdit,
  cssFilterForAdjustments,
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

const CENTER_ZOOM_STEP = 1.2;

interface Props {
  doc: LoadedDocument;
  onChange: () => void;
  registerSave: (fn: ImageSaveFunction | null) => void;
}

export function ImageViewer({ doc, onChange, registerSave }: Props) {
  const displaySrc = doc.assetUrl || doc.content;
  const exportSrc = doc.content || displaySrc;
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const [viewport, setViewport] = useState<ImageSize>({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState<ImageSize | null>(null);
  const [view, setView] = useState<ImageTransform>(() => initialImageTransform());
  const [edit, setEdit] = useState<NativeImageEdit>(() => initialNativeImageEdit());
  const [tool, setTool] = useState<ImageTool>("view");
  const [cropRatio, setCropRatio] = useState<number | null>(null);
  const [cropDraft, setCropDraft] = useState<CropRect | null>(null);
  const [selectedText, setSelectedText] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [canUndoEdit, setCanUndoEdit] = useState(false);
  const [canRedoEdit, setCanRedoEdit] = useState(false);
  const undoStackRef = useRef<NativeImageEdit[]>([]);
  const redoStackRef = useRef<NativeImageEdit[]>([]);
  const edited = hasNativeImageEdits(edit);
  const displaySize = useMemo(() => (imageSize ? cropSourceSize(imageSize, edit.crop) : null), [edit.crop, imageSize]);
  const stageSize = tool === "crop" && imageSize ? imageSize : displaySize;
  const selectedLayer = useMemo(() => edit.text.find((layer) => layer.id === selectedText) ?? null, [edit.text, selectedText]);
  const ready = stageSize !== null && viewport.width > 0 && viewport.height > 0;
  const panning = stageSize && ready && tool === "view" ? canPan(view, viewport, stageSize) : false;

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
    setView((current) => (current.mode === "fit" ? fitTransform(current, viewport, stageSize) : clampOffset(current, viewport, stageSize)));
  }, [ready, stageSize, viewport]);

  useEffect(() => {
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
        if (JSON.stringify(next) !== JSON.stringify(current)) {
          undoStackRef.current.push(current);
          redoStackRef.current = []; // a fresh edit forks history — drop the redo branch
          setCanRedoEdit(false);
          setCanUndoEdit(true);
          onChange();
        }
        return next;
      });
    },
    [onChange],
  );

  const withReadyState = useCallback(
    (fn: (current: ImageTransform, viewport: ImageSize, image: ImageSize) => ImageTransform) => {
      if (!stageSize || viewport.width <= 0 || viewport.height <= 0) return;
      setView((current) => fn(current, viewport, stageSize));
    },
    [stageSize, viewport],
  );

  const fit = useCallback(() => withReadyState((current, v, image) => fitTransform(current, v, image)), [withReadyState]);
  const actual = useCallback(() => withReadyState((current, v, image) => actualSizeTransform(current, v, image)), [withReadyState]);
  const zoomAtCenter = useCallback(
    (factor: number) => withReadyState((current, v, image) => zoomAtPoint(current, v, image, current.zoom * factor, { x: v.width / 2, y: v.height / 2 })),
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
    setEdit(initialNativeImageEdit());
    setTool("view");
    setCropDraft(null);
    setSelectedText(null);
    withReadyState((_, v, image) => fitTransform(initialImageTransform(), v, image));
    onChange();
  }, [edit, edited, onChange, withReadyState]);

  const undoEdit = useCallback(() => {
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    setEdit((current) => {
      redoStackRef.current.push(current);
      return previous;
    });
    setCanRedoEdit(true);
    setCanUndoEdit(undoStackRef.current.length > 0);
    onChange();
  }, [onChange]);

  const redoEdit = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    setEdit((current) => {
      undoStackRef.current.push(current);
      return next;
    });
    setCanUndoEdit(true);
    setCanRedoEdit(redoStackRef.current.length > 0);
    onChange();
  }, [onChange]);

  const rotate = (delta: number) => {
    mutateEdit((current) => ({ ...current, rotation: (current.rotation + delta + 360) % 360 }));
    withReadyState((current, v, image) => rotateTransform(current, delta, v, image));
  };

  const addText = () => {
    const id = `text-${Date.now().toString(36)}`;
    const visible = displaySize ?? imageSize;
    const width = visible ? Math.min(360, Math.max(160, Math.round(visible.width * 0.42))) : 240;
    const x = imageSize && edit.crop ? (edit.crop.x + edit.crop.width / 2) / imageSize.width : 0.5;
    const y = imageSize && edit.crop ? (edit.crop.y + edit.crop.height / 2) / imageSize.height : 0.5;
    const layer: TextLayer = { id, text: "Text", fontFamily: DEFAULT_IMAGE_FONT_ID, x, y, width, size: 56, color: "#ffffff", bold: true, angle: 0 };
    mutateEdit((current) => ({ ...current, text: [...current.text, layer] }));
    setSelectedText(id);
  };

  const setActiveTool = (next: ImageTool) => {
    if (next === "crop" && imageSize) {
      setCropDraft(edit.crop ?? defaultCrop(imageSize, cropRatio));
    } else {
      setCropDraft(null);
    }
    if (next === "text") {
      if (edit.text.length === 0) addText();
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

  const patchSelectedText = useCallback((patch: Partial<TextLayer>) => {
    if (!selectedText) return;
    mutateEdit((current) => ({ ...current, text: current.text.map((layer) => (layer.id === selectedText ? { ...layer, ...patch } : layer)) }));
  }, [mutateEdit, selectedText]);

  const deleteSelectedText = useCallback(() => {
    if (!selectedText) return;
    mutateEdit((current) => ({ ...current, text: current.text.filter((layer) => layer.id !== selectedText) }));
    setSelectedText(null);
  }, [mutateEdit, selectedText]);

  useEffect(() => {
    if (tool !== "text" || !selectedText) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.key !== "Delete" && event.key !== "Backspace")) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      deleteSelectedText();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [deleteSelectedText, selectedText, tool]);

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (!stageSize || viewport.width <= 0 || viewport.height <= 0) return;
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
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: view.offsetX, originY: view.offsetY };
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !stageSize || viewport.width <= 0 || viewport.height <= 0) return;
    setView((current) =>
      clampOffset({ ...current, offsetX: drag.originX + event.clientX - drag.startX, offsetY: drag.originY + event.clientY - drag.startY, mode: "free" }, viewport, stageSize),
    );
  };

  const stopDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const panBy = (dx: number, dy: number) => withReadyState((current, v, image) => clampOffset({ ...current, offsetX: current.offsetX + dx, offsetY: current.offsetY + dy, mode: "free" }, v, image));
  const patchTextLayer = (id: string, patch: Partial<TextLayer>) => mutateEdit((current) => ({ ...current, text: current.text.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)) }));
  const filter = cssFilterForAdjustments(edit.adjustments);
  const stageTransform = useMemo(
    () => `rotate(${edit.rotation}deg) scale(${view.zoom}) scaleX(${edit.flipX ? -1 : 1}) scaleY(${edit.flipY ? -1 : 1})`,
    [edit.flipX, edit.flipY, edit.rotation, view.zoom],
  );
  const imageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const next = { width: Math.max(1, img.naturalWidth || img.width || 1), height: Math.max(1, img.naturalHeight || img.height || 1) };
    setImageSize((current) => {
      if (current?.width === next.width && current.height === next.height) return current;
      setView(initialImageTransform());
      return next;
    });
  };

  if (!displaySrc) return <div className="flex h-full items-center justify-center font-mono text-sm text-muted-2">No image data.</div>;

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink">
      <ImageViewerToolbar
        tool={tool}
        zoomLabel={`${Math.round(view.zoom * 100)}%`}
        fitActive={view.mode === "fit"}
        actualActive={view.mode === "actual" && view.zoom === 1}
        disabled={!ready}
        edited={edited}
        canUndo={canUndoEdit}
        canRedo={canRedoEdit}
        flippedX={edit.flipX}
        flippedY={edit.flipY}
        adjustments={edit.adjustments}
        resize={edit.resize}
        cropRatio={cropRatio}
        selectedText={selectedLayer}
        onTool={setActiveTool}
        onFit={fit}
        onActual={actual}
        onZoomIn={() => zoomAtCenter(CENTER_ZOOM_STEP)}
        onZoomOut={() => zoomAtCenter(1 / CENTER_ZOOM_STEP)}
        onRotateLeft={() => rotate(-90)}
        onRotateRight={() => rotate(90)}
        onFlipX={() => mutateEdit((current) => ({ ...current, flipX: !current.flipX }))}
        onFlipY={() => mutateEdit((current) => ({ ...current, flipY: !current.flipY }))}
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
        onAdjustment={(key: keyof ImageAdjustments, value: number) => mutateEdit((current) => ({ ...current, adjustments: { ...current.adjustments, [key]: value } }))}
        onResize={(resize: ExportResize) => mutateEdit((current) => ({ ...current, resize }))}
      />
      <ImageViewerStage
        displayName={doc.displayName}
        displaySrc={displaySrc}
        frameRef={frameRef}
        dragging={dragging}
        panning={!!panning}
        view={view}
        stageSize={stageSize}
        stageTransform={stageTransform}
        imageSize={imageSize}
        tool={tool}
        edit={edit}
        cropDraft={cropDraft}
        cropRatio={cropRatio}
        filter={filter}
        selectedText={selectedText}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerStop={stopDrag}
        onDoubleClick={() => {
          if (tool !== "view") return;
          view.mode === "fit" ? actual() : fit();
        }}
        onKeyPan={panBy}
        onZoomIn={() => zoomAtCenter(CENTER_ZOOM_STEP)}
        onZoomOut={() => zoomAtCenter(1 / CENTER_ZOOM_STEP)}
        onActual={actual}
        onFit={fit}
        onImageLoad={imageLoad}
        onCropChange={setCropDraft}
        onTextSelect={setSelectedText}
        onTextChange={patchTextLayer}
      />
    </div>
  );
}
