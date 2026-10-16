export const requiredVitestConfigSnippets = [
  '"src/**/*.{test,spec}.{ts,tsx}"',
  '"functions/**/*.{test,spec}.{ts,tsx}"',
  '"scripts/**/*.{test,spec}.mjs"',
  '"vendor/**"',
  '"dist/**"',
  '"scripts/test-runtime-config-e2e.test.mjs"',
];

export const requiredFileSnippets = [
  {
    file: "package.json",
    snippets: [
      '"test": "pnpm test:edge && pnpm test:e2e"',
      '"verify": "pnpm verify:js && pnpm verify:rust && pnpm audit --prod && pnpm verify:waitlist-audit"',
      '"verify:js": "pnpm exec tsc --noEmit && pnpm lint && pnpm test && pnpm verify:guards && pnpm verify:vendor && pnpm verify:fonts && pnpm exec vite build && pnpm verify:format-graph && pnpm verify:mac-assoc"',
      '"verify:guards": "node scripts/check-regression-guards.mjs && node scripts/check-csp.mjs"',
      '"verify:mac-assoc": "node scripts/check-mac-file-associations.mjs"',
      '"verify:installer-evidence": "node scripts/check-installer-evidence.mjs"',
      '"release:truth": "node scripts/check-release-truth.mjs"',
      '"dev:build:win": "right-release dev --platform win"',
      '"dev:build:mac": "right-release dev --platform mac"',
      '"build:mac:unsigned": "right-release dev --platform mac --build-only"',
      '"verify:rust": "rightkit cargo fmt --manifest-path src-tauri/Cargo.toml --all --check && rightkit cargo check --manifest-path src-tauri/Cargo.toml --workspace && node scripts/check-rust-regression-guards.mjs && rightkit cargo test --manifest-path src-tauri/Cargo.toml --workspace && rightkit cargo clippy --manifest-path src-tauri/Cargo.toml --workspace --all-targets -- -D warnings"',
      '"package:win": "right-release build --platform win"',
      '"rightkit:package:win": "pnpm run release:truth && node scripts/build-windows-nsis.mjs"',
      '"qa:functional": "node scripts/qa-functional.mjs"',
      '"qa:functional:browser": "node scripts/qa-browser-functional.mjs"',
      '"qa:shot": "node scripts/qa-shot.mjs"',
      '"qa:shot:win": "powershell -ExecutionPolicy Bypass -File scripts/qa-shot.ps1"',
    ],
  },
  {
    file: "scripts/run-vitest.mjs",
    snippets: [
      'const webStorageFlag = "--no-experimental-webstorage"',
      "NODE_OPTIONS",
      'new URL("../node_modules/vitest/vitest.mjs", import.meta.url)',
    ],
  },
  {
    file: "scripts/qa-browser-functional.mjs",
    snippets: [
      '"--headless=new"',
      "`--user-data-dir=${profileDir}`",
      '"Browser.getBrowserCommandLine"',
      '"Target.createTarget"',
      "background: true",
    ],
  },
  {
    file: "scripts/check-release-truth.mjs",
    snippets: [
      "release truth check passed",
      "__APP_VERSION__",
      "rightkit:package:win must remain the Windows config hook",
      "ViewRight_${version}_x64-setup.exe",
      "LF-only",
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
    file: "scripts/check-rust-regression-guards.mjs",
    snippets: [
      "APPROVED_RUST_TESTS",
      "expected exactly ${APPROVED_RUST_TESTS.size} approved Rust tests",
      "unexpected Rust test",
      "missing approved Rust test",
      "disabled Rust test marker",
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
      'Vary: "Origin"',
    ],
  },
  {
    file: "functions/_lib/rateLimit.ts",
    snippets: [
      'crypto.subtle.digest("SHA-256"',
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
      "status: 303",
      "https://store.viewright.cc/checkout",
      "incoming.search",
      "retired-redirect-to-rightapps",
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
    snippets: ["resolveSharedQaScript", "qa-functional.mjs"],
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
      "Strip inactive close did not leave the active document alone",
      "afterActive.count !== afterSecond.count - 1",
      "VITE_VIEWRIGHT_BROWSER_QA",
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
      '$attemptProfileDir = "$profileDir-$attempt"',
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
    snippets: ['className="vr-app-root flex h-full w-full bg-[var(--chrome)] text-paper"'],
  },
  {
    // The content plane moved out of App.tsx into DocumentPane.tsx (App split).
    file: "src/app/DocumentPane.tsx",
    snippets: [
      "data-vr-content-plane",
      'className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[var(--reader-surface)]"',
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
    // The keystroke call moved from useDocuments.ts into useDocumentCreation.ts (onTxtChange).
    file: "src/app/useDocumentCreation.ts",
    snippets: ["writeEditsLive(path, text)"],
  },
  {
    // The bottom bar must derive word-count/dirty from its OWN subscription, not props App pushes per
    // keystroke (which would force an App re-render). Lives in DocStatsPill since the floating-stats
    // extraction (the DocActionBar bottom bar is gone).
    file: "src/app/shell/DocStatsPill.tsx",
    snippets: [
      "useEditText(subscribeEdits, getEditSnapshot, doc.path)",
      "const trimmed = liveText.trim()",
    ],
  },
  {
    // Untitled tab + titlebar titles stay live via a per-doc subscription, not an App re-render.
    file: "src/app/LiveTitle.tsx",
    snippets: ["useEditText(subscribeEdits, getEditSnapshot, doc.path)", "compute(doc)"],
  },
  {
    file: "src/documents/txt/sourceTheme.ts",
    snippets: ['"&.cm-focused"', 'outline: "none"'],
  },
  {
    file: "src/documents/html/htmlInteractive.ts",
    snippets: [
      "script-src 'unsafe-inline' viewright-site: blob: http: https:",
      // The site protocol is granted for subresource DISPLAY only. If `viewright-site:` ever
      // appears in connect-src, a hostile local page could read the granted project tree and post
      // it out; this exact-string guard is what stops that being loosened silently.
      "connect-src http: https:",
      "remote code cannot reach the app",
    ],
  },
  {
    file: "src/documents/html/HtmlViewer.tsx",
    snippets: [
      "Strict CSP: no network of any kind",
      "img-src viewright-site: data: blob:;",
      "style-src 'unsafe-inline' viewright-site:;",
      "font-src viewright-site: data:;",
    ],
  },
];

export const forbiddenFileSnippets = [
  {
    file: "scripts/qa-workflow-actions.mjs",
    snippets: ["Page.bringToFront"],
  },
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
    file: "src/documents/txt/sourceTheme.ts",
    snippets: ['boxShadow: "inset 0 0 0 2px', "inset 0 0 0 2px color-mix(in srgb, var(--copper)"],
  },
  {
    file: "src/app/Sidebar.tsx",
    snippets: [
      "reanchorCollapsedCloseAt",
      "scheduleCollapsedCloseReanchor",
      "nextCollapsedCloseTarget",
    ],
  },
];
