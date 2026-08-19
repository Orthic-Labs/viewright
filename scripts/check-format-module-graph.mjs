#!/usr/bin/env node
/**
 * Format isolation guard.
 *
 * Asserts, over the REAL Rollup module graph, that opening one format does not statically pull
 * another format's engine. Chunk-name checks (`format-*`) cannot do this: `packageChunk()` returns
 * undefined for ordinary first-party modules, Rollup auto-names their chunks, and a leak lands
 * somewhere no name-based rule inspects.
 *
 * Reads dist/format-module-graph.json (emitted by scripts/lib/formatModuleGraphPlugin.mjs during
 * `vite build`), walks each rule's entry chunk through STATIC imports only — dynamic imports are
 * the lazy boundary and are deliberately not followed — and fails on any forbidden module in the
 * closure.
 *
 * Contract: docs/format-architecture/01-PERFORMANCE-AND-RESOURCE-CONTRACT.md R2.
 *
 * Usage: node scripts/check-format-module-graph.mjs [--json]
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const GRAPH_PATH = join(ROOT, "dist", "format-module-graph.json");
const asJson = process.argv.includes("--json");

/**
 * Each rule names an entry chunk by a module it must contain, then forbids modules in that
 * chunk's static closure. Baselines record KNOWN CURRENT LEAKS so the guard is green on main and
 * turns red the moment a leak is re-introduced after a ticket removes it.
 *
 * When a ticket fixes a leak, delete the matching baseline entry in the same commit. Never add a
 * new baseline to make a failing build pass — that is the one edit this guard exists to prevent.
 */
const RULES = [
  {
    id: "txt-no-markdown-engine",
    entryContains: "src/documents/txt/TxtEditor.tsx",
    forbidden: [
      { pattern: /^src\/documents\/markdown\//, label: "Markdown first-party modules" },
      { pattern: /node_modules\/@lezer\/markdown\//, label: "@lezer/markdown" },
      { pattern: /node_modules\/@codemirror\/lang-markdown\//, label: "@codemirror/lang-markdown" },
      { pattern: /node_modules\/@codemirror\/lang-html\//, label: "@codemirror/lang-html" },
      { pattern: /node_modules\/(unified|remark-|mdast-util-|micromark)/, label: "Markdown parser stack" },
    ],
    // Known leaks, owned by VR-P0-2. Delete a group the moment its ticket lands; the guard
    // fails on a group that matches nothing, so a fix cannot silently leave dead baseline behind.
    baseline: [
      { pattern: /^node_modules\/@lezer\/markdown\//, ticket: "VR-P0-2" },
      { pattern: /^node_modules\/@codemirror\/lang-(markdown|html)\//, ticket: "VR-P0-2" },
      { pattern: /^node_modules\/(unified|remark-|mdast-util-|micromark)/, ticket: "VR-P0-2" },
      { pattern: /^src\/documents\/markdown\//, ticket: "VR-P0-2" },
    ],
  },
  {
    id: "shell-no-format-engines",
    entry: "isEntry",
    forbidden: [
      { pattern: /node_modules\/pdfjs-dist\//, label: "pdf.js" },
      { pattern: /node_modules\/fabric\//, label: "Fabric" },
      { pattern: /node_modules\/@eigenpal\//, label: "EigenPal DOCX" },
      { pattern: /node_modules\/prosemirror-/, label: "ProseMirror" },
      { pattern: /node_modules\/katex\//, label: "KaTeX" },
      { pattern: /node_modules\/(unified|remark-|micromark)/, label: "Markdown parser stack" },
      { pattern: /node_modules\/@mdx-js\//, label: "MDX" },
    ],
    // Cold launch currently pays for BOTH the 956kB EigenPal core and pdf.js: the entry chunk
    // carries hard `import ... from "./format-docx-eigenpal-core"` and `"./format-pdf"` edges.
    // These are NOT accepted — they are two open tickets, recorded so the guard can enforce
    // "no NEW engine in the shell" today instead of waiting for the fixes.
    baseline: [
      { pattern: /^node_modules\/@eigenpal\//, ticket: "VR-P0-1a (shared helper hosted in DOCX chunk)" },
      { pattern: /^node_modules\/pdfjs-dist\//, ticket: "VR-P0-1b (documentPrinting static pdf.js)" },
      { pattern: /^node_modules\/prosemirror-/, ticket: "VR-P0-1a" },
    ],
  },
];

function loadGraph() {
  if (!existsSync(GRAPH_PATH)) {
    console.error(
      `Module graph not found at dist/format-module-graph.json.\nRun \`pnpm exec vite build\` first — the graph is emitted during the production build.`,
    );
    process.exit(2);
  }
  return JSON.parse(readFileSync(GRAPH_PATH, "utf8")).chunks;
}

/** Static-import closure. Dynamic imports are the lazy boundary and are NOT followed. */
function staticClosure(chunks, startFileNames) {
  const seen = new Set();
  const queue = [...startFileNames];
  while (queue.length) {
    const fileName = queue.shift();
    if (seen.has(fileName)) continue;
    seen.add(fileName);
    for (const next of chunks[fileName]?.imports ?? []) if (!seen.has(next)) queue.push(next);
  }
  return seen;
}

function entryChunksFor(chunks, rule) {
  if (rule.entry === "isEntry")
    return Object.entries(chunks)
      .filter(([, chunk]) => chunk.isEntry)
      .map(([fileName]) => fileName);
  return Object.entries(chunks)
    .filter(([, chunk]) => chunk.modules.some((m) => m.endsWith(rule.entryContains)))
    .map(([fileName]) => fileName);
}

const chunks = loadGraph();
const failures = [];
const report = [];

for (const rule of RULES) {
  const entries = entryChunksFor(chunks, rule);
  if (entries.length === 0) {
    failures.push(`${rule.id}: no entry chunk found (looked for ${rule.entryContains ?? "isEntry"})`);
    continue;
  }

  const closure = staticClosure(chunks, entries);
  const reachable = new Set();
  for (const fileName of closure) for (const m of chunks[fileName].modules) reachable.add(m);

  const violations = [];
  const baselineHits = new Map(rule.baseline.map((group) => [group, 0]));
  for (const module of [...reachable].sort()) {
    const hit = rule.forbidden.find((f) => f.pattern.test(module));
    if (!hit) continue;
    const group = rule.baseline.find((b) => b.pattern.test(module));
    if (group) baselineHits.set(group, baselineHits.get(group) + 1);
    else violations.push(`${module}  (${hit.label})`);
  }

  const stillBaselined = [...baselineHits]
    .filter(([, count]) => count > 0)
    .map(([group, count]) => `${group.pattern} — ${count} modules [${group.ticket}]`);
  const staleBaseline = [...baselineHits]
    .filter(([, count]) => count === 0)
    .map(([group]) => `${group.pattern} [${group.ticket}]`);
  report.push({
    rule: rule.id,
    entryChunks: entries,
    chunksInClosure: closure.size,
    violations,
    baselineRemaining: stillBaselined,
    staleBaseline,
  });

  for (const violation of violations)
    failures.push(`${rule.id}: forbidden module reachable — ${violation}`);
  // A stale baseline means the leak is gone: the entry must be deleted so the guard starts
  // enforcing it. This is what stops a fixed ticket from silently regressing later.
  for (const stale of staleBaseline)
    failures.push(
      `${rule.id}: baseline group matches nothing — the leak is fixed, delete it from RULES: ${stale}`,
    );
}

if (asJson) {
  console.log(JSON.stringify({ ok: failures.length === 0, failures, report }, null, 2));
} else {
  for (const entry of report) {
    console.log(`${entry.rule}: ${entry.chunksInClosure} chunks in static closure`);
    if (entry.baselineRemaining.length)
      console.log(
        `  known leaks still present (${entry.baselineRemaining.length}):\n${entry.baselineRemaining.map((m) => `    - ${m}`).join("\n")}`,
      );
    if (!entry.violations.length && !entry.staleBaseline.length) console.log("  no new violations");
  }
}

if (failures.length) {
  console.error(`\nFormat module graph guard FAILED:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("\nFormat module graph guard passed.");
