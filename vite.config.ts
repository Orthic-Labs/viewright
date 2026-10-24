import { defineConfig, configDefaults } from "vitest/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { formatModuleGraph } from "./scripts/lib/formatModuleGraphPlugin.mjs";
import { BROWSER_QA_RESOLVE_CONDITIONS } from "./scripts/lib/browserQaResolve.mjs";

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
const browserQaMode = process.env.VITE_VIEWRIGHT_BROWSER_QA === "1";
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

// Node-driven tooling suite: spawns repo validators and fixture copies, so it runs alone in the
// `serial` project. Everything else runs in the file-parallel `unit` project.
const serialSuiteFiles = ["scripts/test-tooling-e2e.test.mjs"];
const sharedTestExcludes = [
  ...configDefaults.exclude,
  "vendor/**",
  ".cache/**",
  "artifacts/**",
  "dist/**",
  "scripts/test-runtime-config-e2e.test.mjs",
];
const unitTestGlobs = [
  "src/**/*.{test,spec}.{ts,tsx}",
  "functions/**/*.{test,spec}.{ts,tsx}",
  "scripts/**/*.{test,spec}.mjs",
];

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    normalizeVendoredJsZipImports(),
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
    alias: {
      stream: BROWSER_STREAM_SHIM,
    },
    // @rightkit/license/testing only exports under its development condition; QA builds alone resolve
    // it (the list lives in scripts/lib/browserQaResolve.mjs, so no release build config names it).
    ...(browserQaMode ? { conditions: BROWSER_QA_RESOLVE_CONDITIONS } : {}),
  },
  optimizeDeps: browserQaMode
    ? {
        include: [
          "react",
          "react-dom/client",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
          "unified > extend",
          "remark-parse",
          "remark-gfm",
          "remark-frontmatter",
          "remark-math",
          "remark-smartypants",
          "github-slugger",
          "@mdx-js/mdx",
          "sucrase",
          "@eigenpal/docx-editor-react",
          "@eigenpal/docx-editor-core",
          "@eigenpal/docx-editor-core > xml-js",
          "@eigenpal/docx-editor-core > jszip",
        ],
        exclude: optimizeDepsExclude,
        noDiscovery: true,
      }
    : {
        // Pre-bundle every per-format dependency at startup. Otherwise Vite discovers them the
        // first time a format is opened (docx→eigenpal, pdf→pdfjs-dist, image→fabric/crop, md→mermaid/katex/shiki, txt→
        // marked/turndown), re-optimizes mid-session, and force-reloads the page — the "stuck on
        // loading then restarts" bug. Dev-only (the built app has no dev server), but fixes dogfooding.
        include: optimizeDepsInclude,
        // Unused sibling packages in the vendored fork; excluding them stops Vite's dep scanner
        // from failing to resolve their entry points.
        exclude: optimizeDepsExclude,
      },
  test: {
    // Environments are per file (node by default; jsdom via `// @vitest-environment jsdom`), and
    // vitest isolates each file's module graph and globals, so `unit` files may run in parallel.
    // See docs/TESTING.md ("Parallelism").
    // The vendored @eigenpal fork (vendor/) ships its own Bun-based tests (`bun:test`) — they must
    // not be collected by ViewRight's vitest run, or every one fails on the unknown import.
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: unitTestGlobs,
          exclude: [...sharedTestExcludes, ...serialSuiteFiles],
          fileParallelism: true,
          maxWorkers: "50%",
        },
      },
      {
        extends: true,
        test: {
          name: "serial",
          include: serialSuiteFiles,
          exclude: sharedTestExcludes,
          fileParallelism: false,
          maxWorkers: 1,
        },
      },
    ],
    environmentOptions: {
      jsdom: {
        url: "http://localhost/",
      },
    },
    setupFiles: ["src/test/setupDom.ts"],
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
