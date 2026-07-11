import { useEffect } from "react";
import { logEvent, logPerf } from "../state/diagnostics";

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
 *
 * Installer-launched path: when the binary is started by the NSIS installer with `--restore-setup`,
 * the webview must STAY hidden. The installer still has the InstallDetails pane + Finish page open
 * — showing the window now would land focus inside ViewRight while the wizard is still on screen,
 * which is bad UX. The installer launches a SECOND `viewright.exe` (no flag) from `MUI_FINISHPAGE_RUN`
 * once the user dismisses Finish; Tauri's single-instance plugin routes that second launch through
 * `app_lifecycle::on_second_instance`, which calls `win.show()` directly. That's the single source
 * of truth for "installer is done, show the window" — no double-show race with the webview. The
 * fallback timeout below is the only safety net in case the installer's second launch never arrives
 * (mid-install crash, user cancels) — 30s is generous enough that a normal install never trips it.
 */
const SETUP_RESTORE_DEFERRED_TIMEOUT_MS = 30_000;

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

export function useReadyShow() {
  useEffect(() => {
    let cancelled = false;
    let showRaf = 0;
    let showTimeout = 0;
    let deferralFallback = 0;

    const maybeShow = () => {
      if (cancelled || shown) return;
      showWindow();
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
      showRaf = requestAnimationFrame(() => requestAnimationFrame(maybeShow));
      showTimeout = window.setTimeout(maybeShow, 4000);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(showRaf);
      window.clearTimeout(showTimeout);
      window.clearTimeout(deferralFallback);
    };
  }, []);
}
