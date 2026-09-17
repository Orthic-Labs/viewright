import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Shared modal/popover dismiss state. `closing` flags the 80ms exit animation; `close` plays it
 * once and then calls `onClose`, and the pending timer is cleared on unmount so a torn-down layer
 * never fires a stale close.
 *
 * With `escape: true` a capture-phase window keydown also closes on Escape (with stopPropagation
 * so a stacked layer beneath does not dismiss too); with `escape: false` the consumer wires its
 * own Escape handling (e.g. an input keydown) or none at all.
 */
export function useModalDismiss(
  onClose: () => void,
  opts?: { escape?: boolean },
): { closing: boolean; close: () => void } {
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 80);
  }, [closing, onClose]);

  useEffect(
    () => () => {
      if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const closeOnEscape = opts?.escape ?? false;
  useEffect(() => {
    if (!closeOnEscape) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [closeOnEscape, close]);

  return { closing, close };
}
