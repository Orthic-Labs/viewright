# View**Right**

One app for Markdown, DOCX, HTML, images, and PDF — local-first, Windows and Mac, no account required.

![ViewRight](docs/launch/assets/viewright-hero.png)

*Screenshot from an earlier build; a current capture is pending. Callouts now render as admonitions, not literal `[!note]` text.*

---

## What it is

ViewRight is a native desktop document editor and viewer for Windows and Mac. It opens the formats you actually work with, without requiring a different app for each one.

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

ViewRight uses [Tauri](https://tauri.app), which means the installer ships only the app, not a bundled copy of Chromium. On Windows, it uses the **WebView2 runtime already installed on your machine** (ships with Windows 10/11 and updates silently via Windows Update). On macOS, it uses the system WebKit runtime.

The result (historical measurement from 0.1.3; current builds are larger — re-measure before quoting):

| | Download / installer | Installed footprint | RAM — one doc open |
|---|---|---|---|
| **ViewRight 0.1.3** | **7.2 MB** | **~12 MB** | 538 MB (md) · 848 MB (PDF) |
| Typora | ~120 MB | 326 MB | 503 MB (md) |
| Obsidian | ~130 MB | 350 MB | 625 MB (md) |
| Adobe Acrobat | ~900 MB online installer | 1,895 MB | ~1,100 MB (PDF) |

**RAM is comparable to other modern editors.** All three — ViewRight, Typora, and Obsidian — run on a Chromium-based engine. ViewRight is not lighter on memory than they are; the genuine wins are the download size, the installed footprint, and the format breadth.

*Measured: ViewRight 0.1.3, Windows 11, same machine, one document open, full process-tree working set. 2026-06-13. Historical — not re-measured for current releases.*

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
- Cross-document search across all open tabs.

**Tabs and sessions**
- Keep-alive tabs: switching tabs is instant — the document does not reload.
- Session restore: reopen ViewRight and your tabs come back, including unsaved drafts.
- Pin tabs to keep them from auto-closing.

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

**Eight themes** — four dark, four light, plus Auto (follows OS).

**Drag and drop** — drop files onto the window to open them.

---

## Privacy and file access

ViewRight uses a **PathBroker**: the app can only read files you explicitly open. There is no blanket disk access. The Rust backend generates an opaque token per file; the renderer never sees raw filesystem paths.

No cloud. No account. No analytics. No remote telemetry. No background processes.

Outbound network behavior is explicit and user-driven:
- Update checks and manual-release fallback checks when you use Settings -> Updates.
- License activation/update-access checks after you enter a purchased license key.
- Web preview, external links, remote Markdown/HTML assets, or Interactive HTML resources when you open content that points at the web.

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

WebView2 ships with Windows 10 (20H1+) and Windows 11. If it is missing for any reason, Windows will prompt you to install it.

---

## Pricing

**The app is free, with all features, forever.** No trial. No feature gate. No account.

The paid product is **lifetime update access** — pay once, receive every future version, no subscription. The free app keeps working forever without a license.

| Plan | Price | Founders | Devices |
|---|---|---|---|
| **Personal** | $39 one-time | $29 | 3 |
| **Household** | $59 one-time | $39 | 5 |

For comparison: Adobe Acrobat runs $156–240/yr. Typora is $15 one-time (15-day trial, then paid).

---

## Roadmap

The following are under active consideration. Nothing here is a commitment.

- **macOS** — signed, notarized local DMG builds are wired through `pnpm build:mac`; remaining work is release dogfood and publication hygiene, not Developer ID setup.
- **Broader PDF editing** — paragraph reflow, form filling, and page insert/delete/reorder. Not yet built.
- **Windows reputation warm-up** — keep release evidence current while SmartScreen reputation builds on the signed publisher identity.
- **Regex find and filesystem-wide search** — not yet built.

---

## Verification

Before a release handoff, broad audit closeout, or installer build, run:

```powershell
pnpm verify
```

That command runs the canonical gate: TypeScript, Vitest, named regression guards, Vite build, site preflight, Rust fmt/check/test/clippy, and production dependency audit.

---

## Deployment / Hosting

**Marketing site:** Qwik SSR deployed to Hetzner (`~/sites/viewright/qwik`), served by PM2
(`viewright-site` process). Cloudflare provides DNS/proxy/CDN in front of Hetzner — not Cloudflare
Pages hosting (removed). Do not use `wrangler pages deploy` for the site.

**Licensing / checkout:** unified RightApps API on Hetzner (`rightapps-api` pm2 :3301), plus the shared
license-gate Worker in the `rightapps` repo.

**Remaining standalone Cloudflare Workers (NOT site hosting):** `functions/releases/latest.json.ts`
is a thin-proxy Worker still in the live request path forwarding the Tauri updater manifest to
RightApps on Hetzner — legacy compatibility endpoint, decommission after old installed app versions
age out. `functions/api/checkout/intent.ts` is the checkout-intent proxy (legacy; superseded by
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
