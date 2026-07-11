import type { CSSProperties } from "react";

const DEFAULT_GUTTER = 8;

/** Keep a fixed floating surface inside the visible viewport, shrinking it before it can overflow. */
export function floatingPanelStyle({
  x,
  y,
  width,
  estimatedHeight,
  viewportWidth,
  viewportHeight,
  gutter = DEFAULT_GUTTER,
}: {
  x: number;
  y: number;
  width: number;
  estimatedHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  gutter?: number;
}): CSSProperties {
  const safeGutter = Math.max(
    0,
    Math.min(gutter, Math.floor(viewportWidth / 2), Math.floor(viewportHeight / 2)),
  );
  const maxWidth = Math.max(0, viewportWidth - safeGutter * 2);
  const maxHeight = Math.max(0, viewportHeight - safeGutter * 2);
  const fittedWidth = Math.min(width, maxWidth);
  const fittedHeight = Math.min(estimatedHeight, maxHeight);
  const maxLeft = Math.max(safeGutter, viewportWidth - safeGutter - fittedWidth);
  const maxTop = Math.max(safeGutter, viewportHeight - safeGutter - fittedHeight);

  return {
    left: Math.max(safeGutter, Math.min(x, maxLeft)),
    top: Math.max(safeGutter, Math.min(y, maxTop)),
    width: fittedWidth,
    maxWidth,
    maxHeight,
  };
}
