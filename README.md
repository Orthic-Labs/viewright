# View**Right**

One app for Markdown, DOCX, HTML, images, and PDF — local-first, Windows and Mac, no account required.

![ViewRight](docs/launch/assets/viewright-hero.png)

*Screenshot from an earlier build.*

Current state: the source on `main` is 0.1.167 and is not packaged or published. It cannot build until the RightKit versions it pins are published ([state.md](state.md)).

---

## What it is

ViewRight is a native desktop document editor and viewer for Windows and Mac. It opens the formats you actually work with, without requiring a different app for each one.

Platforms: a Windows x64 installer (NSIS) and a macOS DMG for Apple silicon. The everyday macOS build is for Apple silicon only, but the live update feed still serves Intel Macs (macOS 0.1.123), so the next macOS release also needs a separate Intel build ([state.md](state.md)). This repository has no iOS, iPadOS, or Android build, and no release target for Linux.

| Format | Edit | View |
|---|---|---|
| Markdown / MDX | ✓ | ✓ |
| Plain text | ✓ | ✓ |
| HTML | ✓ | ✓ |
| DOCX | ✓ (experimental) | ✓ |
| Images (PNG, JPG, WebP, GIF, BMP, SVG, AVIF, ICO) | Crop · rotate · text overlay · export | ✓ |
| PDF | Edit existing text · add text · highlight · FreeText · ink · stamp · OCR · fill forms · signature · move, turn and delete pages · redact | ✓ |
| Text / code files (JSON, YAML, TS, SQL, Python, …) | ✓ (plain source) | ✓ |

PDF editing is scoped: paragraph reflow, page insert, image/vector object editing, and right-to-left or complex-script text shaping are not built. DOCX editing is functional but real-world fidelity is still being tested on complex tables, images, and tracked changes. See [docs/FEATURES.md](docs/FEATURES.md) for the exact per-format capabilities and [docs/qa/ACCEPTANCE.md](docs/qa/ACCEPTANCE.md) for what was checked in the real app, per platform.

---

## Small download — here is why

ViewRight uses [Tauri](https://tauri.app), which means the installer ships only the app, not a bundled copy of Chromium. On Windows, it uses the Microsoft **WebView2 runtime**. The installer checks for it and, if it is missing, downloads Microsoft's WebView2 bootstrapper (an install-time network call). On macOS, it uses the system WebKit runtime.

---

## Features

**Markdown rendering**
- Semantic block detectors: callouts, FAQ sections, step-by-step lists, rich tables, and comparison blocks render as designed components, not raw HTML.
- Smart quotes and dashes, balanced headings, footnotes with back-links, heading anchors (GFM-compatible), and a floating outline with scroll-spy.
- Syntax highlighting via Shiki. Math via KaTeX. Diagrams via Mermaid.
- Toggle between rendered preview and source (CodeMirror 6 editor).

**Find**
- Unified find bar across Markdown, HTML, PDF, DOCX, and source text — same Ctrl+F, same keyboard.
- Match-case and whole-word toggles. Regular-expression search where the surface offers the toggle. F3 / Shift+F3 to step matches.
- Cross-document search across the open tabs that are currently loaded (warm). Tabs the app has released are not searched.
- Folder search: find text in every text file of a folder.

**Tabs and sessions**
- Keep-alive tabs: recently used tabs stay mounted, up to a weighted budget of 8 (heavy formats such as PDF, DOCX, HTML and images count for more), so returning to them is fast. Older tabs are released and rebuilt when you return (`rightkit/packages/document-workspace/src/app/tabMountPolicy.ts`).
- Session restore: reopen ViewRight and your tabs come back, including unsaved drafts.
- Pin files and folders to the Pinned section of the Explorer sidebar (`src/app/Sidebar.tsx`).

**Images**
- Folder paging: open an image and use the arrow keys or the ← / → chevrons to step through every image in the same folder.
- Crop, rotate, add text overlay, and export.

**PDF**
- Scanned and image-only pages render natively (JBIG2, JPEG2000, color-managed).
- Thumbnails, outline / bookmarks, text layer, page rotation, zoom, print, and password support.
- Restores your last scroll position when you reopen a file.
- Edit PDF mode: click existing text to change it, or click to add new text, with font embedding. Edits are saved only after the result is verified; a failed save writes nothing.
- Annotations: FreeText, ink, highlight, and stamp, sharing one undo history with text edits.
- Fill in form fields, draw and place a signature, move, turn and delete pages, and mark areas to black out (redact).
- OCR for scanned pages (per page or whole document), making recognized text searchable.
- Not built: paragraph reflow, page insert, image/vector object editing, right-to-left and complex-script text shaping.

**Command palette**  Ctrl+Shift+P

**Light and Dark looks**, an Auto setting that follows the OS, and nine accent colors.

**Drag and drop** — drop files onto the window to open them.

---

## Privacy and file access

ViewRight uses a **PathBroker**: the app can only read files you explicitly open. There is no blanket disk access. The Rust backend checks every path against what you opened and refuses the rest.

No cloud service, no account, no analytics, and no remote telemetry. What the app keeps on your device is a local database (recent and pinned files, session tabs, settings) and an optional local diagnostics log that is on by default and can be turned off in Settings.

Local documents stay on the device. The app makes network requests only on these named paths:
- Update checks: when you press Check for updates in Settings, and at launch only if you turn on Auto-check (off by default). They contact `api.orthiclabs.com` for the release manifest and release status. If the in-app update fails, the manual fallback points to the public installer on Cloudflare R2.
- License activation and refresh: only after you enter a purchased license key. They send the key, the app version and a pseudonymous device identifier to `viewright.cc`.
- Web content you point the app at: Open URL previews (any http or https address, including localhost), external links followed from a document (opened in a ViewRight web tab; right-click opens them in your browser), and remote images, scripts, styles or fonts referenced by Markdown, HTML or Interactive HTML content you open (remote Markdown images stay blocked until you allow their origin). Safe HTML preview injects a no-network content security policy.
- Windows install: the installer downloads Microsoft's WebView2 bootstrapper if WebView2 is missing.

Opening, editing, and saving your own local files does not require a network connection.

---

## Install — Windows

**Windows installer: signed, Windows 10/11, x64**

The Windows installer is built with `pnpm run package` (`right-release package --platform win`) and signed after packaging. SmartScreen reputation can still warm up for a newly signed publisher, so verify the file hash from the release evidence before running a fresh installer.

Use the SHA-256 listed in the release evidence for the exact asset you download. Published versions are recorded in [state.md](state.md).

Verify before running:
```powershell
Get-FileHash .\ViewRight_<version>_x64-setup.exe -Algorithm SHA256
```

The project config sets no minimum Windows version, so Windows 10 and 11 is the documented range, not one this repository enforces. If WebView2 is missing, the installer downloads Microsoft's bootstrapper (see above).

---

## Install, macOS

The macOS installer is a DMG for Apple silicon, signed with a Developer ID certificate and notarized through `pnpm run package:mac` (`right-release package --platform mac`). The project config sets no minimum macOS version, so this repository does not pin a supported range.

---

## Pricing

**The app is free, with all features, forever.** Every feature is in the free app: there is no feature trial, no feature gate and no account.

The paid product is **lifetime update access** — pay once, receive every future version, no subscription. The free app keeps working forever without a license.

| Plan | Price | Founders | Devices |
|---|---|---|---|
| **Personal** | $39 one-time | $29 | 3 |
| **Household** | $59 one-time | $39 | 5 |

Third-party prices change and are not verified here. `docs/COMPETITORS.md` lists dated sources (checked 2026-06-13).

---

## Roadmap

The following are under active consideration. Nothing here is a commitment.

- **macOS and Windows acceptance**: signed, notarized DMG builds ship through `pnpm run package:mac`. [state.md](state.md) records the published versions (customers have macOS 0.1.123 and Windows 0.1.48), and [docs/qa/ACCEPTANCE.md](docs/qa/ACCEPTANCE.md) records which installed-app checks have run on each platform. Windows checks for the current source are mostly not run.
- **Broader PDF editing** — paragraph reflow and page insert. Not yet built.
- **Windows reputation warm-up** — keep release evidence current while SmartScreen reputation builds on the signed publisher identity.

---

## Repository layout

- `src/` — the app: `main.tsx`, `workspace.ts`, screens (`src/app/`), settings pages (`src/settings/`), styles (`src/styles/`), theme and fonts (`src/theme/appearance.ts`), wording (`src/copy/`), license state (`src/state/updateLicense.ts`), the PDF worker (`src/documents/pdf/pdfWorker.ts`).
- `src-tauri/` — the Rust backend and Tauri config. `src/` holds `lib.rs`, `document_host.rs` (what the app tells the RightKit document host), `commands.rs` and `commands/` (file associations, print preview) and host modules; `cli/`, `env/` and `viewright-dev/` (QA entry point, never shipped); `tauri*.conf.json` per platform.
- `rightkit/packages/` — in the RightKit repository, next to this checkout. The document workspace lives there: `document-workspace`, `document-core`, `markdown-editor`, `html-editor`, `docx-editor`, `pdf-ui`, `media-ui`, `settings-ui`, `license`, `app-update`, and the Rust crates `rightkit-document-workspace` (its `tauri_host` is the native document host), `rightkit-pdf`, `rightkit-ocr` and `rightkit-tauri-shell`. The app pins these packages in `package.json`. Their versions are merged on RightKit main but not yet published, so the app cannot build against them until they are ([state.md](state.md)).
- `functions/` — thin Cloudflare functions: the updater manifest proxy and the retired checkout redirect. `workers/waitlist/` — the waitlist worker.
- `legal/` — license, EULA, privacy notice and third-party notices. `shared/document_formats.tsv` — the format list. `scripts/` — release-truth check.
- `docs/` — product and engineering docs. Start at [docs/README.md](docs/README.md).

---

## Checks

Run these before you hand over a change. Until the RightKit versions the manifests pin are published, `gate preflight .` fails on the lockfiles ([state.md](state.md)):

```bash
pnpm exec tsc --noEmit                 # types, for frontend changes
pnpm exec biome lint <changed files>   # lint, for frontend changes
gate preflight .                       # repository rules, formatting, lockfiles
gate build . --workspace src-tauri     # Rust build and lints; also builds the frontend
```

Behaviour is tested by journeys on the real app: Go tests in `qa/go/journeys`, run against `viewright-dev`. The journey list and how to run it are in [docs/TESTING.md](docs/TESTING.md) ("Journeys"). Run the journey for the format you touched before the full gate build. Build installers only for release work or when the installed app's behaviour is the question.

---

## Deployment / Hosting

**Marketing site:** Qwik SSR app in the RightSites repository (`rightsites/viewright`), served by PM2
(`viewright-site`, port 4212). Cloudflare provides DNS/proxy/CDN in front of Hetzner, not Cloudflare
Pages hosting (removed). Do not use `wrangler pages deploy` for the site.

**Licensing / checkout:** the unified RightApps API on Hetzner (PM2 process `rightsites-composed`, port 3301, source in `rightsites/packages/rightsuite-api-server`), plus the shared
license-gate Worker in `rightsites/workers/license-gate`.

**Remaining standalone Cloudflare Workers (NOT site hosting):** `functions/releases/latest.json.ts`
is a thin-proxy Worker still in the live request path forwarding the Tauri updater manifest to
RightApps on Hetzner — legacy compatibility endpoint, decommission after old installed app versions
age out. `functions/api/checkout/intent.ts` is retired and only 303-redirects to `store.viewright.cc/checkout` (superseded by
RightApps direct). Its rules are RightKit's `@rightkit/waitlist-worker/update-feed`.
`workers/waitlist/` is a separate Cloudflare Worker for email waitlist signups, built on the `@rightkit/waitlist-worker` package. None of these
constitute site hosting. The per-app license Workers (`functions/api/licenses/`) have been removed.

---

## Links

- [viewright.cc](https://viewright.cc) — product site
- [Privacy Policy](https://viewright.cc/privacy)
- [Terms of Service](https://viewright.cc/terms)
- [docs/README.md](docs/README.md) — which document is authoritative
- [state.md](state.md) — current app state and evidence
- [docs/FEATURES.md](docs/FEATURES.md) — format support and known gaps
- [CONTRIBUTING.md](CONTRIBUTING.md) — setup and contribution rules

---

## License

Proprietary. See [LICENSE.md](LICENSE.md).

Copyright (c) 2026 Adrian D'Souza. All rights reserved. This repository and the ViewRight application are proprietary software. The source code, binaries, design assets, documentation, product name, and branding are not open source.

You may install and use ViewRight free of charge on devices you own or control, for personal or internal business use. Every feature of the app is included in free use. A paid license key additionally grants access to the paid update stream for the number of devices stated in the purchased plan. You may not copy, redistribute, publish, sublicense, sell, rent, host, reverse engineer, decompile, disassemble, modify, or create derivative works from ViewRight, except where applicable law does not allow those restrictions. Third-party components remain governed by their own licenses. ViewRight is provided "AS IS", without warranty of any kind.
