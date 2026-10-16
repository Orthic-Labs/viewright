export const requiredGuards = [
  {
    file: "scripts/qa-toolbar-popovers.mjs",
    text: "Compact-shell guard: the empty state",
  },
  {
    file: "scripts/qa-browser-functional.mjs",
    text: "route lost the curved content frame",
  },
  {
    file: "scripts/qa-app-lifecycle.mjs",
    text: 'await ui.button("New text");',
  },
  {
    file: "scripts/qa-shell-consolidation.mjs",
    text: "TXT editor focus paint",
  },
  {
    file: "scripts/qa-shell-consolidation.mjs",
    text: "collapsed sidebar actions",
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
    file: "scripts/qa-state-consolidation.mjs",
    text: "privacy-diagnostics-off-visible-outcome",
  },
  {
    file: "scripts/qa-state-consolidation.mjs",
    text: "baked-legal-receipt-version-and-material-sha",
  },
  {
    file: "src/app/useDocumentSaver.ts",
    text: "Shared Save-As epilogue for the byte/payload writes (image, docx, pdf)",
  },
  {
    file: "vendor/docx-editor/VERSION",
    text: "@eigenpal/docx-editor-core 1.9.0",
  },
];

export const expectedScripts = {
  "dev:build:win": "right-release dev --platform win",
  "dev:build:mac": "right-release dev --platform mac",
  "build:mac:unsigned": "right-release dev --platform mac --build-only",
  test: "pnpm test:edge && pnpm test:e2e",
  "test:legal-acceptance":
    "node scripts/run-vitest.mjs run scripts/test-tooling-e2e.test.mjs --no-file-parallelism --maxWorkers=1",
  "test:legal-release":
    "node scripts/run-vitest.mjs run scripts/test-tooling-e2e.test.mjs --no-file-parallelism --maxWorkers=1",
  "test:license-lifecycle":
    "node scripts/run-vitest.mjs run scripts/test-tooling-e2e.test.mjs --no-file-parallelism --maxWorkers=1",
  "test:mac-assoc-matrix":
    "node scripts/run-vitest.mjs run scripts/test-tooling-e2e.test.mjs --no-file-parallelism --maxWorkers=1",
  verify: "pnpm verify:js && pnpm verify:rust && pnpm audit --prod && pnpm verify:waitlist-audit",
  "verify:js":
    "pnpm exec tsc --noEmit && pnpm lint && pnpm test && pnpm verify:guards && pnpm verify:vendor && pnpm verify:fonts && pnpm exec vite build && pnpm verify:format-graph && pnpm verify:mac-assoc",
  "verify:guards": "node scripts/check-regression-guards.mjs && node scripts/check-csp.mjs",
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
