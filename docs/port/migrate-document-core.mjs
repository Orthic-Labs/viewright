// Dry-run (default) or apply the swap of ViewRight's src/ copies for @rightkit/document-core and
// @rightkit/docx-editor. Usage: node docs/port/migrate-document-core.mjs <document-core-modules.txt> [--apply]
// Dry-run writes nothing. The module list is the published package's dist/*.js paths without extension.
import fs from "node:fs";
import path from "node:path";

const listFile = process.argv[2];
const apply = process.argv.includes("--apply");
const src = path.resolve("src");
const KEEP = new Set(["state/diagnostics"]); // app-owned config; stays local (RightKit cloud agent ruling)
const DOCX = ["DocxPane", "blankDocx", "docxBudget", "docxFallback", "docxFind", "docxPrint", "docxToMarkdown", "eigenpalReact", "eigenpalTheme", "menuApi", "toolbarIcons", "useDocxCommandBridge"];
const RENAME = { "documents/docx/ViewRightDocxToolbar": "documents/docx/HostDocxToolbar" };

const coreMods = fs.readFileSync(listFile, "utf8").split(/\r?\n/).filter(Boolean)
  .filter((m) => !["index", "appName", "documents/mdx/mdxRuntimeScript", "shared/documentFormatsTsv"].includes(m))
  .filter((m) => !m.startsWith("documents/docx/") && !KEEP.has(m));
const target = new Map(); // app module (no ext, relative to src) -> package specifier
for (const m of coreMods) if (exists(m)) target.set(m, `@rightkit/document-core/${m}`);
for (const m of DOCX) if (exists(`documents/docx/${m}`)) target.set(`documents/docx/${m}`, `@rightkit/docx-editor/documents/docx/${m}`);
for (const [from, to] of Object.entries(RENAME)) if (exists(from)) target.set(from, `@rightkit/docx-editor/${to}`);

function exists(m) { return fs.existsSync(path.join(src, m + ".ts")) || fs.existsSync(path.join(src, m + ".tsx")); }
function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = walk(src);
const deleted = new Set();
for (const m of target.keys()) for (const ext of [".ts", ".tsx"]) { const p = path.join(src, m + ext); if (fs.existsSync(p)) deleted.add(p); }
const tests = files.filter((f) => /\.test\.tsx?$/.test(f) && deleted.has(f.replace(/\.test(\.tsx?)$/, "$1")));
const unresolved = [];
let rewrites = 0;
const RE = /(from\s+|import\s*\(\s*|import\s+|typeof import\(\s*)(["'])(\.{1,2}\/[^"']*)\2/g;
for (const f of files) {
  if (deleted.has(f) || tests.includes(f)) continue;
  const before = fs.readFileSync(f, "utf8");
  const after = before.replace(RE, (whole, pre, q, spec) => {
    const abs = path.resolve(path.dirname(f), spec.replace(/\.js$/, ""));
    const rel = path.relative(src, abs).split(path.sep).join("/");
    const t = target.get(rel);
    if (!t) return whole;
    rewrites++;
    return `${pre}${q}${t}${q}`;
  });
  if (after !== before) { if (apply) fs.writeFileSync(f, after); }
}
// Remaining relative imports of deleted modules that the regexp could not rewrite (e.g. vi.mock paths, jest.requireActual).
for (const f of files) {
  if (deleted.has(f) || tests.includes(f)) continue;
  const text = fs.readFileSync(f, "utf8");
  for (const m of target.keys()) {
    const base = path.basename(m);
    if (new RegExp(`["']\\.{1,2}/[^"']*${base}(\\.js)?["']`).test(text) && !apply) unresolved.push(`${path.relative(src, f)} -> ${m}`);
  }
}
if (apply) for (const f of [...deleted, ...tests]) fs.rmSync(f);
console.log(JSON.stringify({ apply, deleteModules: deleted.size, deleteTests: tests.length, importRewrites: rewrites, unresolvedMentions: unresolved.slice(0, 40), unresolvedCount: unresolved.length }, null, 2));

// ---- Extras (RightKit cloud agent rulings 7a-7c, 2026-11-03). Printed in dry-run, written with --apply. ----
const extras = [];
const rd = (f) => fs.readFileSync(f, "utf8");
const wr = (f, t) => { if (apply) fs.writeFileSync(f, t); };
// Exact pins of published versions.
{
  const pkg = JSON.parse(rd("package.json"));
  const want = { "@rightkit/document-core": "0.1.0", "@rightkit/docx-editor": "0.1.0" };
  const missing = Object.entries(want).filter(([k]) => pkg.dependencies[k] !== want[k]);
  extras.push(`package.json dependencies: add ${missing.map(([k, v]) => `${k}@${v}`).join(", ") || "(already present)"}`);
  if (missing.length) { for (const [k, v] of missing) pkg.dependencies[k] = v; pkg.dependencies = Object.fromEntries(Object.entries(pkg.dependencies).sort(([a], [b]) => a.localeCompare(b))); wr("package.json", JSON.stringify(pkg, null, 2) + "\n"); }
  const ws = rd("pnpm-workspace.yaml");
  extras.push(`7c override "@eigenpal/docx-editor-react" -> vendored copy: ${ws.includes('"@eigenpal/docx-editor-react": "file:./vendor/docx-editor/packages/react"') ? "already present, keep" : "MISSING, add"}`);
}
// 7a: alias the package's diagnostics module to the app's single file, and map the browser-QA variable.
{
  let v = rd("vite.config.ts");
  const alias = `      "@rightkit/document-core/state/diagnostics": fileURLToPath(new URL("./src/state/diagnostics.ts", import.meta.url)),
`;
  const define = `  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    "import.meta.env.VITE_RIGHTKIT_BROWSER_QA": JSON.stringify(process.env.VITE_VIEWRIGHT_BROWSER_QA ?? ""),
  },`;
  const hasAlias = v.includes("@rightkit/document-core/state/diagnostics");
  extras.push(`vite.config.ts: ${hasAlias ? "diagnostics alias present" : "add diagnostics alias (7a) + VITE_RIGHTKIT_BROWSER_QA define from VITE_VIEWRIGHT_BROWSER_QA"} (vite.config.ts already imports fileURLToPath, line 3)`);
  if (!hasAlias) {
    v = v.replace("      stream: BROWSER_STREAM_SHIM,\n", `      stream: BROWSER_STREAM_SHIM,
${alias}`).replace("  define: { __APP_VERSION__: JSON.stringify(packageJson.version) },", define);
    wr("vite.config.ts", v);
  }
}
// Five renames confirmed by the RightKit cloud agent (7b).
{
  const renames = [["viewrightIsPreferred", "hostIsPreferred"], ["isViewRightAppOrigin", "isHostAppOrigin"], ["parseViewRightError", "parseHostError"], ["ViewRightError", "HostError"], ["ViewRightDocxToolbar", "HostDocxToolbar"]];
  const hits = {};
  for (const f of walk(src)) {
    if (deleted.has(f) || tests.includes(f)) continue;
    let t = rd(f); const o = t;
    for (const [a, b] of renames) { const n = (t.match(new RegExp(a, "g")) || []).length; if (n) { hits[a] = (hits[a] || 0) + n; t = t.replace(new RegExp(a, "g"), b); } }
    if (t !== o) wr(f, t);
  }
  extras.push(`renames (occurrences in kept files): ${JSON.stringify(hits)}`);
}
// Startup config: product name and pdf.js worker, in main.tsx.
{
  const m = rd("src/main.tsx");
  const has = m.includes("setHostAppName");
  extras.push(`src/main.tsx: ${has ? "startup config present" : "add setHostAppName('ViewRight') + configurePdfJs({workerSrc}) before render"}`);
  if (!has) wr("src/main.tsx", m.replace('import "./styles/index.css";', 'import "./styles/index.css";\nimport { setHostAppName } from "@rightkit/document-core/appName";\nimport { configurePdfJs } from "@rightkit/pdf-ui";\nimport pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";\n\nsetHostAppName("ViewRight");\nconfigurePdfJs({ workerSrc: pdfWorkerUrl });'));
}
console.log(extras.map((e) => "- " + e).join("\n"));
