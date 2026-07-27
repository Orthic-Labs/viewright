import { useLayoutEffect } from "react";
import { logEvent, logPerf } from "../state/diagnostics";

// Captured at module load (early in the import graph) so app:shown measures from near-boot.
const bootStartedAt = performance.now();
let shown = false;

// The live theme background (canvas `--ink`). By the time we reveal (a layout effect, after the
// first commit) the theme is already applied to <html>, so this is exactly the color the window
// should be — including the first-launch default. Used to pre-paint the native surface so the
// reveal is never a white flash.
function currentInk(): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    return v || "#F7F3EC";
  } catch {
    return "#F7F3EC";
  }
}

function currentNativeBackground(): string {
  return document.documentElement.dataset.shellMaterial === "translucent" ? "#00000000" : currentInk();
}

function showWindow(beforeShow?: () => void | Promise<void>) {
  if (shown) return;
  shown = true;
  void import("@tauri-apps/api/window")
    .then(async ({ getCurrentWindow }) => {
      const win = getCurrentWindow();
      // A translucent macOS shell needs a genuinely transparent native surface; painting `--ink`
      // here would cover AppKit vibrancy and make the shell look like flat grey CSS.
      try {
        await win.setBackgroundColor(currentNativeBackground());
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
 * Installer-launched path: when the binary is started by the NSIS installer with `--restore-setup`,
 * the webview must STAY hidden. The installer still has the InstallDetails pane + Finish page open —
 * showing the window now would land focus inside ViewRight while the wizard is still on screen, which
 * is bad UX. The installer launches a SECOND `viewright.exe` (no flag) from `MUI_FINISHPAGE_RUN` once
 * the user dismisses Finish; Tauri's single-instance plugin routes that second launch through
 * `app_lifecycle::on_second_instance`, which calls `win.show()` directly. That's the single source of
 * truth for "installer is done, show the window". The 30s fallback below is the only safety net in
 * case the installer's second launch never arrives (mid-install crash, user cancels).
 */
const SETUP_RESTORE_DEFERRED_TIMEOUT_MS = 30_000;
// Stalled-boot safety net only: if the frontend somehow never reaches its first commit path, reveal
// anyway so the app can never get stuck invisible. The normal path shows in the layout effect below,
// long before this fires.
const READY_FALLBACK_TIMEOUT_MS = 3_000;

async function checkIsSetupRestore(): Promise<boolean> {
  // Outside Tauri (vite dev, browser QA) the command doesn't exist — treat as not-setup and fall
  // through to the standard show path. Inside Tauri the Rust side captured the flag at process start.
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return false;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return Boolean(await invoke<boolean>("is_setup_restore_active"));
  } catch {
    return false;
  }
}

export function useReadyShow(beforeShow?: () => void | Promise<void>) {
  useLayoutEffect(() => {
    let cancelled = false;
    let showTimeout = 0;
    let deferralFallback = 0;

    const maybeShow = () => {
      if (cancelled || shown) return;
      showWindow(beforeShow);
    };

    void checkIsSetupRestore().then((isSetupRestore) => {
      if (cancelled) return;
      if (isSetupRestore) {
        logEvent("app:hidden-deferred", "waiting for installer Finish");
        deferralFallback = window.setTimeout(() => {
          if (cancelled) return;
          logEvent(
            "app:hidden-deferred:fallback",
            `${SETUP_RESTORE_DEFERRED_TIMEOUT_MS}ms elapsed`,
          );
          maybeShow();
        }, SETUP_RESTORE_DEFERRED_TIMEOUT_MS);
        return;
      }
      // First commit has happened (we're inside a layout effect) — reveal now. The timeout is only a
      // stalled-JS safety net and is virtually never the path that fires.
      maybeShow();
      showTimeout = window.setTimeout(maybeShow, READY_FALLBACK_TIMEOUT_MS);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(showTimeout);
      window.clearTimeout(deferralFallback);
    };
    // beforeShow is intentionally a dependency: re-running this effect after the window has already
    // shown is a harmless no-op (maybeShow's module-level `shown` guard short-circuits it), so callers
    // that pass a beforeShow whose identity changes (e.g. AppRoot's resize callback, stable via
    // useCallback but re-created when the legal-gate/app decision flips) never risk a stale closure.
  }, [beforeShow]);
}
