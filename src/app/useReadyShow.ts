import { useEffect } from "react";
import { logPerf } from "../state/diagnostics";

// Captured at module load (early in the import graph) so app:shown measures from near-boot.
const bootStartedAt = performance.now();
let shown = false;

function showWindow() {
  if (shown) return;
  shown = true;
  void import("@tauri-apps/api/window")
    .then(({ getCurrentWindow }) => getCurrentWindow().show())
    .then(() => logPerf("app:shown", bootStartedAt))
    .catch(() => {
      // Browser QA has no Tauri window; the app remains visible in that environment.
    });
}

/**
 * The window launches hidden (tauri.conf.json `"visible": false`). Show it once the first frame has
 * actually painted — a double requestAnimationFrame after mount lands just after React commits and
 * the browser paints — so a fast boot doesn't wait on a fixed timer and a slow cold WebView2 never
 * flashes a blank / half-painted window. The 4s timeout is only a safety net if something stalls the
 * paint path. Idempotent (shows once) so StrictMode's double-invoke in dev is harmless.
 */
export function useReadyShow() {
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(showWindow));
    const fallback = window.setTimeout(showWindow, 4000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(fallback);
    };
  }, []);
}
