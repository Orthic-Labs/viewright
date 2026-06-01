import { defineConfig, configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const envPort = Number(process.env.VIEWRIGHT_TAURI_DEV_PORT ?? process.env.VITE_PORT ?? 0);

function packageChunk(id: string): string | undefined {
  if (!id.includes("node_modules")) return undefined;

  // App shell essentials. Keep React and Tauri IPC separate from document-format payloads.
  if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/scheduler/")) return "vendor-react";
  if (id.includes("/@tauri-apps/")) return "vendor-tauri";

  // Format-specific islands. These are loaded only when their corresponding viewer opens.
  if (id.includes("/@eigenpal/docx-editor-react/")) return "format-docx-eigenpal-react";
  if (id.includes("/@eigenpal/docx-editor-core/")) return "format-docx-eigenpal-core";
  if (id.includes("/@eigenpal/docx-editor-i18n/")) return "format-docx-eigenpal-i18n";
  if (id.includes("/@eigenpal/docx-editor-agents/")) return "format-docx-eigenpal-agents";
  if (id.includes("/prosemirror-")) return "format-docx-prosemirror";
  if (id.includes("/pdfjs-dist/")) return "format-pdf";
  if (id.includes("/fabric/") || id.includes("/react-image-crop/")) return "format-image";

  // Markdown preview stack. Do not force Shiki/Mermaid into one manual chunk: both libraries use
  // their own dynamic imports for languages/diagram modules, and grouping them regresses into giant
  // payloads. Let Rollup preserve those internal splits.
  if (id.includes("/katex/")) return "format-md-katex";
  if (
    id.includes("/unified/") ||
    id.includes("/remark-") ||
    id.includes("/mdast-util-") ||
    id.includes("/micromark") ||
    id.includes("/unist-util-") ||
    id.includes("/github-slugger/")
  ) {
    return "format-md-parser";
  }

  if (id.includes("/marked/") || id.includes("/turndown")) return "format-text-rich";
  if (id.includes("/dompurify/")) return "format-html-sanitize";

  return undefined;
}

export default defineConfig({
  plugins: [tailwindcss(), react()],
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    // Prefer ViewRight's familiar port, but allow plain browser QA to slide upward when another
    // app owns it. Tauri dev uses scripts/dev-tauri.ps1, which selects a free port and pins it.
    port: envPort > 0 ? envPort : 1422,
    strictPort: envPort > 0,
  },
  optimizeDeps: {
    // Pre-bundle EVERY heavy per-format dependency at startup. Otherwise Vite discovers them the
    // first time a format is opened (docx→eigenpal, pdf→pdfjs-dist, image→fabric/crop, md→mermaid/katex/shiki, txt→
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
      "shiki/bundle/web",
      "dompurify",
      "unified",
      "remark-parse",
      "remark-gfm",
      "remark-frontmatter",
      "remark-math",
      "remark-smartypants",
      "unist-util-visit",
      "github-slugger",
      "fabric",
      "react-image-crop",
      "@codemirror/state",
      "@codemirror/view",
      "@codemirror/commands",
      "@codemirror/search",
      "@codemirror/language",
      "@codemirror/lang-markdown",
      "@codemirror/lang-html",
    ],
    // Unused sibling packages in the vendored fork; excluding them stops Vite's dep scanner
    // from failing to resolve their entry points.
    exclude: ["@eigenpal/docx-editor-vue", "@eigenpal/nuxt-docx-editor"],
  },
  test: {
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // The vendored @eigenpal fork (vendor/) ships its own Bun-based tests (`bun:test`) — they must
    // not be collected by ViewRight's vitest run, or every one fails on the unknown import.
    exclude: [...configDefaults.exclude, "vendor/**", ".cache/**", "artifacts/**", "dist/**"],
    setupFiles: ["src/test/setupDom.ts"],
  },
  build: {
    // The large chunks are all vendored, lazy-loaded format islands (eigenpal docx core ~900kB,
    // mermaid, shiki grammars, pdfjs) — each pulled only when its format opens, never at cold start
    // (the app entry is ~100kB). Keep the ceiling just above the known lazy format payloads so a new
    // multi-MB chunk still warns.
    chunkSizeWarningLimit: 1300,
    rollupOptions: {
      output: {
        manualChunks: packageChunk,
      },
    },
  },
});
