import {
  useMemo,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SyntheticEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { ImageSize, ImageTransform } from "./imageViewerState";
import { ImageViewerStage } from "./ImageViewerStage";
import {
  ImageViewerToolbar,
  type ImageTool,
  type ImageViewerToolbarProps,
} from "./ImageViewerToolbar";
import {
  cssFilterForAdjustments,
  type CropRect,
  type NativeImageEdit,
  type TextLayer,
} from "./nativeImageEdit";

type ToolbarHandlers = Pick<
  ImageViewerToolbarProps,
  | "onTool"
  | "onFit"
  | "onActual"
  | "onZoomIn"
  | "onZoomOut"
  | "onZoomPreset"
  | "onRotateLeft"
  | "onRotateRight"
  | "onFlipX"
  | "onFlipY"
  | "onReset"
  | "onUndo"
  | "onRedo"
  | "onCropRatio"
  | "onCropApply"
  | "onCropCancel"
  | "onCropClear"
  | "onAddText"
  | "onTextPatch"
  | "onTextDelete"
  | "onAdjustment"
  | "onResize"
>;

interface ImageViewerShellProps extends ToolbarHandlers {
  displayName: string;
  displaySrc: string;
  frameRef: RefObject<HTMLDivElement | null>;
  siblingIndex: number;
  siblingTotal: number;
  canPrev: boolean;
  canNext: boolean;
  dragging: boolean;
  panning: boolean;
  ready: boolean;
  edited: boolean;
  canUndoEdit: boolean;
  canRedoEdit: boolean;
  view: ImageTransform;
  stageSize: ImageSize | null;
  imageSize: ImageSize | null;
  tool: ImageTool;
  /** Wave 2 Read mode — the toolbar hides every edit affordance; viewing controls stay. */
  readOnly?: boolean;
  edit: NativeImageEdit;
  cropDraft: CropRect | null;
  cropRatio: number | null;
  selectedText: string | null;
  selectedLayer: TextLayer | null;
  onPageSibling: (delta: number) => void;
  onWheel: (event: ReactWheelEvent<HTMLDivElement>) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerStop: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onKeyPan: (dx: number, dy: number) => void;
  onImageLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
  onCropChange: (crop: CropRect) => void;
  onTextSelect: (id: string | null) => void;
  onTextChange: (id: string, patch: Partial<TextLayer>) => void;
}

export function ImageViewerShell({
  displayName,
  displaySrc,
  frameRef,
  siblingIndex,
  siblingTotal,
  canPrev,
  canNext,
  dragging,
  panning,
  ready,
  edited,
  canUndoEdit,
  canRedoEdit,
  view,
  stageSize,
  imageSize,
  tool,
  readOnly = false,
  edit,
  cropDraft,
  cropRatio,
  selectedText,
  selectedLayer,
  onTool,
  onFit,
  onActual,
  onZoomIn,
  onZoomOut,
  onZoomPreset,
  onRotateLeft,
  onRotateRight,
  onFlipX,
  onFlipY,
  onReset,
  onUndo,
  onRedo,
  onCropRatio,
  onCropApply,
  onCropCancel,
  onCropClear,
  onAddText,
  onTextPatch,
  onTextDelete,
  onAdjustment,
  onResize,
  onPageSibling,
  onWheel,
  onPointerDown,
  onPointerMove,
  onPointerStop,
  onKeyPan,
  onImageLoad,
  onCropChange,
  onTextSelect,
  onTextChange,
}: ImageViewerShellProps) {
  const filter = cssFilterForAdjustments(edit.adjustments);
  const stageTransform = useMemo(
    () =>
      `rotate(${edit.rotation}deg) scale(${view.zoom}) scaleX(${edit.flipX ? -1 : 1}) scaleY(${edit.flipY ? -1 : 1})`,
    [edit.flipX, edit.flipY, edit.rotation, view.zoom],
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink">
      <ImageViewerToolbar
        tool={tool}
        readOnly={readOnly}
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
        onTool={onTool}
        onFit={onFit}
        onActual={onActual}
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onZoomPreset={onZoomPreset}
        onRotateLeft={onRotateLeft}
        onRotateRight={onRotateRight}
        onFlipX={onFlipX}
        onFlipY={onFlipY}
        onReset={onReset}
        onUndo={onUndo}
        onRedo={onRedo}
        onCropRatio={onCropRatio}
        onCropApply={onCropApply}
        onCropCancel={onCropCancel}
        onCropClear={onCropClear}
        onAddText={onAddText}
        onTextPatch={onTextPatch}
        onTextDelete={onTextDelete}
        onAdjustment={onAdjustment}
        onResize={onResize}
      />
      <ImageViewerStage
        displayName={displayName}
        displaySrc={displaySrc}
        frameRef={frameRef}
        siblingIndex={siblingIndex}
        siblingTotal={siblingTotal}
        canPrev={canPrev}
        canNext={canNext}
        onPageSibling={onPageSibling}
        dragging={dragging}
        panning={panning}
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
        onPointerStop={onPointerStop}
        onDoubleClick={() => {
          if (tool !== "view") return;
          view.mode === "fit" ? onActual() : onFit();
        }}
        onKeyPan={onKeyPan}
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onActual={onActual}
        onFit={onFit}
        onImageLoad={onImageLoad}
        onCropChange={onCropChange}
        onTextSelect={onTextSelect}
        onTextChange={onTextChange}
      />
    </div>
  );
}
