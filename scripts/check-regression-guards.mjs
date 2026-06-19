#!/usr/bin/env node
// Fast guardrail for the high-value regression tests added during audit/remediation.
// This does not replace Vitest; it catches accidental deletion, `.only`, or `.skip`
// before a green-but-weakened suite can be mistaken for proof.

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { minimalPng } from "./png-fixture.mjs";

const ROOT = process.cwd();
const TEST_ROOTS = ["src", "functions"];
const TEST_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
const TEST_FILE_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const COLLECTED_TEST_RE = /^(?:src|functions)[\\/].*\.(?:test|spec)\.(?:ts|tsx)$/;
const MIN_COLLECTED_TEST_FILES = 65;
const MIN_COLLECTED_TEST_CASES = 395;
const IGNORED_DIRS = new Set([
  ".cache",
  ".commandcode",
  ".git",
  ".gstack",
  "artifacts",
  "dist",
  "node_modules",
  "release-artifacts",
  "target",
  "vendor",
]);
const DISABLED_OR_FOCUSED_RE =
  /\b(?:describe|it|test)\b(?:\s*\.\s*(?!skip\b|only\b|todo\b)[\w$]+(?:\s*\([^;]*?\))?)*\s*\.\s*(?:skip|only|todo)\b/s;

const requiredVitestConfigSnippets = [
  'include: ["src/**/*.{test,spec}.{ts,tsx}", "functions/**/*.{test,spec}.{ts,tsx}"]',
  '"vendor/**"',
  '"dist/**"',
];

const requiredFileSnippets = [
  {
    file: "package.json",
    snippets: [
      '"test": "vitest run --no-file-parallelism --maxWorkers=1"',
      '"verify": "pnpm verify:js && pnpm verify:rust && pnpm audit --prod"',
      '"verify:js": "pnpm exec tsc --noEmit && pnpm test && pnpm verify:guards && pnpm exec vite build && pnpm preflight:site"',
      '"verify:guards": "node scripts/check-regression-guards.mjs"',
      '"verify:installer-evidence": "node scripts/check-installer-evidence.mjs"',
      '"verify:rust": "cargo fmt --manifest-path src-tauri/Cargo.toml --all --check && cargo check --manifest-path src-tauri/Cargo.toml && node scripts/check-rust-regression-guards.mjs && cargo test --manifest-path src-tauri/Cargo.toml && cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings"',
      '"qa:functional": "node scripts/qa-functional.mjs"',
      '"qa:functional:browser": "node scripts/qa-browser-functional.mjs"',
      '"qa:shot": "node scripts/qa-shot.mjs"',
      '"qa:shot:win": "powershell -ExecutionPolicy Bypass -File scripts/qa-shot.ps1"',
    ],
  },
  {
    file: "scripts/check-installer-evidence.mjs",
    snippets: [
      "Current root installer",
      "expected exactly one root *",
      "SHA-256 mismatch",
      "size mismatch",
      "Authenticode mismatch",
      "pwsh",
      "installer evidence check passed",
    ],
  },
  {
    file: "site/preflight.mjs",
    snippets: [
      "stale ReaderRight brand",
      "mojibake/encoding artifact",
      "stale Windows-only release copy",
      "stale macOS distribution blocker",
      "stale Mac signing gate",
      "unverified GitHub latest release download claim",
      "unverified GitHub release availability claim",
      "stale hard-coded README installer hash",
      "stale hard-coded README installed-exe hash",
      "unverified public download availability claim",
      "unverified app download page claim",
      "checkout download-button drift",
      "waitlist link mislabeled as app availability",
      "public CTA mislabeled as app availability",
      "unverified app trial availability claim",
      "unverified public trial CTA",
      "unverified broad platform availability claim",
      "ambiguous Mac availability FAQ claim",
      "stale Windows-only waitlist success copy",
      "unverified get-started availability claim",
      "unverified download-readiness claim",
      "unqualified telemetry claim",
      "over-narrow outbound network claim",
      "missing separator after inline HTML tag",
      "invalid JSON-LD",
      "broken local link",
      "AGENTS.md",
      "CLAUDE.md",
      "preflight self-check failed",
      "checkout confirmation default must stay neutral until Stripe redirect_status=succeeded",
      'status === "succeeded"',
      "MIN_SELF_CHECKS = 35",
      "self-checks, assets, links, JSON-LD",
    ],
  },
  {
    file: ".github/workflows/ci.yml",
    snippets: [
      "run: pnpm verify:js",
      "JS dependency audit (gating)",
      "run: pnpm audit --prod",
      "fail-fast: false",
      "os: [ubuntu-latest, windows-latest, macos-latest]",
      "Rust test inventory guard",
      "run: node scripts/check-rust-regression-guards.mjs",
    ],
  },
  {
    file: ".github/workflows/desktop-installers.yml",
    snippets: [
      "Release verify",
      "run: pnpm verify",
      "run: pnpm build:exe",
      "run: pnpm build:mac:unsigned",
      "run: pnpm build:linux",
      "components: rustfmt, clippy",
      "env.AZURE_TENANT_ID",
      "if-no-files-found: error",
    ],
  },
  {
    file: "scripts/check-rust-regression-guards.mjs",
    snippets: [
      "MIN_RUST_TESTS = 57",
      "IGNORED_TEST_RE",
      '"--list"',
      "no #[ignore] markers",
      "collected Rust tests",
    ],
  },
  {
    file: "functions/_lib/cors.ts",
    snippets: [
      "https://viewright.cc",
      "https://www.viewright.cc",
      "https://tauri.localhost",
      "tauri://localhost",
      "app://localhost",
      "isLoopbackOrigin",
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-ViewRight-App, X-ViewRight-Device",
      "Vary: \"Origin\"",
    ],
  },
  {
    file: "functions/_lib/rateLimit.ts",
    snippets: [
      "crypto.subtle.digest(\"SHA-256\"",
      "rate:${bucket}:${await hashSubject(subject)}",
      "expirationTtl",
      "Cloudflare KV has no atomic increment",
      "server-side validation and idempotency",
      "subject is hashed",
    ],
  },
  {
    file: "functions/api/checkout/intent.ts",
    snippets: [
      "jsonWithCors",
      "noContentWithCors",
      "onRequestOptions",
      "checkout:ip",
      "checkout:email",
      "rate_limited",
      "SELLRIGHT_INTENT_URL",
      "SELLRIGHT_API_KEY",
      "mode: \"reserved\"",
    ],
  },
  {
    file: "functions/_lib/responses.ts",
    snippets: ["corsHeaders", "jsonWithCors", "noContentWithCors", "Response.json"],
  },
  {
    file: "scripts/qa-shot.mjs",
    snippets: [
      "resolveSharedQaScript",
      "runWindowsShot",
      "assertWindowsShotArgs",
      "Unsupported Windows qa:shot argument",
      "Windows qa:shot does not support --start",
      "qa-shot.ps1",
      "qa-shot.mjs",
    ],
  },
  {
    file: "scripts/qa-functional.mjs",
    snippets: [
      "resolveSharedQaScript",
      "qa-functional.mjs",
    ],
  },
  {
    file: "scripts/qa-shared.mjs",
    snippets: [
      "VIEWRIGHT_QA_SKILL_DIR",
      "CODEX_QA_SKILL_DIR",
      "D:\\\\Claude\\\\tools\\\\skills\\\\qa",
      "homedir()",
      "resolveSharedQaScript",
    ],
  },
  {
    file: "scripts/png-fixture.mjs",
    snippets: ["minimalPng", "writeUInt32BE(width", "writeUInt32BE(height"],
  },
  {
    file: "scripts/qa-browser-functional.mjs",
    snippets: [
      "document.querySelector('[data-vr-content-plane]')",
      "lost the curved content frame",
      "viewright-functional-close-x-before.png",
      "viewright-functional-close-x-active-before.png",
      "Collapsed inactive close did not leave the active document alone",
      "empty state after active close",
      "VITE_VIEWRIGHT_BROWSER_QA",
      "remote-debugging-port",
    ],
  },
  {
    file: "scripts/qa-shot.ps1",
    snippets: [
      "System.Net.Sockets.TcpListener",
      "System.Net.IPAddress",
      "Find-Browsers",
      "scripts\\qa-wait-for-url.mjs",
      "scripts\\qa-browser-shot.mjs",
      "[string]$Url",
      "[string]$QaEnv",
      "Timed out waiting for Vite QA route",
      "Vite exited before screenshot capture",
      "Vite exited during screenshot capture",
      "foreach ($browser in $browsers)",
      "$attemptProfileDir = \"$profileDir-$attempt\"",
      "Headless browser screenshot failed after trying",
      "Remove-Item -LiteralPath $profileDir -Recurse",
      "Remove-Item -LiteralPath $attemptProfileDir -Recurse",
      "Remove-Item -LiteralPath $outPath",
      "Saved QA screenshot",
    ],
  },
  {
    file: "scripts/qa-browser-shot.mjs",
    snippets: [
      "Usage: qa-browser-shot.mjs --browser <path> --url <url> --out <png> --profile <dir> --width <px> --height <px>",
      "--self-test-mode",
      "timeout: timeoutMs",
      "stopBrowserProfileProcesses(profile)",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-extensions",
      "--disable-sync",
      "browser-${port}.out.log",
      "browser-${port}.err.log",
      "Timed out waiting for headless browser screenshot",
      "Headless browser finished but did not create a screenshot",
      "Headless browser did not create a fresh, non-empty screenshot",
      "qa-assert-png.mjs",
      "Headless browser screenshot PNG validation failed",
    ],
  },
  {
    file: "scripts/qa-assert-png.mjs",
    snippets: [
      "Usage: qa-assert-png.mjs <path> <expectedWidth> <expectedHeight>",
      "Headless browser screenshot is not a valid PNG",
      "Headless browser screenshot is missing a valid PNG IHDR chunk",
      "Headless browser screenshot dimensions mismatch",
      "readUInt32BE(16)",
      "readUInt32BE(20)",
    ],
  },
  {
    file: "scripts/qa-wait-for-url.mjs",
    snippets: [
      "requestTimeoutMs",
      "AbortSignal.timeout(requestTimeoutMs)",
      "await fetch(url",
      "Usage: qa-wait-for-url.mjs <url> [timeoutMs] [requestTimeoutMs]",
    ],
  },
  {
    file: "src/app/App.tsx",
    snippets: [
      'className="flex h-full w-full bg-[var(--chrome)] text-paper"',
      "data-vr-content-plane",
      'className="relative min-h-0 flex-1 overflow-hidden bg-[var(--reader-surface)]"',
    ],
  },
  {
    // Render isolation (docs/plans/2026-06-19-edits-render-isolation.md): editsRef + the per-path pub/sub
    // ARE the store; keystrokes mutate the ref + notify, and only an EXTERNAL write bumps App. These pin
    // that surface (and that the old debounced setEdits is gone — `bumpEdits`, not a 150ms flush).
    file: "src/app/useDocumentTabs.ts",
    snippets: [
      "const [, bumpEdits] = useReducer",
      "const writeEditsLive = useCallback",
      "const subscribeEdits = useCallback",
      "const getEditSnapshot = useCallback",
    ],
  },
  {
    // The one shared subscription hook every live consumer (bottom bar, tab/titlebar LiveTitle) uses.
    file: "src/app/useEditText.ts",
    snippets: ["useSyncExternalStore", "subscribeEdits(path, cb)"],
  },
  {
    file: "src/app/useDocuments.ts",
    snippets: ["writeEditsLive(path, text)"],
  },
  {
    // The bottom bar must derive word-count/dirty from its OWN subscription, not props App pushes per
    // keystroke (which would force an App re-render).
    file: "src/app/DocActionBar.tsx",
    snippets: [
      "useEditText(subscribeEdits, getEditSnapshot, doc.path)",
      "documentStats(doc, liveText)",
    ],
  },
  {
    // Untitled tab + titlebar titles stay live via a per-doc subscription, not an App re-render.
    file: "src/app/LiveTitle.tsx",
    snippets: ["useEditText(subscribeEdits, getEditSnapshot, doc.path)", "compute(doc)"],
  },
  {
    file: "src/documents/txt/TxtEditor.tsx",
    snippets: [
      '"&.cm-focused"',
      'outline: "none"',
    ],
  },
  {
    file: "src/documents/html/htmlInteractive.ts",
    snippets: [
      "script-src 'unsafe-inline' blob: http: https:",
      "connect-src http: https:",
      "remote code cannot reach the app",
    ],
  },
  {
    file: "src/documents/html/HtmlViewer.tsx",
    snippets: [
      "Strict CSP: no network of any kind",
      "img-src data: blob:;",
      "style-src 'unsafe-inline';",
      "font-src data:;",
    ],
  },
];

const forbiddenFileSnippets = [
  {
    file: "scripts/qa-shot.mjs",
    snippets: ["/Users/adrdsouza/claude/tools/skills/qa"],
  },
  {
    file: "scripts/qa-shot.ps1",
    snippets: ["Start-Process -FilePath $browser", "WaitForExit"],
  },
  {
    file: "scripts/qa-functional.mjs",
    snippets: ["/Users/adrdsouza/claude/tools/skills/qa"],
  },
  {
    file: "src/app/App.tsx",
    snippets: ["data-vr-content-corner-seal"],
  },
  {
    file: "src/documents/txt/TxtEditor.tsx",
    snippets: [
      'boxShadow: "inset 0 0 0 2px',
      "inset 0 0 0 2px color-mix(in srgb, var(--copper)",
    ],
  },
  {
    file: "src/app/Sidebar.tsx",
    snippets: ["reanchorCollapsedCloseAt", "scheduleCollapsedCloseReanchor", "nextCollapsedCloseTarget"],
  },
];

const requiredGuards = [
  {
    file: "src/app/App.test.tsx",
    text: "rounds the document region corner via a masked CSS overlay, not a border-radius clip or seal element",
  },
  {
    file: "src/app/App.test.tsx",
    text: "creates empty-state New text as a txt draft instead of passing the click event as the format",
  },
  {
    file: "src/documents/txt/TxtEditor.test.tsx",
    text: "does not draw a focused inset border around the text surface",
  },
  {
    file: "src/app/Sidebar.test.tsx",
    text: "hides the collapsed close X after close instead of leaving a stale overhanging target",
  },
  {
    file: "functions/api/licenses/licenseEndpoints.test.ts",
    text: "activation rate limiting preserves the 200 + invalid-status contract",
  },
  {
    file: "functions/api/checkout/intent.test.ts",
    text: "proxies live checkout to SellRight with server-owned founder pricing",
  },
  {
    file: "functions/api/checkout/intent.test.ts",
    text: "answers checkout preflight with the shared CORS contract",
  },
  {
    file: "functions/api/checkout/intent.test.ts",
    text: "falls closed to a founder reservation when the SellRight env is absent",
  },
  {
    file: "functions/api/checkout/intent.test.ts",
    text: "falls closed to a reservation when SellRight returns an unusable intent",
  },
  {
    file: "functions/api/checkout/intent.test.ts",
    text: "rate-limits repeated checkout attempts before touching SellRight again",
  },
  {
    file: "functions/_lib/cors.test.ts",
    text: "falls back to the production origin for unknown websites",
  },
  {
    file: "functions/_lib/cors.test.ts",
    text: "keeps non-browser callers permissive",
  },
  {
    file: "functions/_lib/rateLimit.test.ts",
    text: "does not copy sensitive subjects into KV key names",
  },
  {
    file: "src/windowsSigning.test.ts",
    text: "keeps the Windows signCommand pointed at the repo wrapper",
  },
  {
    file: "src/documents/html/tauriCsp.test.ts",
    text: "keeps remote scripts + network allowed",
  },
  {
    file: "src/documents/html/HtmlDocument.test.tsx",
    text: "Interactive runs scripts in an opaque-origin sandbox",
  },
  {
    file: "src/documents/html/HtmlDocument.test.tsx",
    text: "Safe preview keeps a no-network CSP in its srcdoc",
  },
  {
    file: "src/documents/html/htmlInteractive.test.ts",
    text: "injects a browser-parity CSP (remote resources allowed)",
  },
  {
    file: "src/documents/html/htmlInteractive.test.ts",
    text: "keeps remote CDN scripts in place (browser-parity) instead of blocking them",
  },
  {
    file: "src/settings/SettingsPanel.test.tsx",
    text: "checks for updates from Updates and opens a newer public release fallback",
  },
  {
    file: "src/state/updateLicense.test.ts",
    text: "opens the cached manual-download URL only after explicit user action",
  },
  {
    file: "src/state/diagnostics.test.ts",
    text: "migrates legacy telemetry entries into the diagnostics log on the next local write",
  },
  {
    file: "src/state/diagnostics.test.ts",
    text: "respects the diagnostics privacy toggle by not writing local events",
  },
  {
    file: "src/state/diagnostics.test.ts",
    text: "exposes diagnostics helpers and legacy telemetry aliases without duplicate load entries",
  },
  {
    file: "src/app/App.test.tsx",
    text: "image save-as writes exported bytes, switches to the saved copy, and releases the old grant",
  },
  {
    file: "src/documents/docx/vendor-upgrade-guard.test.ts",
    text: "vendor tree records its pinned upstream version",
  },
];

const failures = [];

function disabledOrFocusedMarker(text) {
  return text.match(DISABLED_OR_FOCUSED_RE)?.[0] ?? null;
}

const markerDetectorSelfTests = [
  ["it.skip catches common skipped tests", "it.skip('case', () => {})", true],
  ["test.only catches focused tests", "test.only('case', () => {})", true],
  ["describe.todo catches todo suites", "describe.todo('later')", true],
  ["it.concurrent.only catches chained focused tests", "it.concurrent.only('case', () => {})", true],
  ["test.each(...).skip catches table skipped tests", "test.each([[1]]) .skip('case', () => {})", true],
  ["plain tests are allowed", "it('case', () => {})", false],
  ["words in assertions are allowed", "expect(label).toContain('skip only todo')", false],
];

for (const [name, sample, expected] of markerDetectorSelfTests) {
  const actual = disabledOrFocusedMarker(sample) !== null;
  if (actual !== expected) {
    failures.push(`guard self-test failed: ${name}`);
  }
}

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

if (collectedTestFiles.length < MIN_COLLECTED_TEST_FILES) {
  failures.push(
    `collected Vitest test file count dropped below ${MIN_COLLECTED_TEST_FILES}: found ${collectedTestFiles.length}`,
  );
}

let collectedTestCases = 0;
try {
  const output = execFileSync(process.execPath, [join(ROOT, "node_modules/vitest/vitest.mjs"), "list", "--json"], {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const listedTests = JSON.parse(output);
  if (!Array.isArray(listedTests)) {
    failures.push("vitest list --json did not return a test array");
  } else {
    collectedTestCases = listedTests.length;
    if (collectedTestCases < MIN_COLLECTED_TEST_CASES) {
      failures.push(
        `collected Vitest test case count dropped below ${MIN_COLLECTED_TEST_CASES}: found ${collectedTestCases}`,
      );
    }
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  failures.push(`unable to verify collected Vitest test case count: ${message}`);
}

for (const root of TEST_ROOTS) {
  for (const file of walk(join(ROOT, root))) {
    if (!TEST_FILE_RE.test(file)) continue;
    const text = readFileSync(file, "utf8");
    const match = disabledOrFocusedMarker(text);
    if (match) failures.push(`${relative(ROOT, file)} contains disabled/focused test marker: ${match}`);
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

const desktopWorkflow = readFileSync(join(ROOT, ".github/workflows/desktop-installers.yml"), "utf8");
const installerVerifyMatches = desktopWorkflow.match(/run:\s*pnpm verify$/gm) ?? [];
if (installerVerifyMatches.length !== 3) {
  failures.push(
    `.github/workflows/desktop-installers.yml must run the full "pnpm verify" gate in all 3 installer jobs; found ${installerVerifyMatches.length}`,
  );
}
if (/run:\s*pnpm verify:js\b/.test(desktopWorkflow)) {
  failures.push(".github/workflows/desktop-installers.yml must not use verify:js as the installer release gate");
}
if (/if:.*secrets\./.test(desktopWorkflow)) {
  failures.push(".github/workflows/desktop-installers.yml must not reference secrets directly in if: expressions; mirror them through env first");
}
if (/continue-on-error:\s*true/.test(desktopWorkflow)) {
  failures.push(".github/workflows/desktop-installers.yml must not continue on error for installer release steps");
}
for (const command of ["pnpm build:exe", "pnpm build:mac:unsigned", "pnpm build:linux"]) {
  const escaped = command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = desktopWorkflow.match(new RegExp(`run:\\s*${escaped}$`, "gm")) ?? [];
  if (matches.length !== 1) {
    failures.push(`.github/workflows/desktop-installers.yml must run exactly one gating "${command}" step; found ${matches.length}`);
  }
  if (new RegExp(`${escaped}\\s*\\|\\|\\s*true`).test(desktopWorkflow)) {
    failures.push(`.github/workflows/desktop-installers.yml must keep "${command}" gating, not informational`);
  }
}

const ciWorkflow = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
if (/pnpm audit --prod\s*\|\|\s*true/.test(ciWorkflow)) {
  failures.push(".github/workflows/ci.yml must keep pnpm audit --prod gating, not informational");
}
if (!/os:\s*\[ubuntu-latest,\s*windows-latest,\s*macos-latest\]/.test(ciWorkflow)) {
  failures.push(".github/workflows/ci.yml must keep the Rust CI matrix on ubuntu-latest, windows-latest, and macos-latest");
}
if (!/fail-fast:\s*false/.test(ciWorkflow)) {
  failures.push(".github/workflows/ci.yml must keep Rust matrix fail-fast disabled so every OS reports");
}
const rustCiCommands = [
  "cargo fmt --manifest-path src-tauri/Cargo.toml --all --check",
  "cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings",
  "cargo check --manifest-path src-tauri/Cargo.toml",
  "cargo test --manifest-path src-tauri/Cargo.toml",
  "node scripts/check-rust-regression-guards.mjs",
];
for (const command of rustCiCommands) {
  const escaped = command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`${escaped}\\s*\\|\\|\\s*true`).test(ciWorkflow)) {
    failures.push(`.github/workflows/ci.yml must keep "${command}" gating, not informational`);
  }
}

const packageJson = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const expectedScripts = {
  test: "vitest run --no-file-parallelism --maxWorkers=1",
  verify: "pnpm verify:js && pnpm verify:rust && pnpm audit --prod",
  "verify:js": "pnpm exec tsc --noEmit && pnpm test && pnpm verify:guards && pnpm exec vite build && pnpm preflight:site",
  "verify:guards": "node scripts/check-regression-guards.mjs",
  "verify:rust":
    "cargo fmt --manifest-path src-tauri/Cargo.toml --all --check && cargo check --manifest-path src-tauri/Cargo.toml && node scripts/check-rust-regression-guards.mjs && cargo test --manifest-path src-tauri/Cargo.toml && cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings",
  "qa:functional": "node scripts/qa-functional.mjs",
  "qa:functional:browser": "node scripts/qa-browser-functional.mjs",
  "qa:shot": "node scripts/qa-shot.mjs",
  "qa:shot:win": "powershell -ExecutionPolicy Bypass -File scripts/qa-shot.ps1",
};
for (const [name, expected] of Object.entries(expectedScripts)) {
  if (packageJson.scripts?.[name] !== expected) {
    failures.push(`package.json script "${name}" must remain the canonical gate: ${expected}`);
  }
}

const qaShotWrapper = readFileSync(join(ROOT, "scripts/qa-shot.mjs"), "utf8");
const qaShotArgsIndex = qaShotWrapper.indexOf("const args = process.argv.slice(2);");
const qaShotWindowsDispatchIndex = qaShotWrapper.indexOf('if (process.platform === "win32"');
const qaShotSharedLookupIndex = qaShotWrapper.indexOf('const shared = resolveSharedQaScript("qa-shot.mjs");');
if (
  qaShotArgsIndex < 0 ||
  qaShotWindowsDispatchIndex < 0 ||
  qaShotSharedLookupIndex < 0 ||
  !(qaShotArgsIndex < qaShotWindowsDispatchIndex && qaShotWindowsDispatchIndex < qaShotSharedLookupIndex)
) {
  failures.push(
    "scripts/qa-shot.mjs must dispatch Windows screenshot capture before resolving the shared QA skill path",
  );
}

// R5 — lock the sole-funnel invariant: writeEditsLive (the keystroke path that deliberately does NOT
// re-render App) may be CALLED only from onTxtChange in useDocuments.ts. A second high-frequency caller
// would silently re-couple App to typing — the exact regression this refactor removed.
{
  const callSites = [];
  for (const file of walk(join(ROOT, "src"))) {
    const rel = relative(ROOT, file).replace(/\\/g, "/");
    if (TEST_FILE_RE.test(rel)) continue;
    if (rel === "src/app/useDocumentTabs.ts") continue; // definition + return, not a call site
    if (/writeEditsLive\(/.test(readFileSync(file, "utf8"))) callSites.push(rel);
  }
  if (callSites.length !== 1 || callSites[0] !== "src/app/useDocuments.ts") {
    failures.push(
      `writeEditsLive must be called only from onTxtChange in src/app/useDocuments.ts; found call sites: ${callSites.join(", ") || "none"}`,
    );
  }
  const useDocuments = readFileSync(join(ROOT, "src/app/useDocuments.ts"), "utf8");
  const liveCalls = (useDocuments.match(/writeEditsLive\(path, text\)/g) ?? []).length;
  if (liveCalls !== 1) {
    failures.push(`expected exactly one writeEditsLive(path, text) keystroke call in useDocuments.ts; found ${liveCalls}`);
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
  `regression guard check passed (${requiredGuards.length} named guards, ${markerDetectorSelfTests.length} marker self-tests, ${collectedTestFiles.length} collected test files, ${collectedTestCases} collected test cases, no skip/only/todo markers).`,
);
