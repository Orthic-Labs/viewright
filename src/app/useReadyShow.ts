import { useLayoutEffect } from "react";
import { logPerf } from "../state/diagnostics";

// Captured at module load (early in the import graph) so app:shown measures from near-boot.
const bootStartedAt = performance.now();
let shown = false;

// WebView2 can briefly reveal the native surface while maximizing. Match it to the selected reading
// pane so exposed resize pixels blend into the document instead of flashing white.
function currentReaderBackground(): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue("--reader-surface").trim();
    return v || "#F7F3EC";
  } catch {
    return "#F7F3EC";
  }
}

async function setNativeBackground(): Promise<void> {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setBackgroundColor(currentReaderBackground());
}

function showWindow(beforeShow?: () => void | Promise<void>) {
  if (shown) return;
  shown = true;
  void import("@tauri-apps/api/window")
    .then(async ({ getCurrentWindow }) => {
      const win = getCurrentWindow();
      // Set the native surface to the theme color FIRST, then reveal — so even the single composite
      // between show() and the webview's first paint is themed, never white.
      try {
        await win.setBackgroundColor(currentReaderBackground());
      } catch {
        // Older webview without setBackgroundColor — the committed DOM is already themed, so the
        // reveal still paints theme-colored; carry on.
      }
      // Caller-supplied pre-reveal step (e.g. the legal gate resizing/centering the window to its
      // own 960x560 before it becomes visible) so the FIRST thing the user ever sees is already the
      // right size — never a flash of the full app window followed by a shrink.
      if (beforeShow) {
        try {
          await beforeShow();
        } catch {
          // Best-effort — a failed resize must never block the reveal itself.
        }
      }
      await win.show();
    })
    .then(() => logPerf("app:shown", bootStartedAt))
    .catch(() => {
      // Browser QA has no Tauri window; the app remains visible in that environment.
    });
}

/**
 * The window launches hidden (tauri.conf.json `"visible": false`) and is revealed the instant React
 * commits its first frame. We use useLayoutEffect: it runs synchronously right after the DOM is
 * committed and — unlike requestAnimationFrame — fires even while the window is hidden. A hidden
 * macOS WKWebView never schedules rAF (no compositing off-screen), so the old rAF-gated reveal always
 * fell through to the safety timeout and cost ~4s on every macOS launch. Committing-then-showing is
 * deterministic and instant on both macOS and Windows; the native surface is pre-painted to the theme
 * color in showWindow() so the reveal never flashes white. Idempotent (shows once) so StrictMode's
 * double-invoke in dev is harmless.
 *
 */

export function useReadyShow(beforeShow?: () => void | Promise<void>) {
  useLayoutEffect(() => {
    showWindow(beforeShow);
    let color = currentReaderBackground();
    const observer = new MutationObserver(() => {
      const next = currentReaderBackground();
      if (next === color) return;
      color = next;
      void setNativeBackground().catch(() => {});
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    // beforeShow is intentionally a dependency: re-running this effect after the window has already
    // shown is a harmless no-op (`showWindow`'s module-level `shown` guard short-circuits it), so callers
    // that pass a beforeShow whose identity changes (e.g. AppRoot's resize callback, stable via
    // useCallback but re-created when the legal-gate/app decision flips) never risk a stale closure.
    return () => observer.disconnect();
  }, [beforeShow]);
}
