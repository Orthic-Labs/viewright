#!/usr/bin/env node
// Fast guardrail for the high-value regression tests added during audit/remediation.
// This does not replace Vitest; it catches accidental deletion, `.only`, or `.skip`
// before a green-but-weakened suite can be mistaken for proof.

import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { extname, join, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { minimalPng } from "./png-fixture.mjs";
import { expectedScripts, requiredGuards } from "./check-regression-guard-cases.mjs";
import {
  forbiddenFileSnippets,
  requiredFileSnippets,
  requiredVitestConfigSnippets,
} from "./check-regression-guard-snippets.mjs";

const ROOT = process.cwd();
const TEST_ROOTS = ["src", "functions", "scripts"];
const TEST_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
const TEST_FILE_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const COLLECTED_TEST_RE =
  /^(?:src|functions)[\\/].*\.(?:test|spec)\.(?:ts|tsx)$|^scripts[\\/].*\.(?:test|spec)\.mjs$/;
const IGNORED_DIRS = new Set([
  ".agent",
  ".audit",
  ".cache",
  ".commandcode",
  ".git",
  ".gstack",
  ".right-release",
  "artifacts",
  ".codex-tmp",
  ".muse",
  ".codex",
  ".tmp",
  "dist",
  "node_modules",
  "release-artifacts",
  "target",
  "vendor",
]);
const DISABLED_OR_FOCUSED_RE =
  /\b(?:describe|it|test)\b(?:\s*\.\s*(?!skip\b|only\b|todo\b)[\w$]+(?:\s*\([^;]*?\))?)*\s*\.\s*(?:skip|only|todo)\b/s;

function disabledOrFocusedMarker(text) {
  return text.match(DISABLED_OR_FOCUSED_RE)?.[0] ?? null;
}

if (process.argv[2] === "--scan-markers") {
  const fixture = process.argv[3];
  if (!fixture || !existsSync(fixture)) {
    console.error("--scan-markers requires an existing fixture file");
    process.exit(2);
  }
  const marker = disabledOrFocusedMarker(readFileSync(fixture, "utf8"));
  console.log(JSON.stringify({ mode: "scan-markers", status: marker ? "FAIL" : "PASS", marker }));
  process.exit(marker ? 1 : 0);
}

const failures = [];

function commandSucceeds(args) {
  try {
    execFileSync(process.execPath, args, { cwd: ROOT, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const pngAssertTmp = mkdtempSync(join(tmpdir(), "viewright-qa-png-"));
try {
  const validPng = join(pngAssertTmp, "valid.png");
  const invalidPng = join(pngAssertTmp, "invalid.png");
  writeFileSync(validPng, minimalPng(640, 360));
  writeFileSync(invalidPng, Buffer.from("not a png"));

  const assertPngScript = join(ROOT, "scripts/qa-assert-png.mjs");
  if (!commandSucceeds([assertPngScript, validPng, "640", "360"])) {
    failures.push("qa-assert-png self-test failed: valid PNG/dimensions were rejected");
  }
  if (commandSucceeds([assertPngScript, invalidPng, "640", "360"])) {
    failures.push("qa-assert-png self-test failed: invalid PNG signature was accepted");
  }
  if (commandSucceeds([assertPngScript, validPng, "641", "360"])) {
    failures.push("qa-assert-png self-test failed: wrong PNG dimensions were accepted");
  }

  const browserShotScript = join(ROOT, "scripts/qa-browser-shot.mjs");
  const browserShotOut = join(pngAssertTmp, "browser-shot.png");
  const browserShotArgs = (mode, out = browserShotOut) => [
    browserShotScript,
    "--self-test-mode",
    mode,
    "--out",
    out,
    "--width",
    "640",
    "--height",
    "360",
    "--log-dir",
    pngAssertTmp,
    "--port",
    `self-${mode}`,
  ];
  if (!commandSucceeds(browserShotArgs("success"))) {
    failures.push("qa-browser-shot self-test failed: synthetic success capture was rejected");
  }
  if (commandSucceeds(browserShotArgs("missing", join(pngAssertTmp, "missing.png")))) {
    failures.push("qa-browser-shot self-test failed: missing screenshot was accepted");
  }
  if (commandSucceeds(browserShotArgs("bad-png", join(pngAssertTmp, "bad-browser-shot.png")))) {
    failures.push("qa-browser-shot self-test failed: invalid PNG screenshot was accepted");
  }
  if (commandSucceeds(browserShotArgs("timeout", join(pngAssertTmp, "timeout.png")))) {
    failures.push("qa-browser-shot self-test failed: browser timeout was accepted");
  }
  if (commandSucceeds(browserShotArgs("exit", join(pngAssertTmp, "exit.png")))) {
    failures.push("qa-browser-shot self-test failed: non-zero browser exit was accepted");
  }
} finally {
  rmSync(pngAssertTmp, { recursive: true, force: true });
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (TEST_EXTS.has(extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

const collectedTestFiles = [];
for (const file of walk(ROOT, [])) {
  const rel = relative(ROOT, file);
  if (!TEST_FILE_RE.test(rel)) continue;
  if (COLLECTED_TEST_RE.test(rel)) {
    collectedTestFiles.push(rel);
    continue;
  }
  failures.push(
    `${rel} looks like a project test but is outside Vitest's collected src/functions .ts/.tsx patterns`,
  );
}

let collectedTestCases = 0;
try {
  const rawOutput = execFileSync(
    process.execPath,
    [
      "--no-experimental-webstorage",
      join(ROOT, "node_modules/vitest/vitest.mjs"),
      "list",
      "--json",
    ],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_OPTIONS: [process.env.NODE_OPTIONS, "--no-experimental-webstorage"]
          .filter(Boolean)
          .join(" "),
      },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  const jsonStart = rawOutput.indexOf("[");
  const output = jsonStart >= 0 ? rawOutput.slice(jsonStart) : rawOutput;
  const listedTests = JSON.parse(output);
  if (!Array.isArray(listedTests)) {
    failures.push("vitest list --json did not return a test array");
  } else {
    collectedTestCases = listedTests.length;
    // Collection must work; arbitrary quantity floors do not prove regression coverage.
    if (collectedTestCases === 0) failures.push("Vitest collected no tests");
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  failures.push(`unable to verify collected Vitest test case count: ${message}`);
}

try {
  execFileSync(
    process.execPath,
    [join(ROOT, "scripts/test-inventory.mjs"), "--check-policy", "--stdout"],
    {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 32 * 1024 * 1024,
    },
  );
} catch (error) {
  const stdout = String(error?.stdout ?? "").trim();
  const stderr = String(error?.stderr ?? "").trim();
  const detail = (stdout || stderr).split(/\r?\n/).slice(0, 4).join(" ");
  failures.push(`test inventory edge-case policy failed${detail ? `: ${detail}` : ""}`);
}

for (const root of TEST_ROOTS) {
  for (const file of walk(join(ROOT, root))) {
    if (!TEST_FILE_RE.test(file)) continue;
    const text = readFileSync(file, "utf8");
    const match = disabledOrFocusedMarker(text);
    if (match)
      failures.push(`${relative(ROOT, file)} contains disabled/focused test marker: ${match}`);
  }
}

const viteConfig = readFileSync(join(ROOT, "vite.config.ts"), "utf8");
for (const snippet of requiredVitestConfigSnippets) {
  if (!viteConfig.includes(snippet)) {
    failures.push(`vite.config.ts no longer contains required Vitest config snippet: ${snippet}`);
  }
}

for (const { file, snippets } of requiredFileSnippets) {
  const full = join(ROOT, file);
  if (!existsSync(full) || !statSync(full).isFile()) {
    failures.push(`missing required guard file: ${file}`);
    continue;
  }
  const text = readFileSync(full, "utf8");
  for (const snippet of snippets) {
    if (!text.includes(snippet)) {
      failures.push(`${file} no longer contains required guard snippet: ${snippet}`);
    }
  }
}

for (const { file, snippets } of forbiddenFileSnippets) {
  const full = join(ROOT, file);
  if (!existsSync(full) || !statSync(full).isFile()) continue;
  const text = readFileSync(full, "utf8");
  for (const snippet of snippets) {
    if (text.includes(snippet)) {
      failures.push(`${file} must not contain stale machine-specific QA path: ${snippet}`);
    }
  }
}

const packageJson = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
for (const [name, expected] of Object.entries(expectedScripts)) {
  if (packageJson.scripts?.[name] !== expected) {
    failures.push(`package.json script "${name}" must remain the canonical gate: ${expected}`);
  }
}

const defaultCapability = JSON.parse(
  readFileSync(join(ROOT, "src-tauri/capabilities/default.json"), "utf8"),
);
const printPreviewCapability = JSON.parse(
  readFileSync(join(ROOT, "src-tauri/capabilities/print-preview.json"), "utf8"),
);
if (defaultCapability.windows?.includes("print-preview")) {
  failures.push("print-preview must not inherit main-window capabilities");
}
for (const permission of [
  "core:window:allow-show",
  "core:window:allow-set-focus",
  "core:window:allow-close",
  "core:webview:allow-print",
]) {
  if (!printPreviewCapability.permissions?.includes(permission)) {
    failures.push(`print-preview capability must grant ${permission}`);
  }
}
const printPreviewPermissionIds = printPreviewCapability.permissions?.map((permission) =>
  typeof permission === "string" ? permission : permission.identifier,
);
for (const permission of ["updater:default", "process:allow-restart", "http:default"]) {
  if (printPreviewPermissionIds?.includes(permission)) {
    failures.push(`print-preview capability must not grant ${permission}`);
  }
}

const qaShotWrapper = readFileSync(join(ROOT, "scripts/qa-shot.mjs"), "utf8");
const qaShotArgsIndex = qaShotWrapper.indexOf("const args = process.argv.slice(2);");
const qaShotWindowsDispatchIndex = qaShotWrapper.indexOf('if (process.platform === "win32"');
const qaShotSharedLookupIndex = qaShotWrapper.indexOf(
  'const shared = resolveSharedQaScript("qa-shot.mjs");',
);
if (
  qaShotArgsIndex < 0 ||
  qaShotWindowsDispatchIndex < 0 ||
  qaShotSharedLookupIndex < 0 ||
  !(
    qaShotArgsIndex < qaShotWindowsDispatchIndex &&
    qaShotWindowsDispatchIndex < qaShotSharedLookupIndex
  )
) {
  failures.push(
    "scripts/qa-shot.mjs must dispatch Windows screenshot capture before resolving the shared QA skill path",
  );
}

try {
  execFileSync(process.execPath, [join(ROOT, "scripts/check-filetype-icons.mjs")], {
    cwd: ROOT,
    stdio: "inherit",
  });
} catch {
  failures.push("file-type icon packaging guard failed");
}

try {
  execFileSync(process.execPath, [join(ROOT, "scripts/check-brand-contract.mjs")], {
    cwd: ROOT,
    stdio: "inherit",
  });
} catch {
  failures.push("ViewRight brand contract guard failed");
}

try {
  execFileSync(process.execPath, [join(ROOT, "scripts/check-legal-contracts.mjs"), "--json"], {
    cwd: ROOT,
    stdio: "inherit",
  });
} catch {
  failures.push("legal contract CLI guard failed");
}

for (const [script, label] of [
  ["check-release-truth.mjs", "release truth"],
  ["qa-functions-consolidation.mjs", "functions HTTP workflow"],
]) {
  try {
    execFileSync(process.execPath, [join(ROOT, "scripts", script)], {
      cwd: ROOT,
      stdio: "inherit",
    });
  } catch {
    failures.push(`${label} executable guard failed`);
  }
}

// R5 — lock the sole-funnel invariant: writeEditsLive (the keystroke path that deliberately does NOT
// re-render App) may be CALLED only from onTxtChange in useDocumentCreation.ts. A second high-frequency
// caller would silently re-couple App to typing — the exact regression this refactor removed.
{
  const KEYSTROKE_FILE = "src/app/useDocumentCreation.ts";
  const callSites = [];
  for (const file of walk(join(ROOT, "src"))) {
    const rel = relative(ROOT, file).replace(/\\/g, "/");
    if (TEST_FILE_RE.test(rel)) continue;
    if (rel === "src/app/useDocumentTabs.ts") continue; // definition + return, not a call site
    if (/writeEditsLive\(/.test(readFileSync(file, "utf8"))) callSites.push(rel);
  }
  if (callSites.length !== 1 || callSites[0] !== KEYSTROKE_FILE) {
    failures.push(
      `writeEditsLive must be called only from onTxtChange in ${KEYSTROKE_FILE}; found call sites: ${callSites.join(", ") || "none"}`,
    );
  }
  const keystrokeSource = readFileSync(join(ROOT, KEYSTROKE_FILE), "utf8");
  const liveCalls = (keystrokeSource.match(/writeEditsLive\(path, text\)/g) ?? []).length;
  if (liveCalls !== 1) {
    failures.push(
      `expected exactly one writeEditsLive(path, text) keystroke call in ${KEYSTROKE_FILE}; found ${liveCalls}`,
    );
  }
}

for (const guard of requiredGuards) {
  const full = join(ROOT, guard.file);
  if (!existsSync(full) || !statSync(full).isFile()) {
    failures.push(`missing regression guard file: ${guard.file}`);
    continue;
  }
  const text = readFileSync(full, "utf8");
  if (!text.includes(guard.text)) {
    failures.push(`missing regression guard "${guard.text}" in ${guard.file}`);
  }
}

if (failures.length > 0) {
  console.error(`regression guard check failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  `regression guard check passed (${requiredGuards.length} named guards, ${collectedTestFiles.length} collected test files, ${collectedTestCases} collected test cases, no skip/only/todo markers).`,
);
