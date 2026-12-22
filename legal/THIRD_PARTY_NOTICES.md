# ViewRight Third-Party Notices

**Notice version 1.0 · Effective July 16, 2026**
**Product:** ViewRight 0.1.120 for Windows and macOS
**Publisher:** Damned Ventures LLC

Build provenance: ViewRight 0.1.165; supported targets `x86_64-pc-windows-msvc`, `aarch64-apple-darwin`, and `x86_64-apple-darwin`.
inputs: `pnpm-lock.yaml` sha256=`c40154a937093f8f1c7e7091069b804bcad01295f8c0874933169ecfda4de78f`; `src-tauri/Cargo.lock` sha256=`8def3f393a672183a299a52934a72c36d2b2b0f2f086f2c7628297a1b7f378cf`.
generated-by=`@rightkit/legal` notice contract 1 plus `cargo-about 0.9.1` and `pnpm licenses list --prod`.

ViewRight includes or vendors third-party software, fonts, and packages. Those components are licensed under their own terms, not the Right Suite Desktop License. Nothing in the ViewRight EULA restricts rights granted by an applicable third-party license.

## Machine-generated dependency appendices

- `THIRD_PARTY_RUST_LICENSES.html` — target-filtered Rust dependency names, versions, license selections, and full license texts; sha256=`514a18fb05714779379f354061e197e248920ef41685ecd6344f126bfb16f3d5`.
- `THIRD_PARTY_NPM_LICENSES.html` — production npm package names, versions, declared licenses, and packaged license/notice files (a small number of long-standing utility packages that ship no license file of their own are covered by the standard published text for their declared SPDX license, clearly labeled as such in that entry); sha256=`160b40ba16a1e5c9b375527e040c2c1db8b63e9fddbf6f881e69ef32c85e764f`.

Internal `@rightkit/*` packages are Damned Ventures LLC / RightKit proprietary and open-tooling components tracked separately and are intentionally excluded from the third-party appendices.

## Vendored document editor (Eigenpal)

ViewRight's DOCX editing surface (`src/documents/docx/`) is built on a vendored fork of the Eigenpal document-editor packages, tracked in this repository at `vendor/docx-editor/` for reproducibility (`@eigenpal/docx-editor-core`, `@eigenpal/docx-editor-react`, `@eigenpal/docx-editor-i18n`, `@eigenpal/docx-editor-agents`). These packages are licensed under the **Apache License 2.0**. The full license text is bundled at `third-party/EIGENPAL_APACHE_2.0.txt`, sha256=`4d6b9894fdbf8d8e99b185db108c42e1929961d265a0384e9bcaba9d6a75e88c`.

## PDF and document rendering

- **pdf.js** (`pdfjs-dist`) — Apache License 2.0, © Mozilla Foundation. Runs fully offline; the worker and WASM decoders (JBIG2, OpenJPEG, qcms) ship with the app and are served from a bundled path, never a CDN. Covered by the npm appendix above.
- **Shiki**, **KaTeX**, **Mermaid**, **docxtemplater**, **PizZip**, **ProseMirror**, **Fabric.js**, and the remark/rehype/unified Markdown/MDX toolchain — each MIT or a compatible OSI license, covered by the npm appendix above.

## Native runtimes and storage

- **rusqlite** / **SQLite** — SQLite itself is public domain; the `rusqlite` Rust binding is MIT-licensed. Covered by the Rust appendix.
- **Tauri**, **wry**, **tao**, and the Windows/macOS platform crates (`windows`, `webview2-com`, `objc2`, `objc2-app-kit`, `objc2-foundation`) — MIT/Apache-2.0. Covered by the Rust appendix.
- **keyring-core** and the platform keyring-store crates (`windows-native-keyring-store`, `apple-native-keyring-store`, `zbus-secret-service-keyring-store`) — MIT/Apache-2.0. Covered by the Rust appendix.
- Every other Rust and npm package in the built dependency closure — the exact target/production appendices above are authoritative.

## Fonts

ViewRight ships eight self-hosted, offline font families under `public/fonts/`:

- **Sentient**, **Switzer**, and **Tanker** — Indian Type Foundry (ITF) Free Font License, distributed via Fontshare. Free for personal and commercial use, including embedding and self-hosting; may not be resold or redistributed as a standalone font product, and may not be renamed. The retrieved license page is bundled at `third-party/FONTSHARE_ITF_FFL.html` (sha256=`39fa3060200bbc04cf7164227f61b1d6d02c5fa4ae51a641bd7a0bf69fe48ea9`) and remains available at <https://www.fontshare.com/licenses/itf-ffl>. Each font is used unmodified and is not separately offered for download. Tanker is the wordmark-only face (locked 2026-07-16); Sentient and Switzer are selectable in-app reading/body fonts.
- **Inter**, **Newsreader**, **Source Serif 4**, **Spline Sans Mono**, and **JetBrains Mono** — SIL Open Font License 1.1, distributed via Google Fonts (<https://fonts.google.com>).
- **Geist** — SIL Open Font License 1.1, distributed via the Vercel `geist-font` repository (<https://github.com/vercel/geist-font>).

The generic SIL OFL 1.1 license text covering the six families above is bundled at `third-party/SIL_OFL_1.1.txt`, sha256=`ebc109078c06f79af74cf2b27454c262830d12a65749f0e2bf25d1ac1db7a02a`. Each font remains governed by its own copyright, held by its respective project authors; this notice does not restate every family's individual copyright line.

Third-party names and marks identify their respective components and do not imply endorsement. If an accompanying file conflicts with this summary, the accompanying third-party license controls.
