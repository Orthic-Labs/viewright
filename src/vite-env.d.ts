/// <reference types="vite/client" />

// Build stamp injected by vite.config.ts `define` — shown in Settings → About to identify the build.
declare const __BUILD_ID__: string;

declare module "*?url" {
  const src: string;
  export default src;
}
