# Evaluation: Ondine WASM for editable Mermaid diagrams (#378)

Status: desk research, 2026-11-03. Nothing below was run locally. Prior study: bogusyogi/claude `docs/architecture/2026-10-20-viewright-fx0-ondine-study.md`.

## What it is (verified from upstream sources)

- [wevm/ondine](https://github.com/wevm/ondine): a Rust Mermaid compiler, repo created 2026-10-18, last push seen 2026-10-31, about 440 stars. npm `ondine` 0.0.3 (modified 2026-10-20), licence MIT (LICENSE file and npm metadata; GitHub's licence API reports NOASSERTION, so re-check the file when pinning).
- It does not run Mermaid. It follows the syntax of Mermaid 12.1.0; layout and drawing are its own ([FAQ](https://ondine.sh/docs/introduction/faq.md)). Unported diagram types throw `RenderError` `unsupported-diagram`.
- Mermaid themes, front matter and `%%{init}%%` do not apply; colour comes from `--ondine-*` CSS properties.
- In-browser use: `ondine/compiler/wasm`, about 1 kB gzip glue plus an `all.wasm` of about 630 kB gzip; `render()` is synchronous; the caller supplies the module ([browser guide](https://ondine.sh/docs/guides/browser.md)).
- Upstream claims the output has no scripts, handlers or external references. That is a vendor claim.

## What ViewRight does today

- `src/documents/markdown/MermaidBlock.tsx`: lazy `import("mermaid")` (package.json pins `mermaid` 12.2.0), one global render queue, `securityLevel: "strict"`, `theme: "base"` with themeVariables read from ViewRight tokens, re-render on theme change, cancel checks before and after the async import.
- `htmlLabels: true` so Mermaid's bundled KaTeX can emit MathML; `mermaidSvgSanitize.ts` (DOMPurify with a MathML and XHTML label allowlist) narrows the SVG before injection; SVG size is bounded and fitted.
- Export snapshots keep `mermaid` classes and add SVG titles (`exportSnapshotDom.ts`); a resource census tracks mounted Mermaid blocks (`markdownResourceLifecycle.ts`).
- Diagram source editing (`MarkdownMermaidEditor.tsx`, `mermaidModel.ts`) edits text and is renderer-independent.

## Fit and risks against the issue's test list

| Test | Assessment |
|---|---|
| Syntax coverage | Targets 12.1.0; ViewRight ships 12.2.0. Per-type port status is unverified; fixtures are needed. |
| Math labels | Unknown. Today's path depends on Mermaid's KaTeX plus a MathML allowlist; no documented Ondine equivalent was seen. Likely gap. |
| Themes | Different model (CSS properties, not themeVariables). The token mapping and dark-mode re-render would be rewritten. |
| SVG sanitization | Pass Ondine output through the existing sanitizer regardless of the vendor claim. |
| Export | Appearance differs from Mermaid, so exported HTML and PDFs change. CSS-variable colours must be resolved for standalone export. |
| Latency / memory | 630 kB gzip WASM versus a lazy Mermaid chunk. Synchronous render blocks the main thread unless run in a Worker (the issue's plan). Upstream benchmarks are not local evidence. |

Cancellation: a synchronous call cannot be cancelled mid-render; a Worker needs terminate-and-recreate.

## Licence and supply chain

MIT; the browser path needs no hosted service (the optional GitHub image Worker must not be used). Version 0.0.3 of a two-week-old project: pin an exact version, vendor the `.wasm` with a recorded hash, and review the Rust sources and build script before shipping a binary. RightKit rule (AGENTS.md): capabilities live in RightKit packages and `rustright owns <capability>` runs before building one, so a diagram renderer would be adopted as a RightKit package, not app-local code. `docs/rules/rightkit.md`, which AGENTS.md cites, is absent from this checkout; the rule is taken from the AGENTS.md summary only.

## RECOMMENDATION: defer

Do not adopt and do not prototype yet. Reasons: a pre-1.0 project days old; themes and `%%{init}%%` are intentionally unsupported, which breaks ViewRight's theme-token path; math-label parity is unestablished; visible output changes for every existing diagram. The issue's own condition stands: keep the current renderer until parity passes.

The one measurement that would change this: render every Mermaid block in ViewRight's fixtures (`src/documents/markdown/fixtures` plus real documents) through Ondine and count unsupported diagrams and math-label diagrams. If at least 95 percent render without error and math labels are absent or handled, prototype behind a flag in a Worker.

## What we did not measure

Syntax parity on any fixture; math rendering; sanitizer behaviour on Ondine SVG; cold or warm latency; memory; bundle impact; UI responsiveness; export fidelity; WebView2 and WKWebView compatibility. Upstream pages and the npm registry were read, not exercised.
