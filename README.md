# View**Right**

One app for Markdown, DOCX, HTML, images, and PDF — local-first, Windows and Mac, no account required.

![ViewRight](docs/launch/assets/viewright-hero.png)

*Screenshot from an earlier build; a current capture is pending. Callouts now render as admonitions, not literal `[!note]` text.*

---

## What it is

ViewRight is a native desktop document editor and viewer for Windows and Mac. It opens the formats you actually work with, without requiring a different app for each one.

Platforms: a Windows x64 installer (NSIS) and a universal macOS DMG (Apple silicon and Intel). This repository has no iOS, iPadOS, or Android build, and no release target for Linux (`src-tauri/tauri.linux.conf.json` only supports local unsigned AppImage and deb builds).

| Format | Edit | View |
|---|---|---|
| Markdown / MDX | ✓ | ✓ |
| Plain text | ✓ | ✓ |
| HTML | ✓ | ✓ |
| DOCX | ✓ (experimental) | ✓ |
| Images (PNG, JPG, WebP, GIF, BMP, SVG, AVIF, ICO) | Crop · rotate · text overlay · export | ✓ |
| PDF | Edit existing text · add text · highlight · FreeText · ink · stamp · OCR | ✓ |
| Text / code files (JSON, YAML, TS, SQL, Python, …) | ✓ (plain source) | ✓ |

PDF editing is scoped: you can change existing text, add text, and annotate, but paragraph reflow, form filling, page insert/delete/reorder, and image/vector object editing are not built. DOCX editing is functional but real-world fidelity is still being tested on complex tables, images, and tracked changes. See [docs/FEATURES.md](docs/FEATURES.md) for the exact per-format capabilities.

---

## Small download — here is why

ViewRight uses [Tauri](https://tauri.app), which means the installer ships only the app, not a bundled copy of Chromium. On Windows, it uses the Microsoft **WebView2 runtime**. The installer checks for it and, if it is missing, downloads Microsoft's WebView2 bootstrapper (an install-time network call). On macOS, it uses the system WebKit runtime.

The result (historical measurement from 0.1.3; current builds are larger — re-measure before quoting):

| | Download / installer | Installed footprint | RAM — one doc open |
|---|---|---|---|
| **ViewRight 0.1.3** | **7.2 MB** | **~12 MB** | 538 MB (md) · 848 MB (PDF) |
| Typora | ~120 MB | 326 MB | 503 MB (md) |
| Obsidian | ~130 MB | 350 MB | 625 MB (md) |
| Adobe Acrobat | ~900 MB online installer | 1,895 MB | ~1,100 MB (PDF) |

**RAM is comparable to other modern editors.** All three — ViewRight, Typora, and Obsidian — run on a Chromium-based engine. ViewRight is not lighter on memory than they are; the genuine wins are the download size, the installed footprint, and the format breadth.

*Measured: ViewRight 0.1.3, Windows 11, same machine, one document open, full process-tree working set. 2026-06-13. Historical, not re-measured for current releases. The Typora, Obsidian and Adobe Acrobat rows are third-party figures that cannot be verified from this repository.*

---

## Features

**Markdown rendering**
- Semantic block detectors: callouts, FAQ sections, step-by-step lists, rich tables, and comparison blocks render as designed components, not raw HTML.
- Smart quotes and dashes, balanced headings, footnotes with back-links, heading anchors (GFM-compatible), and a floating outline with scroll-spy.
- Syntax highlighting via Shiki. Math via KaTeX. Diagrams via Mermaid.
- Toggle between rendered preview and source (CodeMirror 6 editor).

**Find**
- Unified find bar across Markdown, HTML, PDF, and DOCX — same Ctrl+F, same keyboard.
- Match-case and whole-word toggles. F3 / Shift+F3 to step matches.
- Cross-document search across the open tabs that are currently loaded (warm). Tabs the app has released are not searched (`src/app/useSearchController.tsx:40`).

**Tabs and sessions**
- Keep-alive tabs: recently used tabs stay mounted, up to a budget of 8 (heavy formats such as PDF, DOCX, HTML and images count double), so returning to them is fast. Older tabs are released and rebuilt when you return (`src/app/tabMountPolicy.ts:27`).
- Session restore: reopen ViewRight and your tabs come back, including unsaved drafts.
- Pin files and folders to the Pinned section of the Explorer sidebar (`src/app/sidebar/explorer/ExplorerSections.tsx`).

**Images**
- Folder paging: open an image and use the arrow keys or the ← / → chevrons to step through every image in the same folder.
- Crop, rotate, add text overlay, and export.

**PDF**
- Scanned pages (JBIG2, JPEG2000, color-managed) render natively.
- Thumbnails, outline / bookmarks, text layer, page rotation, zoom, print, and password support.
- Restores your last scroll position when you reopen a file.
- Edit PDF mode: click existing text to change it, or click to add new text, with font embedding. Edits are saved only after the result is verified; a failed save writes nothing.
- Annotations: FreeText, ink, highlight, and stamp, sharing one undo history with text edits.
- OCR for scanned pages (per page or whole document), making recognized text searchable.
- Not built: paragraph reflow, form filling, page insert/delete/reorder, image/vector object editing, right-to-left and complex-script text shaping.

**Command palette**  Ctrl+Shift+P

**Four themes** (Paper is light; Black & Grey, Copper and Obsidian are dark), an Auto setting that follows the OS, and eight accent colors.

**Drag and drop** — drop files onto the window to open them.

---

## Privacy and file access

ViewRight uses a **PathBroker**: the app can only read files you explicitly open. There is no blanket disk access. The Rust backend generates an opaque token per file; the renderer never sees raw filesystem paths.

No cloud service, no account, no analytics, and no remote telemetry. What the app keeps on your device is a local database (recent and pinned files, session tabs, settings) and an optional local diagnostics log that is on by default and can be turned off in Settings.

Local documents stay on the device. The app makes network requests only on these named paths:
- Update checks: when you press Check for updates in Settings, and at launch only if you turn on Auto-check (off by default). They contact `api.orthiclabs.com` for the release manifest and release status. If the in-app update fails, the manual fallback points to the public installer on Cloudflare R2.
- License activation and refresh: only after you enter a purchased license key. They send the key, the app version and a pseudonymous device identifier to `viewright.cc`.
- Web content you point the app at: Open URL previews (any http or https address, including localhost), external links followed from a document (opened in your system browser), and remote images, scripts, styles or fonts referenced by Markdown, HTML or Interactive HTML content you open. Safe HTML preview injects a no-network content security policy.
- Windows install: the installer downloads Microsoft's WebView2 bootstrapper if WebView2 is missing.

Opening, editing, and saving your own local files does not require a network connection.

---

## Install — Windows

**Current Windows installer: signed Windows installer, Windows 10/11, x64**

The Windows installer is built through the local `pnpm build:exe` release path and signed after packaging. SmartScreen reputation can still warm up for a newly signed publisher, so verify the file hash from the release evidence before running a fresh installer.

Use the SHA-256 listed in the release evidence for the exact asset you download.

Verify before running:
```powershell
Get-FileHash .\ViewRight_<version>_x64-setup.exe -Algorithm SHA256
```

The project config sets no minimum Windows version, so Windows 10 and 11 is the documented range, not one this repository enforces. If WebView2 is missing, the installer downloads Microsoft's bootstrapper (see above).

---

## Install, macOS

The macOS installer is a universal DMG (Apple silicon and Intel), signed with a Developer ID certificate and notarized through `pnpm build:mac`. The project config sets no minimum macOS version, so this repository does not pin a supported range.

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

- **macOS**: signed, notarized universal DMG builds ship through `pnpm build:mac`, and `state.md` records published macOS patch releases (for example 0.1.111). Installed-app acceptance of the current source on Mac and Windows is still open (`PENDING.md` row 10).
- **Broader PDF editing** — paragraph reflow, form filling, and page insert/delete/reorder. Not yet built.
- **Windows reputation warm-up** — keep release evidence current while SmartScreen reputation builds on the signed publisher identity.
- **Regex find and filesystem-wide search** — not yet built.

---

## Verification

Before a release handoff, broad audit closeout, or installer build, run:

```powershell
pnpm verify
```

That command runs the canonical gate: TypeScript, lint, the edge and browser end-to-end suites, named regression guards, the font check, the Vite build, the module-graph and macOS file-association checks, Rust fmt/check/test/clippy, and a production dependency audit.

---

## Deployment / Hosting

**Marketing site:** Qwik SSR app in the RightSites repository (`rightsites/viewright`), served by PM2
(`viewright-site`, port 4212). Cloudflare provides DNS/proxy/CDN in front of Hetzner, not Cloudflare
Pages hosting (removed). Do not use `wrangler pages deploy` for the site.

**Licensing / checkout:** the unified RightApps API on Hetzner (PM2 process `rightsites-api`, port 3301, source in `rightsites/packages/api`), plus the shared
license-gate Worker in the `rightapps` repo (not verified from this checkout).

**Remaining standalone Cloudflare Workers (NOT site hosting):** `functions/releases/latest.json.ts`
is a thin-proxy Worker still in the live request path forwarding the Tauri updater manifest to
RightApps on Hetzner — legacy compatibility endpoint, decommission after old installed app versions
age out. `functions/api/checkout/intent.ts` is retired and only 303-redirects to `store.viewright.cc/checkout` (superseded by
RightApps direct). `functions/_lib/` provides shared CORS/rate-limit helpers for the above.
`workers/waitlist/` is a separate Cloudflare Worker for email waitlist signups. None of these
constitute site hosting. The per-app license Workers (`functions/api/licenses/`) have been removed.

---

## Links

- [viewright.cc](https://viewright.cc) — product site
- [Privacy Policy](https://viewright.cc/privacy)
- [Terms of Service](https://viewright.cc/terms)

---

## License

Proprietary. See [LICENSE.md](LICENSE.md).

Copyright © 2026 Adrian D'Souza. All rights reserved. Not open source.
