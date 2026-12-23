import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { katexWoff2Only, nodeStreamAlias } from "@rightkit/config/vite";
import { pdfjsWasmAssets } from "@rightkit/pdf-ui/vite";
import { formatModuleGraph } from "./scripts/lib/formatModuleGraphPlugin.mjs";

const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL("./package.json", import.meta.url)), "utf8"),
) as { version: string };

const DOCX_EDITOR_SOURCE = fileURLToPath(
  new URL("./vendor/docx-editor/packages/react/src/viewright.ts", import.meta.url),
);
const VENDORED_JSZIP_WRAPPER = "virtual:viewright-vendored-jszip";
const RESOLVED_VENDORED_JSZIP_WRAPPER = `\0${VENDORED_JSZIP_WRAPPER}`;

/**
 * EigenPal's checked-in prebuilt bundles still contain a dynamic `import("jszip")` beside their
 * static JSZip imports. Route only those stale imports through a tiny async wrapper so Rolldown can
 * retain the boundary without reporting that the JSZip module itself cannot be split.
 */
function normalizeVendoredJsZipImports(): Plugin {
  return {
    name: "normalize-vendored-jszip-imports",
    resolveId(id) {
      return id === VENDORED_JSZIP_WRAPPER ? RESOLVED_VENDORED_JSZIP_WRAPPER : null;
    },
    load(id) {
      return id === RESOLVED_VENDORED_JSZIP_WRAPPER ? 'export { default } from "jszip";' : null;
    },
    transform(code, id) {
      const normalizedId = id.replace(/\\/g, "/");
      if (
        !normalizedId.includes("/@eigenpal/docx-editor-") &&
        !normalizedId.includes("/vendor/docx-editor/")
      ) {
        return null;
      }
      const transformed = code.replace(
        /import\((["'])jszip\1\)/g,
        `import("${VENDORED_JSZIP_WRAPPER}")`,
      );
      return transformed === code ? null : { code: transformed, map: null };
    },
  };
}

const envPort = Number(process.env.VIEWRIGHT_TAURI_DEV_PORT ?? process.env.VITE_PORT ?? 0);
const optimizeDepsExclude = ["@eigenpal/docx-editor-vue", "@eigenpal/nuxt-docx-editor"];
const optimizeDepsInclude = [
  "@eigenpal/docx-editor-react",
  "pdfjs-dist",
  "mermaid",
  "katex",
  "shiki/core",
  "shiki/engine/oniguruma",
  "dompurify",
  "unified",
  "remark-parse",
  "remark-gfm",
  "remark-frontmatter",
  "remark-math",
  "remark-smartypants",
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
  "@mdx-js/mdx",
  "sucrase",
];

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    normalizeVendoredJsZipImports(),
    katexWoff2Only(),
    pdfjsWasmAssets({ wasmDir: fileURLToPath(new URL("./node_modules/pdfjs-dist/wasm/", import.meta.url)) }),
    formatModuleGraph(),
  ],
  define: { __APP_VERSION__: JSON.stringify(packageJson.version) },
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    // Prefer ViewRight's familiar port, but allow plain browser QA to slide upward when another
    // app owns it. Tauri dev uses scripts/dev-tauri.mjs, which selects a free port and pins it.
    port: envPort > 0 ? envPort : 1422,
    strictPort: envPort > 0,
  },
  resolve: {
    alias: [
      nodeStreamAlias(),
      // The Word editor is built from ViewRight's patched source, not the fork's prebuilt files.
      { find: /^@eigenpal\/docx-editor-react$/, replacement: DOCX_EDITOR_SOURCE },
    ],
  },
  optimizeDeps: {
    // Pre-bundle every per-format dependency at startup. Otherwise Vite discovers them the
    // first time a format is opened (docx→eigenpal, pdf→pdfjs-dist, image→fabric/crop, md→mermaid/katex/shiki, txt→
    // marked/turndown), re-optimizes mid-session, and force-reloads the page — the "stuck on
    // loading then restarts" bug. Dev-only (the built app has no dev server), but fixes dogfooding.
    include: optimizeDepsInclude,
    // Unused sibling packages in the vendored fork; excluding them stops Vite's dep scanner
    // from failing to resolve their entry points.
    exclude: optimizeDepsExclude,
  },
  build: {
    // The large chunks are all vendored, lazy-loaded format islands (eigenpal docx core ~900kB,
    // mermaid, shiki grammars, pdfjs) — each pulled only when its format opens, never at cold start
    // (the app entry is ~100kB). Keep the ceiling just above the known lazy format payloads so a new
    // multi-MB chunk still warns.
    chunkSizeWarningLimit: 1300,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "shared-react",
              test: /node_modules\/(react|react-dom|scheduler)\//,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
