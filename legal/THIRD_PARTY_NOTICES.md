# ViewRight Third-Party Notices

**Notice version 1.0 · Effective July 16, 2026**
**Product:** ViewRight 0.1.120 for Windows and macOS
**Publisher:** Rotten Hand LLC, doing business as Orthic Labs

Build provenance: ViewRight 0.1.168; supported targets `x86_64-pc-windows-msvc`, `aarch64-apple-darwin`, and `x86_64-apple-darwin`.
inputs: `pnpm-lock.yaml` sha256=`7151a96e8f5917b76f866b07c9fe769024eea69738cab3a9e36c2c467563f4b5`; `src-tauri/Cargo.lock` sha256=`a79935c1b77680d87fcc39e405f6d9df201ba85364d7adc8487162f6565f0128`.
generated-by=`@rightkit/legal` notice contract 1 plus `cargo-about 0.9.1` and `pnpm licenses list --prod`.

ViewRight's own source is licensed under the Apache License 2.0. It includes or vendors third-party software, fonts, and packages, which are licensed under their own terms.

## Machine-generated dependency appendices

- `THIRD_PARTY_RUST_LICENSES.html` — target-filtered Rust dependency names, versions, license selections, and full license texts; sha256=`70ddddd720831af89aff3d84bdc63f357ad95d20a9b664c39fbfe9c10054f2ed`.
- `THIRD_PARTY_NPM_LICENSES.html` — production npm package names, versions, declared licenses, and packaged license/notice files (a small number of long-standing utility packages that ship no license file of their own are covered by the standard published text for their declared SPDX license, clearly labeled as such in that entry); sha256=`d3f252aceab447a3b37e6d266fbf85f0a686a6d0bcdf02f2ce97ad1d2de1250e`.

The `@rightkit/*` packages are RightKit components under `MIT OR Apache-2.0`; each carries its own license files, and they are intentionally excluded from the third-party appendices.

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

## Source code of copyleft components

The components below are used unmodified by ViewRight. Their license texts are in the appendices above, and the source of the exact version used is available, at no charge, from these addresses.

**elkjs 0.9.3**, Eclipse Public License 2.0. It is compiled from the Eclipse Layout Kernel (ELK).

- elkjs: <https://github.com/kieler/elkjs/tree/0.9.3>
- ELK 0.9.1: <https://github.com/eclipse-elk/elk/tree/v0.9.1>
- The ELK change that elkjs 0.9.3 adds to 0.9.1: <https://github.com/eclipse-elk/elk/pull/955>

**Rust crates**, Mozilla Public License 2.0:

- cssparser 0.37.0: <https://static.crates.io/crates/cssparser/cssparser-0.37.0.crate>
- cssparser-macros 0.7.1: <https://static.crates.io/crates/cssparser-macros/cssparser-macros-0.7.1.crate>
- selectors 0.38.0: <https://static.crates.io/crates/selectors/selectors-0.38.0.crate>
- option-ext 0.2.0: <https://static.crates.io/crates/option-ext/option-ext-0.2.0.crate>
- dtoa-short 0.3.5: <https://static.crates.io/crates/dtoa-short/dtoa-short-0.3.5.crate>

`webpki-roots` 1.0.11 carries Mozilla's root certificate data under the Community Data License Agreement Permissive 2.0; the agreement's text is in the Rust appendix.

Where a component offers a choice of license, ViewRight takes: Apache-2.0 for `dompurify`, and MIT for `jszip` and `pizzip`.

## Fonts

ViewRight ships six self-hosted, offline font families under `public/fonts/`:

- **Inter**, **Newsreader**, **Source Serif 4**, **Spline Sans Mono**, and **JetBrains Mono** — SIL Open Font License 1.1, distributed via Google Fonts (<https://fonts.google.com>).
- **Geist** — SIL Open Font License 1.1, distributed via the Vercel `geist-font` repository (<https://github.com/vercel/geist-font>).

The generic SIL OFL 1.1 license text covering the six families above is bundled at `third-party/SIL_OFL_1.1.txt`, sha256=`ebc109078c06f79af74cf2b27454c262830d12a65749f0e2bf25d1ac1db7a02a`. Each font remains governed by its own copyright, held by its respective project authors; this notice does not restate every family's individual copyright line.

Third-party names and marks identify their respective components and do not imply endorsement. If an accompanying file conflicts with this summary, the accompanying third-party license controls.
