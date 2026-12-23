import { corsHeaders as sharedCorsHeaders, isLoopbackOrigin } from "@rightkit/waitlist-worker/cors";

// ViewRight's origin policy and request headers. The RightKit worker code applies them.
const STATIC_ALLOWED_ORIGINS = new Set([
  "https://viewright.cc",
  "https://www.viewright.cc",
  "https://tauri.localhost",
  "tauri://localhost",
  "app://localhost",
  "null",
]);

export function corsHeaders(origin: string | null, methods: string): Record<string, string> {
  return sharedCorsHeaders(origin, {
    isAllowed: (candidate) => STATIC_ALLOWED_ORIGINS.has(candidate) || isLoopbackOrigin(candidate),
    fallbackOrigin: "https://viewright.cc",
    noOriginResponse: "*",
    methods,
    allowHeaders: "Content-Type, Authorization, X-ViewRight-App, X-ViewRight-Device",
  });
}
