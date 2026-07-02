/// <reference types="vite/client" />

// Build metadata injected by vite.config.ts `define` — shown in Settings → About and license checks.
declare const __APP_VERSION__: string;
declare const __BUILD_ID__: string;

declare module "*?url" {
  const src: string;
  export default src;
}
