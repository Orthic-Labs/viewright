import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { katexWoff2Only, nodeStreamAlias, themeBootAsset } from "@rightkit/config/vite";
import { bootScript } from "@rightkit/document-core/settings/bootScript";
import { pdfjsWasmAssets } from "@rightkit/pdf-ui/vite";

const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL("./package.json", import.meta.url)), "utf8"),
) as { version: string };

const envPort = Number(process.env.VITE_PORT ?? 0);
const optimizeDepsInclude = [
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
    katexWoff2Only(),
    // index.html loads /boot.js before the bundle: the last theme's ink, then the early window show.
    themeBootAsset({ source: bootScript({ backgroundVar: "--vr-boot-bg" }), urlPath: "/boot.js" }),
    pdfjsWasmAssets({
      wasmDir: fileURLToPath(new URL("./node_modules/pdfjs-dist/wasm/", import.meta.url)),
    }),
  ],
  define: { __APP_VERSION__: JSON.stringify(packageJson.version) },
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    // Prefer ViewRight's familiar port, but allow plain browser QA to slide upward when another
    // app owns it. VITE_PORT pins one.
    port: envPort > 0 ? envPort : 1422,
    strictPort: envPort > 0,
  },
  resolve: {
    alias: [nodeStreamAlias()],
  },
  optimizeDeps: {
    // Pre-bundle every per-format dependency at startup. Otherwise Vite discovers them the
    // first time a format is opened (docx→eigenpal, pdf→pdfjs-dist, image→fabric/crop, md→mermaid/katex/shiki, txt→
    // marked/turndown), re-optimizes mid-session, and force-reloads the page — the "stuck on
    // loading then restarts" bug. Dev-only (the built app has no dev server), but fixes dogfooding.
    include: optimizeDepsInclude,
  },
  build: {
    // The large chunks are all third-party, lazy-loaded format islands (eigenpal docx core ~900kB,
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
