// Paint the window background before the JS bundle loads, using the last theme's ink color, to
// avoid a bright white flash on cold start. External (not inline) so it satisfies a strict
// `script-src 'self'` CSP without needing 'unsafe-inline' or a per-build hash.
try {
  var ink = localStorage.getItem("vr.lastInk") || localStorage.getItem("rr.lastInk");
  if (ink) document.documentElement.style.setProperty("--vr-boot-bg", ink);
} catch (e) {
  /* ignore */
}

// Show the window as early as possible (before the React bundle finishes parsing). The window
// launches hidden (tauri.conf `"visible": false`) so there's never a white flash; this reveals it
// the moment the boot background + spinner have painted, which on a cold macOS WKWebView is well
// before React mounts. Best-effort: if the internal bridge isn't ready the call is a no-op and
// useReadyShow() still shows the window after first paint, so this can only make the window appear
// sooner, never later.
try {
  var internals = window.__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === "function") {
    // The app has exactly one window, labelled "main" (tauri.conf.json). Hardcode it rather than
    // reading it back from the injected metadata, so the command target can't be influenced.
    requestAnimationFrame(function () {
      try {
        internals.invoke("plugin:window|show", { label: "main" });
      } catch (e) {
        /* useReadyShow() is the fallback */
      }
    });
  }
} catch (e) {
  /* ignore — useReadyShow() shows the window after first paint */
}
