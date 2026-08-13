import { useEffect } from "react";
import type { ImageSize } from "./imageViewerState";

interface UseDecodedImageSwapArgs {
  displaySrc: string;
  shownSrc: string;
  onDecodedSwap: (src: string, size: ImageSize) => void;
}

export function useDecodedImageSwap({
  displaySrc,
  shownSrc,
  onDecodedSwap,
}: UseDecodedImageSwapArgs) {
  useEffect(() => {
    if (!displaySrc || displaySrc === shownSrc) return;
    let alive = true;
    const pre = new Image();
    pre.src = displaySrc;
    const swap = () => {
      if (!alive) return;
      onDecodedSwap(displaySrc, {
        width: Math.max(1, pre.naturalWidth || 1),
        height: Math.max(1, pre.naturalHeight || 1),
      });
    };
    if (pre.decode) pre.decode().then(swap).catch(swap);
    else {
      pre.onload = swap;
      pre.onerror = swap;
    }
    return () => {
      alive = false;
    };
  }, [displaySrc, onDecodedSwap, shownSrc]);
}
