#!/usr/bin/env node
/**
 * Markdown engine ownership guard (issue #277).
 *
 * Only the sanctioned Markdown modules may import a Markdown parser or serializer engine
 * (unified, remark-*, rehype-*, mdast-util-*, micromark*, markdown-it, marked, @lezer/markdown,
 * @codemirror/lang-markdown). Every other module must reach Markdown through the core/parse/export
 * entry points, so a second parser cannot quietly fork the document model.
 *
 * Rules:
 * - A static import, re-export, dynamic import(), or require() of an engine package outside the
 *   allow-list fails.
 * - An allow-listed file may import only the engine packages recorded for it. Adding a new engine
 *   import to an allow-listed file fails.
 * - An allow-list entry whose file no longer imports the recorded engines fails (stale entry), so
 *   the list stays an exact ledger.
 * - `import type` lines are type-only and ignored; they cannot run a parser.
 *
 * Usage: node scripts/check-markdown-engine-ownership.mjs
 */

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { extname, join, relative } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const SCAN_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".js", ".jsx", ".mjs", ".cjs"]);

// Engine packages that parse or serialize Markdown (or a Markdown-family syntax).
const ENGINE_SPEC =
  /^(unified|remark(-[\w.-]+)?|rehype(-[\w.-]+)?|mdast-util-[\w.-]+|micromark(-[\w.-]+)?|markdown-it(-[\w.-]+)?|marked|@lezer\/markdown|@codemirror\/lang-markdown)$/;

/**
 * The allow-list. Each entry names the one reason a file may own an engine import.
 * Keys are repo-relative POSIX paths; values are the exact engine packages permitted there.
 */
const ALLOWED = new Map([
  [
    // Canonical Markdown parser: parseToTree / parseMarkdown. The single authority for Markdown
    // source -> mdast.
    "src/documents/markdown/parseMarkdown.ts",
    {
      reason: "canonical Markdown parser (source -> mdast)",
      specs: [
        "unified",
        "remark-frontmatter",
        "remark-gfm",
        "remark-math",
        "remark-parse",
        "remark-smartypants",
      ],
    },
  ],
  [
    // HTML export serializer. Builds its own processor for standalone HTML output. Existing
    // second processor, recorded as tracked debt: new serializer work must route through the
    // core/export pipeline instead of extending this list.
    "src/documents/markdown/exportMarkdown.ts",
    {
      reason: "HTML export serializer (existing second processor; tracked debt)",
      specs: [
        "rehype-stringify",
        "remark-frontmatter",
        "remark-gfm",
        "remark-math",
        "remark-parse",
        "remark-rehype",
        "remark-smartypants",
        "unified",
      ],
    },
  ],
  [
    // MDX is a separate format with its own compiler; it is not the Markdown document authority.
    "src/documents/mdx/mdxCompiler.ts",
    {
      reason: "MDX format compiler (separate format, not Markdown document authority)",
      specs: ["remark-frontmatter", "remark-gfm", "remark-math"],
    },
  ],
  [
    // Plain-text source view uses the CodeMirror Markdown language only for syntax highlighting.
    // It is loaded dynamically and never parses or serializes a Markdown document.
    "src/documents/txt/sourceExtensions.ts",
    {
      reason: "TXT source-view syntax highlighting (dynamic, not a document parser)",
      specs: ["@codemirror/lang-markdown"],
    },
  ],
]);

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (SCAN_EXTENSIONS.has(extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** Returns every module specifier a file loads at runtime (type-only imports excluded). */
function runtimeSpecs(text) {
  const code = stripComments(text);
  const specs = new Set();
  // import/export ... from "x"   (group 2 is set for `import type` / `export type`; skip those)
  for (const m of code.matchAll(/\b(import|export)\s+(type\s+)?([^'"`;]*?)\bfrom\s*(['"])([^'"\n]+)\4/g)) {
    if (m[2]) continue;
    specs.add(m[5]);
  }
  // side-effect import "x"
  for (const m of code.matchAll(/\bimport\s+(['"])([^'"\n]+)\1/g)) specs.add(m[2]);
  // import("x") and require("x")
  for (const m of code.matchAll(/\b(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g)) specs.add(m[2]);
  return [...specs];
}

const failures = [];
const engineImportersSeen = new Map();

for (const file of walk(SRC)) {
  const rel = relative(ROOT, file).split("\\").join("/");
  const engines = runtimeSpecs(readFileSync(file, "utf8")).filter((s) => ENGINE_SPEC.test(s));
  if (engines.length === 0) continue;
  engineImportersSeen.set(rel, engines.sort());
}

for (const [rel, engines] of engineImportersSeen) {
  const entry = ALLOWED.get(rel);
  if (!entry) {
    failures.push(
      `${rel} imports Markdown engine(s) ${engines.join(", ")} outside the Markdown core/parse/export authority; route through src/documents/markdown parseToTree/core instead`,
    );
    continue;
  }
  const allowed = new Set(entry.specs);
  for (const spec of engines) {
    if (!allowed.has(spec)) {
      failures.push(`${rel} imports ${spec}, which is not in its allow-list entry (${entry.reason})`);
    }
  }
}

for (const [rel, entry] of ALLOWED) {
  if (!existsSync(join(ROOT, rel))) {
    failures.push(`allow-list entry ${rel} points at a missing file; remove or update the entry`);
    continue;
  }
  const found = new Set(engineImportersSeen.get(rel) ?? []);
  for (const spec of entry.specs) {
    if (!found.has(spec)) {
      failures.push(`stale allow-list entry: ${rel} no longer imports ${spec}; remove it from the ledger`);
    }
  }
}

if (failures.length > 0) {
  console.error(`markdown engine ownership guard failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const allowedCount = [...ALLOWED.values()].reduce((n, e) => n + e.specs.length, 0);
console.log(
  `markdown engine ownership guard passed (${engineImportersSeen.size} allow-listed importers, ${allowedCount} engine specifiers).`,
);
