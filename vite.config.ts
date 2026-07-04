import { defineConfig, configDefaults } from "vitest/config";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL("./package.json", import.meta.url)), "utf8"),
) as { version: string };

// A build stamp the user can read in Settings → About to confirm exactly which build they're running
// alongside the packaged app version. Short git SHA + UTC build time.
function buildId(): string {
  let sha = "nogit";
  try {
    sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    /* not a git checkout — fine */
  }
  const dirty = (() => {
    try {
      return execSync("git status --porcelain", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim() ? "+dirty" : "";
    } catch {
      return "";
    }
  })();
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  return `${sha}${dirty} · ${stamp}Z`;
}

// pdf.js loads its image decoders (JBIG2 for B&W scans, OpenJPEG for JPEG2000, QCMS for color
// management) by fetching EXACT filenames from a `wasmUrl` directory. Vite content-hashes any asset
// it bundles (`jbig2-CNFLgX9F.wasm`), so pdf.js's request for `/assets/jbig2.wasm` 404s and scanned
// pages paint blank. Serve them verbatim at a stable `/pdfjs/` path in both dev and build instead.
const PDFJS_WASM_DIR = fileURLToPath(new URL("./node_modules/pdfjs-dist/wasm/", import.meta.url));
const PDFJS_WASM_FILES = ["jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm", "jbig2_nowasm_fallback.js", "openjpeg_nowasm_fallback.js"];
const BROWSER_STREAM_SHIM = fileURLToPath(new URL("./src/shims/nodeStream.ts", import.meta.url));

function pdfjsWasmAssets(): Plugin {
  return {
    name: "pdfjs-wasm-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = req.url?.match(/^\/pdfjs\/([\w.]+)$/);
        if (!match || !PDFJS_WASM_FILES.includes(match[1])) return next();
        res.setHeader("Content-Type", match[1].endsWith(".wasm") ? "application/wasm" : "text/javascript");
        res.end(readFileSync(PDFJS_WASM_DIR + match[1]));
      });
    },
    generateBundle() {
      for (const file of PDFJS_WASM_FILES) {
        this.emitFile({ type: "asset", fileName: `pdfjs/${file}`, source: readFileSync(PDFJS_WASM_DIR + file) });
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
  "shiki/bundle/web",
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

function packageChunk(id: string): string | undefined {
  const normalizedId = id.replace(/\\/g, "/");
  const isVendorDocxTemplate =
    normalizedId.includes("/vendor/docx-editor/packages/core/src/utils/processTemplate") ||
    normalizedId.includes("/vendor/docx-editor/packages/core/src/core-plugins/docxtemplater/") ||
    normalizedId.includes("/vendor/docx-editor/packages/core/src/mcp/");
  const isInstalledDocxTemplate =
    normalizedId.includes("/@eigenpal/docx-editor-core/dist/processTemplate-") ||
    normalizedId.includes("/@eigenpal/docx-editor-core/dist/core-plugins") ||
    normalizedId.includes("/@eigenpal/docx-editor-core/dist/mcp");
  const isVendorReact = normalizedId.includes("/vendor/docx-editor/packages/react/");
  const isVendorCore = normalizedId.includes("/vendor/docx-editor/packages/core/");
  const isVendorI18n = normalizedId.includes("/vendor/docx-editor/packages/i18n/");
  const isVendorAgents = normalizedId.includes("/vendor/docx-editor/packages/agents/");

  if (isVendorDocxTemplate) return "format-docx-template";
  if (isInstalledDocxTemplate) return "format-docx-template";
  if (isVendorReact) return "format-docx-eigenpal-react";
  if (isVendorCore) return "format-docx-eigenpal-core";
  if (isVendorI18n) return "format-docx-eigenpal-i18n";
  if (isVendorAgents) return "format-docx-eigenpal-agents";

  if (!normalizedId.includes("node_modules")) return undefined;

  // App shell essentials. Keep React and Tauri IPC separate from document-format payloads.
  if (normalizedId.includes("/react/") || normalizedId.includes("/react-dom/") || normalizedId.includes("/scheduler/")) return "vendor-react";
  if (normalizedId.includes("/@tauri-apps/")) return "vendor-tauri";

  // Format-specific islands. These are loaded only when their corresponding viewer opens.
  if (normalizedId.includes("/@eigenpal/docx-editor-react/")) return "format-docx-eigenpal-react";
  if (normalizedId.includes("/@eigenpal/docx-editor-core/")) return "format-docx-eigenpal-core";
  if (normalizedId.includes("/@eigenpal/docx-editor-i18n/")) return "format-docx-eigenpal-i18n";
  if (normalizedId.includes("/@eigenpal/docx-editor-agents/")) return "format-docx-eigenpal-agents";
  if (normalizedId.includes("/docxtemplater/") || normalizedId.includes("/pizzip/")) return "format-docx-template";
  if (normalizedId.includes("/prosemirror-")) return "format-docx-prosemirror";
  if (normalizedId.includes("/pdfjs-dist/")) return "format-pdf";
  if (normalizedId.includes("/fabric/") || normalizedId.includes("/react-image-crop/")) return "format-image";

  // Markdown preview stack. Do not force Shiki/Mermaid into one manual chunk: both libraries use
  // their own dynamic imports for languages/diagram modules, and grouping them regresses into giant
  // payloads. Let Rollup preserve those internal splits.
  if (normalizedId.includes("/katex/")) return "format-md-katex";
  if (
    normalizedId.includes("/unified/") ||
    normalizedId.includes("/remark-") ||
    normalizedId.includes("/mdast-util-") ||
    normalizedId.includes("/micromark") ||
    normalizedId.includes("/unist-util-") ||
    normalizedId.includes("/github-slugger/")
  ) {
    return "format-md-parser";
  }

  if (normalizedId.includes("/dompurify/")) return "format-html-sanitize";

  // MDX runtime — lazy so .md never pays for it. Keep the contained-module transpiler in the same
  // island so opening .mdx fetches one coherent preview/compiler payload.
  if (
    normalizedId.includes("/@mdx-js/") ||
    normalizedId.includes("/estree-util-") ||
    normalizedId.includes("/micromark-extension-mdx/") ||
    normalizedId.includes("/sucrase/")
  ) {
    return "format-mdx";
  }

  return undefined;
}

export default defineConfig({
  plugins: [tailwindcss(), react(), pdfjsWasmAssets()],
  define: { __APP_VERSION__: JSON.stringify(packageJson.version), __BUILD_ID__: JSON.stringify(buildId()) },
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
  },
  optimizeDeps: browserQaMode
    ? {
        // Browser QA asserts page behavior, so server startup must be deterministic. noDiscovery
        // with an empty include disables dev dependency optimization; the full dogfood prewarm list
        // can crawl format islands long enough that audit-runtime sees only the loading spinner.
        include: [],
        exclude: optimizeDepsExclude,
        noDiscovery: true,
      }
    : {
    // Pre-bundle EVERY heavy per-format dependency at startup. Otherwise Vite discovers them the
    // first time a format is opened (docx→eigenpal, pdf→pdfjs-dist, image→fabric/crop, md→mermaid/katex/shiki, txt→
    // marked/turndown), re-optimizes mid-session, and force-reloads the page — the "stuck on
    // loading then restarts" bug. Dev-only (the built app has no dev server), but fixes dogfooding.
    include: optimizeDepsInclude,
    // Unused sibling packages in the vendored fork; excluding them stops Vite's dep scanner
    // from failing to resolve their entry points.
    exclude: optimizeDepsExclude,
  },
  test: {
    include: ["src/**/*.{test,spec}.{ts,tsx}", "functions/**/*.{test,spec}.{ts,tsx}", "scripts/**/*.{test,spec}.mjs"],
    // The vendored @eigenpal fork (vendor/) ships its own Bun-based tests (`bun:test`) — they must
    // not be collected by ViewRight's vitest run, or every one fails on the unknown import.
    exclude: [...configDefaults.exclude, "vendor/**", ".cache/**", "artifacts/**", "dist/**"],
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
    rollupOptions: {
      output: {
        manualChunks: packageChunk,
      },
    },
  },
});
