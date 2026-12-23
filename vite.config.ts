import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { formatModuleGraph } from "./scripts/lib/formatModuleGraphPlugin.mjs";

const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL("./package.json", import.meta.url)), "utf8"),
) as { version: string };

// pdf.js loads its image decoders (JBIG2 for B&W scans, OpenJPEG for JPEG2000, QCMS for color
// management) by fetching EXACT filenames from a `wasmUrl` directory. Vite content-hashes any asset
// it bundles (`jbig2-CNFLgX9F.wasm`), so pdf.js's request for `/assets/jbig2.wasm` 404s and scanned
// pages paint blank. Serve them verbatim at a stable `/pdfjs/` path in both dev and build instead.
const PDFJS_WASM_DIR = fileURLToPath(new URL("./node_modules/pdfjs-dist/wasm/", import.meta.url));
const PDFJS_WASM_FILES = [
  "jbig2.wasm",
  "openjpeg.wasm",
  "qcms_bg.wasm",
  "jbig2_nowasm_fallback.js",
  "openjpeg_nowasm_fallback.js",
];
const BROWSER_STREAM_SHIM = fileURLToPath(new URL("./src/shims/nodeStream.ts", import.meta.url));
/**
 * KaTeX's stylesheet lists `.woff2`, `.woff` and `.ttf` for every face. WKWebView and WebView2 both
 * take the first (`woff2`) source, so the fallbacks were never fetched but still shipped (~880 KB).
 * Drop them before `vite:css` resolves the `url()`s, so only the woff2 files are emitted.
 */
function katexWoff2Only(): Plugin {
  return {
    name: "katex-woff2-only",
    enforce: "pre",
    transform(code, id) {
      if (!/[\\/]katex[\\/]dist[\\/]katex(?:\.min)?\.css(?:\?|$)/.test(id)) return null;
      const transformed = code.replace(
        /,\s*url\([^)]*\.(?:woff|ttf)\)\s*format\((["'])(?:woff|truetype)\1\)/g,
        "",
      );
      if (/\.(?:woff|ttf)\)/.test(transformed)) {
        this.error(
          "KaTeX CSS still references .woff/.ttf fonts after stripping; update the pattern.",
        );
      }
      return transformed === code ? null : { code: transformed, map: null };
    },
  };
}

function pdfjsWasmAssets(): Plugin {
  return {
    name: "pdfjs-wasm-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = req.url?.match(/^\/pdfjs\/([\w.]+)$/);
        if (!match || !PDFJS_WASM_FILES.includes(match[1])) return next();
        res.setHeader(
          "Content-Type",
          match[1].endsWith(".wasm") ? "application/wasm" : "text/javascript",
        );
        res.end(readFileSync(PDFJS_WASM_DIR + match[1]));
      });
    },
    generateBundle() {
      for (const file of PDFJS_WASM_FILES) {
        this.emitFile({
          type: "asset",
          fileName: `pdfjs/${file}`,
          source: readFileSync(PDFJS_WASM_DIR + file),
        });
      }
    },
  };
}

const envPort = Number(process.env.VIEWRIGHT_TAURI_DEV_PORT ?? process.env.VITE_PORT ?? 0);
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
    pdfjsWasmAssets(),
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
    alias: [{ find: "stream", replacement: BROWSER_STREAM_SHIM }],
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
