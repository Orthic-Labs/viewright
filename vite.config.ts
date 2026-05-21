import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Port 1422 — HeardRight uses 1421; keep the suite apps from colliding in dev.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1422,
    strictPort: true,
  },
});
