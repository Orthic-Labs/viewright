import { defineConfig, configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";

// Port 1422 — HeardRight uses 1421; keep the suite apps from colliding in dev.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1422,
    strictPort: true,
  },
  optimizeDeps: {
    // Pre-bundle EVERY heavy per-format dependency at startup. Otherwise Vite discovers them the
    // first time a format is opened (docx→eigenpal, pdf→pdfjs-dist, md→mermaid/katex/shiki, txt→
    // marked/turndown), re-optimizes mid-session, and force-reloads the page — the "stuck on
    // loading then restarts" bug. Dev-only (the built app has no dev server), but fixes dogfooding.
    include: [
      "@eigenpal/docx-editor-react",
      "marked",
      "turndown",
      "turndown-plugin-gfm",
      "pdfjs-dist",
      "mermaid",
      "katex",
      "shiki",
      "dompurify",
      "unified",
      "remark-parse",
      "remark-gfm",
      "remark-frontmatter",
      "remark-math",
      "remark-smartypants",
      "unist-util-visit",
      "github-slugger",
      "react-filerobot-image-editor",
      "react-konva",
      "konva",
      "styled-components",
    ],
    // Unused sibling packages in the vendored fork; excluding them stops Vite's dep scanner
    // from failing to resolve their entry points.
    exclude: ["@eigenpal/docx-editor-vue", "@eigenpal/nuxt-docx-editor"],
  },
  test: {
    // The vendored @eigenpal fork (vendor/) ships its own Bun-based tests (`bun:test`) — they must
    // not be collected by ReadRight's vitest run, or every one fails on the unknown import.
    exclude: [...configDefaults.exclude, "vendor/**"],
  },
});
