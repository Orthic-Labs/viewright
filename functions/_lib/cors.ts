const STATIC_ALLOWED_ORIGINS = new Set([
  "https://viewright.cc",
  "https://www.viewright.cc",
  "https://tauri.localhost",
  "tauri://localhost",
  "app://localhost",
  "null",
]);

function isLoopbackOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]")
    );
  } catch {
    return false;
  }
}

export function allowOrigin(origin: string | null): string {
  if (!origin) return "*";
  if (STATIC_ALLOWED_ORIGINS.has(origin) || isLoopbackOrigin(origin)) return origin;
  return "https://viewright.cc";
}

export function corsHeaders(origin: string | null, methods: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": allowOrigin(origin),
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-ViewRight-App, X-ViewRight-Device",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
