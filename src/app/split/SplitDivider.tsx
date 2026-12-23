// The draggable divider between the two sides. Pointer drag sets the left side's share of the width;
// the arrow keys, Home and End do the same from the keyboard, so the split is usable without a mouse.
import type { CSSProperties, RefObject } from "react";
import { useSplitDividerModel } from "@rightkit/document-workspace";

export function SplitDivider({
  ratio,
  onRatioChange,
  containerRef,
  style,
}: {
  ratio: number;
  onRatioChange: (ratio: number) => void;
  containerRef: RefObject<HTMLDivElement | null>;
  /** Placement from the chrome: the divider sits at the seam between the two panes. */
  style?: CSSProperties;
}) {
  const { percent, minPercent, maxPercent, onPointerDown, onPointerMove, endDrag, onKeyDown } =
    useSplitDividerModel(ratio, onRatioChange, containerRef);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the two documents"
      aria-valuemin={minPercent}
      aria-valuemax={maxPercent}
      aria-valuenow={percent}
      aria-valuetext={`Left document ${percent} percent of the width`}
      tabIndex={0}
      className="vr-split-divider vr-focus"
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
    />
  );
}
