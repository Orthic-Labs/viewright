export function prefersReducedMotion(): boolean {
  const matchMedia = typeof window !== "undefined" ? window.matchMedia : globalThis.matchMedia;
  return matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

export function scrollBehaviorForMotion(): ScrollBehavior {
  return prefersReducedMotion() ? "auto" : "smooth";
}
