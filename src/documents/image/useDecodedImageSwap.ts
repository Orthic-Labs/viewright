import { useEffect } from "react";
import type { ImageSize } from "./imageViewerState";
import { acquireResource } from "../../app/resourceCensus";

interface UseDecodedImageSwapArgs {
  documentPath: string;
  displaySrc: string;
  shownSrc: string;
  imageSize: ImageSize | null;
  onDecodedSwap: (src: string, size: ImageSize) => void;
}

export function useDecodedImageSwap({
  documentPath,
  displaySrc,
  shownSrc,
  imageSize,
  onDecodedSwap,
}: UseDecodedImageSwapArgs) {
  // The browser's onLoad establishes that the image is actually resident. Keep this
  // separate from the viewer resource: one tab can own a viewer plus one decoded image.
  // Effect cleanup releases exactly once across StrictMode, swaps, errors, & unmounts.
  useEffect(() => {
    if (!documentPath || !shownSrc || !imageSize) return;
    const release = acquireResource({
      kind: "image-decoded",
      documentPath,
      format: "image",
      estimatedBytes: imageSize.width * imageSize.height * 4,
    });
    return release;
  }, [documentPath, imageSize, shownSrc]);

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
