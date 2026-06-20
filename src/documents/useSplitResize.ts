import { useCallback, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

/**
 * Pointer-drag handler for the source/preview split divider: clamps the source pane between
 * minRight..(width - minLeft) and reports it as a width percentage. Shared by the markdown + mdx
 * split panes (the drag math is identical; only the container ref + width setter differ).
 */
export function useSplitResize(
  containerRef: RefObject<HTMLDivElement | null>,
  setSourceWidth: (pct: number) => void,
) {
  return useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const container = containerRef.current;
      if (!container) return;
      const onMove = (ev: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        const minLeft = 320;
        const minRight = 300;
        const raw = rect.right - ev.clientX;
        const clamped = Math.max(minRight, Math.min(rect.width - minLeft, raw));
        setSourceWidth(Math.round((clamped / rect.width) * 100));
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [containerRef, setSourceWidth],
  );
}
