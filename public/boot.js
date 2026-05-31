// Paint the window background before the JS bundle loads, using the last theme's ink color, to
// avoid a bright white flash on cold start. External (not inline) so it satisfies a strict
// `script-src 'self'` CSP without needing 'unsafe-inline' or a per-build hash.
try {
  var ink = localStorage.getItem("vr.lastInk") || localStorage.getItem("rr.lastInk");
  if (ink) document.documentElement.style.setProperty("--vr-boot-bg", ink);
} catch (e) {
  /* ignore */
}
