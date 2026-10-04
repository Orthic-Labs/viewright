import {
  lazy,
  Suspense,
  type RefObject,
  type SyntheticEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { CaretLeft } from "@phosphor-icons/react/dist/icons/CaretLeft";
import { CaretRight } from "@phosphor-icons/react/dist/icons/CaretRight";
import type { CropRect, NativeImageEdit, TextLayer } from "./nativeImageEdit";
import type { ImageSize, ImageTransform } from "./imageViewerState";
import type { ImageTool } from "./ImageViewerToolbar";

const PAN_KEY_STEP = 44;

// Both tools are only ever mounted once the user picks that tool, so load their (heavy) modules
// on demand: fabric (~300KB) for the text overlay, react-image-crop + its CSS for the crop tool.
const FabricTextOverlay = lazy(() =>
  import("./FabricTextOverlay").then((m) => ({ default: m.FabricTextOverlay })),
);
const ImageCropTool = lazy(() =>
  import("./ImageCropTool").then((m) => ({ default: m.ImageCropTool })),
);

export function ImageViewerStage({
  displayName,
  displaySrc,
  frameRef,
  siblingIndex,
  siblingTotal,
  canPrev,
  canNext,
  onPageSibling,
  dragging,
  panning,
  view,
  stageSize,
  stageTransform,
  imageSize,
  tool,
  edit,
  cropDraft,
  cropRatio,
  filter,
  selectedText,
  onWheel,
  onPointerDown,
  onPointerMove,
  onPointerStop,
  onDoubleClick,
  onKeyPan,
  onZoomIn,
  onZoomOut,
  onActual,
  onFit,
  onImageLoad,
  onCropChange,
  onTextSelect,
  onTextChange,
}: {
  displayName: string;
  displaySrc: string;
  frameRef: RefObject<HTMLDivElement | null>;
  /** Folder paging: 0-based position of this image among same-folder siblings (-1 if unknown). */
  siblingIndex: number;
  siblingTotal: number;
  canPrev: boolean;
  canNext: boolean;
  /** Page by a signed step: -1 = previous image, +1 = next image. */
  onPageSibling: (delta: number) => void;
  dragging: boolean;
  panning: boolean;
  view: ImageTransform;
  stageSize: ImageSize | null;
  stageTransform: string;
  imageSize: ImageSize | null;
  tool: ImageTool;
  edit: NativeImageEdit;
  cropDraft: CropRect | null;
  cropRatio: number | null;
  filter: string;
  selectedText: string | null;
  onWheel: (event: ReactWheelEvent<HTMLDivElement>) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerStop: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
  onKeyPan: (dx: number, dy: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onActual: () => void;
  onFit: () => void;
  onImageLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
  onCropChange: (crop: CropRect) => void;
  onTextSelect: (id: string | null) => void;
  onTextChange: (id: string, patch: Partial<TextLayer>) => void;
}) {
  // The stage starts below the floating tool bar and ends above the status pill, so "fit" shows
  // the whole image with nothing laid over it.
  return (
    <div
      ref={frameRef}
      data-vr-image-stage
      role="img"
      aria-label={displayName}
      className="group relative mt-[3.75rem] mb-12 min-h-0 flex-1 overflow-hidden outline-none"
      style={{ cursor: dragging ? "grabbing" : panning ? "grab" : "default", touchAction: "none" }}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerStop}
      onPointerCancel={onPointerStop}
      onDoubleClick={onDoubleClick}
      onKeyDown={(event) => {
        if (event.key === "+" || event.key === "=") onZoomIn();
        else if (event.key === "-" || event.key === "_") onZoomOut();
        else if (event.key === "0") onActual();
        else if (event.key.toLowerCase() === "f") onFit();
        else if (event.key === "ArrowLeft") onKeyPan(PAN_KEY_STEP, 0);
        else if (event.key === "ArrowRight") onKeyPan(-PAN_KEY_STEP, 0);
        else if (event.key === "ArrowUp") onKeyPan(0, PAN_KEY_STEP);
        else if (event.key === "ArrowDown") onKeyPan(0, -PAN_KEY_STEP);
        else return;
        event.preventDefault();
      }}
    >
      <div
        className="absolute left-1/2 top-1/2 select-none"
        style={{
          transform: `translate(-50%, -50%) translate(${view.offsetX}px, ${view.offsetY}px)`,
          willChange: "transform",
        }}
      >
        <div
          className="relative overflow-hidden"
          style={{
            width: stageSize?.width,
            height: stageSize?.height,
            transform: stageTransform,
            transformOrigin: "center center",
            willChange: "transform",
          }}
        >
          <div
            className="relative"
            style={{
              width: imageSize?.width,
              height: imageSize?.height,
              transform:
                tool !== "crop" && edit.crop
                  ? `translate(${-edit.crop.x}px, ${-edit.crop.y}px)`
                  : undefined,
            }}
          >
            {tool === "crop" && imageSize && cropDraft ? (
              <Suspense fallback={null}>
                <ImageCropTool
                  src={displaySrc}
                  imageSize={imageSize}
                  crop={cropDraft}
                  aspect={cropRatio}
                  filter={filter}
                  onImageLoad={onImageLoad}
                  onChange={onCropChange}
                />
              </Suspense>
            ) : (
              <img
                data-vr-image-printable
                src={displaySrc}
                alt=""
                className="block select-none"
                style={{
                  filter,
                  imageRendering: "auto",
                  width: imageSize?.width,
                  height: imageSize?.height,
                  transformOrigin: "top left",
                }}
                draggable={false}
                onLoad={onImageLoad}
              />
            )}
            {tool !== "crop" && imageSize && edit.text.length > 0 && (
              <Suspense fallback={null}>
                <FabricTextOverlay
                  text={edit.text}
                  selectedId={selectedText}
                  imageSize={imageSize}
                  interactive={tool === "text"}
                  onSelect={onTextSelect}
                  onChange={onTextChange}
                />
              </Suspense>
            )}
          </div>
        </div>
      </div>
      {stageSize && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-line bg-panel/90 px-2 py-1 font-mono text-[11px] text-muted shadow-lg">
          {stageSize.width} × {stageSize.height}
        </div>
      )}
      {siblingTotal > 1 && (
        <>
          <SiblingButton side="left" disabled={!canPrev} onClick={() => onPageSibling(-1)} />
          <SiblingButton side="right" disabled={!canNext} onClick={() => onPageSibling(1)} />
          {siblingIndex >= 0 && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded border border-line bg-panel/90 px-2 py-1 font-mono text-[11px] text-muted shadow-lg">
              {siblingIndex + 1} / {siblingTotal}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Hover-revealed prev/next pager, Windows-Photos style. Disabled (and dimmed) at the folder ends.
function SiblingButton({
  side,
  disabled,
  onClick,
}: {
  side: "left" | "right";
  disabled: boolean;
  onClick: () => void;
}) {
  const isLeft = side === "left";
  return (
    <button
      type="button"
      aria-label={isLeft ? "Previous image" : "Next image"}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={(e) => e.stopPropagation()}
      className={`absolute top-1/2 z-10 -translate-y-1/2 ${isLeft ? "left-3" : "right-3"} grid h-10 w-10 cursor-pointer place-items-center rounded-full border border-line bg-panel/80 text-muted opacity-0 shadow-lg backdrop-blur-sm transition hover:bg-panel hover:text-copper-hi focus-visible:opacity-100 disabled:cursor-default disabled:opacity-0 group-hover:opacity-100 disabled:group-hover:opacity-30`}
    >
      {isLeft ? (
        <CaretLeft size={18} weight="regular" aria-hidden="true" />
      ) : (
        <CaretRight size={18} weight="regular" aria-hidden="true" />
      )}
    </button>
  );
}
