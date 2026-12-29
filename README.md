English · [简体中文](docs/i18n/README.zh-CN.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Português (Brasil)](docs/i18n/README.pt-BR.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [हिन्दी](docs/i18n/README.hi.md)

# ViewRight

**One window. Every document.** A local-first desktop app that opens, edits and searches Markdown, Word, PDF, HTML, images and text files, on Windows and macOS. No account, no cloud.

![ViewRight: one window, every document](docs/launch/assets/viewright-banner.png)

[Website](https://viewright.cc) · [Download](https://viewright.cc/downloads/) · [GitHub Releases](https://github.com/Orthic-Labs/viewright/releases/latest) · [Features in detail](docs/FEATURES.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

The table below describes version 0.1.170.

## What it opens

| Format | What you can do |
|---|---|
| Markdown, MDX | Read as a designed page; edit in place or in the source |
| Word (DOCX) | Read and edit, with comments, tracked changes, headers and footers in view (editing is experimental) |
| PDF | Edit existing text, add text, highlight, ink, stamp, fill forms, sign, rearrange and extract pages, OCR scanned pages |
| HTML | Interactive or script-free preview, block editing, source |
| Images (PNG, JPEG, WebP, GIF, BMP, SVG, AVIF, ICO, HEIC, TIFF) | View and page through a folder; crop, rotate, adjust, resize, add text, export |
| Text and code (TXT, JSON, YAML, CSV, logs, TS, Python, SQL and more) | Edit as plain text; tables for CSV, a tree for JSON, colours and folding for code |
| Web addresses | Open a page or a local dev server in a sandboxed tab |

## Highlights

- **Markdown that reads like a document.** Callouts, step lists, comparisons and FAQs render as components. Tables, footnotes, outline, code highlighting (Shiki), math (KaTeX) and diagrams (Mermaid). Page and source can sit side by side.
- **One find bar everywhere.** The same shortcut in every format, across open tabs, and through the text files of a folder.
- **Made for several files at once.** Tabs, two documents side by side, pinned files and folders, and session restore that brings back unsaved drafts.
- **Command palette** (Ctrl/Cmd+Shift+P), light and dark themes, nine accent colours.
- **A command line.** `viewright-cli info <file>` describes a file, `viewright-cli open <file>` opens it in the app, and `viewright-cli contract --json` describes both for scripts and agents.
- **A small download.** Built with [Tauri](https://tauri.app), so it uses the system web view (WebKit on macOS, WebView2 on Windows) instead of shipping a browser.

## What it does not do yet

- PDF: no paragraph reflow, page insert, image or vector object editing, or right-to-left and complex-script text shaping.
- DOCX: complex real-world files need more testing before you rely on them.
- No Linux, iOS or Android build.

## Privacy

Your documents stay on your computer. There is no account, analytics or telemetry. The app can only read what you open or choose; the Rust side checks every path. An optional diagnostics log stays on the device and can be turned off in Settings.

The app uses the network only for:

- update checks, when you ask for one (or at launch if you turn that on);
- web content you point it at: Open URL, links you follow from a document, and remote resources in Markdown or HTML you open (remote Markdown images stay blocked until you allow them);
- on Windows, downloading Microsoft's WebView2 during installation if it is missing.

## Install

Download installers from [GitHub Releases](https://github.com/Orthic-Labs/viewright/releases/latest) or [viewright.cc/downloads](https://viewright.cc/downloads/). Each release publishes signed installers and SHA-256 checksums.

- **macOS (Homebrew):**

  ```bash
  brew install --cask orthic-labs/tap/viewright
  ```

  Installs `ViewRight.app` and links `viewright-cli` onto your `PATH`. Upgrade with `brew upgrade --cask viewright`.
- **macOS (DMG):** Apple silicon (`aarch64`) DMG (`ViewRight_aarch64.dmg`), Developer ID signed and notarized (Intel macOS builds are currently deferred).
- **Windows:** x64 NSIS installer (`ViewRight_x64-setup.exe`) for Windows 10 and 11, Authenticode-signed. Adds `viewright-cli` to your user `PATH` on install and removes it on uninstall.

## Free and open source

The app is free with every feature, and every update is free: no licence, trial, feature gate or account.

## Building from source

You need Node.js, pnpm 12.29 or newer, the Rust toolchain named in `rust-toolchain.toml`, the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system, and `gate`, the build tool from [RustRight](https://github.com/bogusyogi/rustright).

```bash
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit                                # types
pnpm exec biome lint <changed files>                  # lint
gate preflight . --workspace src-tauri                # repository rules, formatting, lockfiles
gate build . --workspace src-tauri                    # Rust and frontend build
```

Behaviour is tested by journeys that drive the real app; see [docs/TESTING.md](docs/TESTING.md).

## How it is put together

The app is React and TypeScript over a Rust backend. Most of the logic lives in [RightKit](https://github.com/bogusyogi/rightkit), shared Apache-2.0 packages for the document editors, the file host, updates and settings. This repository holds what is specific to ViewRight: screens, styles, wording and configuration.

| Folder | What is in it |
|---|---|
| `src/` | Screens, styles, theme, wording |
| `src-tauri/` | Rust backend, the command-line tool and the Tauri configuration |
| `qa/` | Journey tests for the real app |
| `functions/`, `workers/` | Small Cloudflare functions for updates and the waitlist |
| `legal/` | Privacy notice and third-party notices |

## Security

Please report vulnerabilities privately; see [SECURITY.md](SECURITY.md).

## License

[Apache License 2.0](LICENSE); see also [NOTICE](NOTICE). Bundled third-party components keep their own licences, listed in [the third-party notices](legal/THIRD_PARTY_NOTICES.md). The ViewRight name and logos are not covered by the licence.

Made by [Orthic Labs](https://orthiclabs.com), a trading name of Rotten Hand LLC.
