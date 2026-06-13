# View**Right**

One app for Markdown, DOCX, HTML, images, and PDF — local-first, Windows, no account required.

![ViewRight](docs/launch/assets/viewright-hero.png)

---

## What it is

ViewRight is a native Windows desktop document editor and viewer. It opens the formats you actually work with, without requiring a different app for each one.

| Format | Edit | View |
|---|---|---|
| Markdown / MDX | ✓ | ✓ |
| Plain text | ✓ | ✓ |
| HTML | ✓ | ✓ |
| DOCX | ✓ (experimental) | ✓ |
| Images (PNG, JPG, WebP, GIF, BMP, SVG, AVIF, ICO) | Crop · rotate · text overlay · export | ✓ |
| PDF | — | ✓ (read-only; annotations not yet built) |
| Text / code files (JSON, YAML, TS, SQL, Python, …) | ✓ (plain source) | ✓ |

PDF viewing is read-only. No annotation layer yet. DOCX editing is functional but real-world fidelity is still being tested on complex tables, images, and tracked changes.

---

## Small download — here is why

ViewRight uses [Tauri](https://tauri.app), which means the installer ships only the app, not a bundled copy of Chromium. It uses the **WebView2 runtime already installed on your Windows machine** (ships with Windows 10/11 and updates silently via Windows Update).

The result:

| | Download / installer | Installed footprint | RAM — one doc open |
|---|---|---|---|
| **ViewRight 0.1.0** | **7.2 MB** | **~12 MB** | 538 MB (md) · 848 MB (PDF) |
| Typora | ~120 MB | 326 MB | 503 MB (md) |
| Obsidian | ~130 MB | 350 MB | 625 MB (md) |
| Adobe Acrobat | ~900 MB online installer | 1,895 MB | ~1,100 MB (PDF) |

**RAM is comparable to other modern editors.** All three — ViewRight, Typora, and Obsidian — run on a Chromium-based engine. ViewRight is not lighter on memory than they are; the genuine wins are the download size, the installed footprint, and the format breadth.

*Measured: Windows 11, same machine, one document open, full process-tree working set. 2026-06-13.*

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

**PDF viewer**
- Scanned pages (JBIG2, JPEG2000, color-managed) render natively.
- Thumbnails, outline / bookmarks, text layer, page rotation, zoom, and password support.
- Restores your last scroll position when you reopen a file.

**Command palette**  Ctrl+Shift+P

**Eight themes** — four dark, four light, plus Auto (follows OS).

**Drag and drop** — drop files onto the window to open them.

---

## Privacy and file access

ViewRight uses a **PathBroker**: the app can only read files you explicitly open. There is no blanket disk access. The Rust backend generates an opaque token per file; the renderer never sees raw filesystem paths.

No cloud. No account. No analytics. No telemetry. No background processes.

The only outbound network calls are:
- An update check when you open the About page (or on launch if update access is licensed).
- A license activation call to `viewright.cc` if you purchase lifetime update access.

Neither call happens without your action or knowledge.

---

## Install — Windows

**Current build: 0.1.0 beta, Windows 10/11, x64**

> **SmartScreen warning.** The installer is unsigned in this beta. Windows will show "Windows protected your PC." Click **More info → Run anyway** to proceed. This will go away when the release build is signed.

[Download ViewRight_0.1.0_x64-setup.exe](https://github.com/adrdsouza/viewright/releases/latest)

**SHA-256 (installer):** `DDFB18CEB196AE32DF60C4F615C997DC62A648BFF965302A15AD2F77D27FB04B`  
**SHA-256 (installed exe):** `ABDE5CBE750EC7530449F409D945FEECB1E9C17BC307A9FDE3541F0FD0BD4BE6`

Verify before running:
```powershell
Get-FileHash .\ViewRight_0.1.0_x64-setup.exe -Algorithm SHA256
```

WebView2 ships with Windows 10 (20H1+) and Windows 11. If it is missing for any reason, Windows will prompt you to install it.

---

## Pricing

**The app is free, with all features, forever.** No trial. No feature gate. No account.

The paid product is **lifetime update access** — pay once, receive every future version. The free app keeps working forever without a license.

> **Recommended pricing (pending final lock):**
> - Personal: ~$29 one-time · founders price ~$15 · 2 devices
> - Household: ~$59 one-time · founders price ~$39 · 5 devices

For comparison: Adobe Acrobat runs $156–240/yr. Typora is $15 one-time (15-day trial, then paid).

---

## Roadmap

The following are under active consideration. Nothing here is a commitment.

- **macOS** — a build compiles and produces a `.dmg`; Gatekeeper signing and notarization are the remaining gate. Not yet publicly distributed.
- **PDF annotations** — highlights, comments. Not yet built.
- **Signed Windows installer** — removes the SmartScreen prompt on release builds.
- **Regex find and filesystem-wide search** — not yet built.

---

## Links

- [viewright.cc](https://viewright.cc) — product site
- [Privacy Policy](https://viewright.cc/privacy)
- [Terms of Service](https://viewright.cc/terms)

---

## License

Proprietary. See [LICENSE.md](LICENSE.md).

Copyright © 2026 Adrian D'Souza. All rights reserved. Not open source.
