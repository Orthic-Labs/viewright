import type { RefObject, SyntheticEvent, PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import { FabricTextOverlay } from "./FabricTextOverlay";
import { ImageCropTool } from "./ImageCropTool";
import type { CropRect, NativeImageEdit, TextLayer } from "./nativeImageEdit";
import type { ImageSize, ImageTransform } from "./imageViewerState";
import type { ImageTool } from "./ImageViewerToolbar";

const PAN_KEY_STEP = 44;

export function ImageViewerStage({
  displayName,
  displaySrc,
  frameRef,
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
  return (
    <div
      ref={frameRef}
      tabIndex={0}
      role="img"
      aria-label={displayName}
      className="relative min-h-0 flex-1 overflow-hidden outline-none"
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
      <div className="absolute left-1/2 top-1/2 select-none" style={{ transform: `translate(-50%, -50%) translate(${view.offsetX}px, ${view.offsetY}px)`, willChange: "transform" }}>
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
              transform: tool !== "crop" && edit.crop ? `translate(${-edit.crop.x}px, ${-edit.crop.y}px)` : undefined,
            }}
          >
            {tool === "crop" && imageSize && cropDraft ? (
              <ImageCropTool src={displaySrc} imageSize={imageSize} crop={cropDraft} aspect={cropRatio} filter={filter} onImageLoad={onImageLoad} onChange={onCropChange} />
            ) : (
              <img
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
              <FabricTextOverlay text={edit.text} selectedId={selectedText} imageSize={imageSize} interactive={tool === "text"} onSelect={onTextSelect} onChange={onTextChange} />
            )}
          </div>
        </div>
      </div>
      {stageSize && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-line bg-panel/90 px-2 py-1 font-mono text-[11px] text-muted shadow-lg">
          {stageSize.width} × {stageSize.height}
        </div>
      )}
    </div>
  );
}
