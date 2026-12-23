// Paint the window background before the JS bundle loads, using the last theme's ink color, to
// avoid a bright white flash on cold start. External (not inline) so it satisfies a strict
// `script-src 'self'` CSP without needing 'unsafe-inline' or a per-build hash.
try {
  const ink = localStorage.getItem("vr.lastInk");
  if (ink) document.documentElement.style.setProperty("--vr-boot-bg", ink);
} catch {
  /* ignore */
}

// Show the window before the React bundle finishes parsing. The window launches hidden so there
// is no white flash; useReadyShow() remains the fallback if this early bridge call is unavailable.
try {
  const internals = window.__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === "function") {
    requestAnimationFrame(() => {
      try {
        internals.invoke("plugin:window|show", { label: "main" }).catch(() => {
          /* useReadyShow() is the fallback */
        });
      } catch {
        /* useReadyShow() is the fallback */
      }
    });
  }
} catch {
  /* ignore — useReadyShow() shows the window after first paint */
}
