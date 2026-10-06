export const requiredGuards = [
  {
    file: "scripts/qa-browser-functional.mjs",
    text: "route lost the curved content frame",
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
    text: "shows the thin rail when collapsed — expand, New, Recent, Settings; no explorer",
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
    file: "src/releaseTruth.test.ts",
    text: "keeps package, Tauri, and frontend runtime version aligned",
  },
  {
    file: "src/releaseTruth.test.ts",
    text: "keeps browser QA shell launchers LF-only for bash on Windows",
  },
  {
    file: "src/windowsSigning.test.ts",
    text: "keeps Azure signing out of the Tauri bundle step",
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
    file: "scripts/qa-html-interactive.mjs",
    text: "scripts paint & confinement",
  },
  {
    file: "scripts/qa-browser-functional.mjs",
    text: "const htmlInteractive = await runHtmlInteractive",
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

export const markerDetectorSelfTests = [
  ["it.skip catches common skipped tests", "it.skip('case', () => {})", true],
  ["test.only catches focused tests", "test.only('case', () => {})", true],
  ["describe.todo catches todo suites", "describe.todo('later')", true],
  [
    "it.concurrent.only catches chained focused tests",
    "it.concurrent.only('case', () => {})",
    true,
  ],
  [
    "test.each(...).skip catches table skipped tests",
    "test.each([[1]]) .skip('case', () => {})",
    true,
  ],
  ["plain tests are allowed", "it('case', () => {})", false],
  ["words in assertions are allowed", "expect(label).toContain('skip only todo')", false],
];

export const expectedScripts = {
  "dev:build:win": "right-release dev --platform win",
  "dev:build:mac": "right-release dev --platform mac",
  "build:mac:unsigned": "right-release dev --platform mac --build-only",
  test: "node scripts/run-vitest.mjs run --no-file-parallelism --maxWorkers=1",
  verify: "pnpm verify:js && pnpm qa:functional:browser && pnpm verify:rust && pnpm audit --prod",
  "verify:js":
    "pnpm exec tsc --noEmit && pnpm lint && pnpm test && pnpm verify:guards && pnpm verify:fonts && pnpm verify:docx-fidelity && pnpm exec vite build && pnpm verify:format-graph && pnpm verify:mac-assoc",
  "verify:guards": "node scripts/check-regression-guards.mjs",
  "verify:mac-assoc": "node scripts/check-mac-file-associations.mjs",
  "release:truth": "node scripts/check-release-truth.mjs",
  "verify:rust":
    "rightkit cargo fmt --manifest-path src-tauri/Cargo.toml --all --check && rightkit cargo check --manifest-path src-tauri/Cargo.toml --workspace && node scripts/check-rust-regression-guards.mjs && rightkit cargo test --manifest-path src-tauri/Cargo.toml --workspace && rightkit cargo clippy --manifest-path src-tauri/Cargo.toml --workspace --all-targets -- -D warnings",
  "package:win": "right-release build --platform win",
  "rightkit:package:win": "pnpm run release:truth && node scripts/build-windows-nsis.mjs",
  "qa:functional": "node scripts/qa-functional.mjs",
  "qa:functional:browser": "node scripts/qa-browser-functional.mjs",
  "qa:shot": "node scripts/qa-shot.mjs",
  "qa:shot:win": "powershell -ExecutionPolicy Bypass -File scripts/qa-shot.ps1",
};
