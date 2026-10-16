> Historical (2026-08-24). Current state: docs/FEATURES.md.

# ViewRight — Native Format Acceptance Evidence

**Status:** macOS acceptance recorded; Windows/WebView2 not run
**Date:** 2026-08-22
**Audit baseline:** `eb11e3a596408965a8f86681980f78e4e0c5fd2f`
**Architecture closure:** `86ff097b92192b33d346df66473532ad3dbe6746`
**Latest verified implementation:** `bc484ed3e393e7e9483a2c0cfdc1bb4bc0ea60e8`
**Status authority:** `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md`
**Rich-editing specification:** `09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md` (interaction clauses superseded by `14-CONTINUOUS-RICH-EDITING-AMENDMENT.md`)
**Open native gates added 2026-08-22:** `14` CE-9 installed-native continuity acceptance (ordinary Markdown code/table in-place editing, HTML in-flow editor) and `15-MACOS-MARKDOWN-FILE-ASSOCIATION-CONTRACT.md` native test matrix A–E (Typora coexistence). Neither is claimed here yet.

---

# 1. Scope & environment

This record closes requested automated plus real native macOS acceptance after architecture work in
`86ff097b`. It records failures honestly rather than converting unrun coverage into PASS.

```text
OS: macOS 26.6.2 (25G83)
Hardware: MacBook Air (MacBookAir10,1), Apple M1, 8 GB RAM, arm64
Native runtime: Tauri + WKWebView
Dev acceptance binary SHA-256:
  cf692418147ce490cbebfe243e54dd71724bdac9f643b6ade9b68001b16b5f74
```

Production ViewRight data was hashed before native work. Native development acceptance used isolated
bundle identifier `app.viewright.bench.native-86ff097b`; final production-state comparison is recorded
in section 7.

# 2. Automated evidence

| Gate | Result | Evidence |
|---|---|---|
| Full JS verification | PASS | 225 files, 1,756 tests; no skip/only/todo; typecheck, build, format graph, regression guards, font checks, DOCX fidelity all pass |
| Focused changed surfaces | PASS | Markdown, HTML, DOCX, PDF; 5 rich-editing/DOCX files = 105 tests, DOCX truth = 17 tests, PDF search regression included |
| Functional browser QA | PASS | Markdown, TXT, HTML, Image routes |
| HTML browser acceptance | PASS | H1→H2 live edit, source isolation, Cancel/Done, structure, attributes, link controls, toolbar geometry |
| Rust | PASS | post-upgrade format, check, regression guard, 149 unit + 2 contract tests, doc tests, clippy with warnings denied |
| EigenPal currency | PASS | matched core/react/i18n/agents vendor set `1.9.0`; currency gate reports `behind:false`; bridge guard, 26 focused DOCX tests, 24/24 fidelity, typecheck, build, & module graph pass |
| Production dependencies | PASS | `pnpm audit --prod`: no known vulnerabilities |
| Full dependency audit | PASS | root plus `workers/waitlist`: no known vulnerabilities after full package refresh |
| Package currency | PASS | root pnpm zero-outdated; waitlist zero-outdated; EigenPal legacy line current at `1.9.0`; Cargo update applied 179 lockfile changes & managed verification passed |

Resource stress telemetry from full JS verification:

```text
live resource plateau: 2
remounts: 2
p50: 7.2745 ms
p95: 15.2123 ms
max: 20.722 ms
heap delta: 85,506,040 bytes
```

Dedicated tests also exercise a mixed ten-tab MDX/Web lifecycle plateau, exact document ownership,
blocked own-origin Web URLs, & release-to-zero behavior.

# 3. Native macOS format matrix

| Format | Fixture / action | Actual result | Status |
|---|---|---|---|
| Markdown | `.gstack/qa-reports/native-86ff097b/fixtures/acceptance.md`; first paint, heading/marks, table cell, toolbar-triggered whole-table edit, More/source, code block, Cancel/Done | Rendered immediately. Toolbar-triggered whole-table overlay stayed contained at full width. Cancel restored `Alpha/42/Beta/84`; Done changed only requested cell while preserving right-aligned multirow data. Source remained stable. This receipt did not exercise cell double-click; that gap was corrected later in source plus physical-pointer browser QA. | PASS |
| HTML | `.gstack/qa-reports/native-86ff097b/fixtures/acceptance.html`; normal view, double-click authoring, zoom/resize, H1→H2, Cancel/Done, properties | Authoring row appeared below app chrome only while editing. Overlay tracked iframe after resize. Live heading changed without mutating canonical iframe until Done; Cancel restored source. Properties exposed id/class/data attributes plus source target. | PASS |
| TXT | UTF-8 + Windows-1252 fixtures; find, replace, undo/redo, wrap, save | Find returned 1/1; replace, undo, redo, wrap toggle, save worked. Windows-1252 text rendered correctly with preservation warning. | PASS |
| Image | `image-a.png` + `image-b.png`; rotate each, tab switch, undo/redo | Independent path-keyed histories survived tab switches; undo/redo controls tracked active image state. | PASS |
| DOCX | corpus fixtures 01, 08, 10, 11, 13; nested table edit/save, header/footer, image, tracked insertion | Nested table, header, image, tracked insertion, save, & reopen paths rendered. Edited nested content persisted. | PASS |
| MDX | `docs/dogfood/MDX-COVERAGE-DOGFOOD.mdx`; Preview + Source | Compiled Markdown, table, math, code, Mermaid fallback, JSX builtins, relative TSX, child MDX, & data SVG without compile/runtime error. Source switched to CodeMirror. | PASS |
| Web | `https://example.com`; reload, mobile viewport, inspector, blocked own-origin | Content loaded/reloaded, viewport mode retained content, WebKit Inspector opened, own app origin was rejected without mounting iframe resource. | PASS |
| PDF | ordinary 40-page, scan-heavy 36-page, password-protected; paging, persisted page, search, unlock | Page navigation/persistence worked; wrong password failed; correct password unlocked. Native search fix returned `Benchmark` 1/40 through streamed PDF.js text. | PASS / native gates below |

Representative screenshots live in `.gstack/qa-reports/native-86ff097b/`, including:

- `mac-dev-markdown-whole-table-editor-pass.jpeg`
- `mac-dev-html-authoring-row-resized-fixed.jpeg`
- `mac-dev-docx-header-footer.jpeg`
- `mac-dev-docx-nested.jpeg`
- `mac-dev-image-b-two-edits.png`
- `mac-dev-pdf-ordinary.jpeg`

# 4. DOCX external-reader evidence

Microsoft Word was not installed, so it was not claimed as exercised. LibreOffice Dev 26.8 alpha was
used as independent external reader.

- Edited nested-table document converted to PDF/TXT & retained both edited outer text plus `Nested cell`.
- No-op save repacked bytes, as expected, while external-reader text retained all three plain paragraphs.
- Original corpus fixtures 01, 08, 10, 11, & 13 converted successfully to PDFs under
  `.gstack/qa-reports/native-86ff097b/libreoffice-docx/`.

# 5. Mixed-tab & resource behavior

One native dev session held more than twenty Markdown, HTML, Image, TXT, DOCX, MDX, Web, & PDF tabs
while remaining responsive. Observed process memory during this session was approximately 45 MB for
app process plus 16.8 MB GPU, 6.6 MB networking, & 35.6 MB WebContent helpers. Helper attribution is
based on matching process start time, so these values are diagnostic rather than contractual limits.

Automated lifecycle tests provide deterministic ownership/release proof, including mixed ten-tab
MDX/Web stress, intrinsic-heavy active/previous retention, bounded live mounts, & zero-resource blocked
Web URL behavior.

# 6. Explicit remaining gates

| Gate | Status | Reason / retained requirement |
|---|---|---|
| Windows/WebView2 native matrix | NOT RUN | No Windows native run was requested for this execution environment; do not infer parity from macOS |
| PDF Windows custom-range threshold buffer | DEFERRED / MEASURE | Retain plan buffer until Windows measurements exist |
| PDF outline native interaction | NOT RUN | No verified outline-bearing fixture was exercised in recorded native session |
| PDF macOS print dialog completion | PARTIAL | App print action route was invoked; OS print dialog completion was not observable through test driver |
| Microsoft Word external-reader reopen | NOT RUN | Word unavailable; LibreOffice result recorded instead |

# 7. Unsigned package & state isolation

The unsigned/unnotarized package attempt compiled the release binary, then failed during bundling
because Tauri looked for a non-managed target path. User stopped this build before any retry. No
package artifact was accepted or launched. Final hashes matched for the durable database, event log,
& retained recovery database files;
SQLite WAL/SHM hashes differed from the initial snapshot.

# 8. Acceptance disposition

Mac native acceptance passes for requested format behaviors except explicit PDF outline/print-dialog
gates above. Windows remains NOT RUN. `10` remains status authority; this file supplies evidence only.

# 9. 2026-08-23 native-gate rerun

Isolated fixtures plus pre-action LaunchServices state were captured under
`.gstack/qa-reports/native-qa-2026-08-23/`. Built association declarations passed
`VIEWRIGHT_BUILT_APP=/tmp/ViewRight-native-qa-20260823.app pnpm verify:mac-assoc`.

Contract 14 Markdown CE-9 is **PASS** in macOS WKWebView. Physical native actions verified in-flow
ordinary fenced-code editing, compact language changes with selection preservation, exact undo,
native table editing/transactions without an overlay or duplicate grid, table-rail overflow, plus
in-flow protected Mermaid Cancel/Done behavior. Receipt:

```text
.gstack/qa-reports/native-qa-2026-08-23/ce9-markdown-native.json
```

Contract 15 scenario C is **PASS**. An explicit ViewRight default action used public `NSWorkspace`
APIs; post-action verification reported both `net.daringfireball.markdown` &
`io.typora.markdown` resolving to `/Applications/ViewRight.app` (`app.viewright`). Finder
double-click opened fresh `.md`, fresh `.markdown`, & existing `.md` fixtures in ViewRight. All
fixtures resolved as canonical Markdown & had no per-file `OpenWith` override. Legacy role-specific
`LSHandlers` records remain diagnostic; public NSWorkspace results plus observed opens are
authoritative. Receipts:

```text
.gstack/qa-reports/native-qa-2026-08-23/contract15-scenario-c-native.json
.gstack/qa-reports/native-qa-2026-08-23/contract15-current-md.json
.gstack/qa-reports/native-qa-2026-08-23/contract15-current-markdown.json
```

That earlier partial matrix was superseded on 2026-08-24 by installed 0.1.99 acceptance. Scenarios
A–E are **PASS** with real app lifecycle events & Finder opens: ViewRight-only install, Typora
installed afterward, explicit ViewRight choice, same-version Typora reinstall, & ViewRight
0.1.98→0.1.99 in-place update. Both Markdown UTIs stayed with ViewRight through Typora reinstall &
ViewRight update. Finder Get Info then explicitly changed both to Typora; launching ViewRight did not
silently reassert either handler. Final explicit product action restored both UTIs to
`/Applications/ViewRight.app`, & Finder double-click opened fresh `.markdown` in ViewRight.

```text
.gstack/qa-reports/native-qa-2026-08-24/contract15-matrix-evidence-0.1.99.json
.gstack/qa-reports/native-qa-2026-08-24/contract15-matrix-result-0.1.99.json
```

Harness validation reports A, B, C, D, & E `PASS`. ViewRight 0.1.99, Typora 1.14.9, production app
data, & final default-handler state were restored; app-data file hashes match the pre-matrix snapshot
exactly, fixtures retain no per-file override, & no ViewRight or Typora process remains.

An older ad-hoc QA process requested access to production Keychain item `cc.viewright.device`. No
password was entered & no access was granted. Debug, `dev-native`, & `qa-native` builds now use
isolated `cc.viewright.dev.*` services; production builds retain production service names.

# 10. 2026-08-24 rich-editing release acceptance

Initial ViewRight 0.1.98 artifact was built from `adbb45c8` as a universal macOS DMG. Apple accepted app submission
`af96ba40-5e15-4107-9638-ebe8d07ecf3f` and DMG submission
`74aee0eb-f0c4-4acb-8de8-7a793538cacf`; both were stapled and validated. Gatekeeper reports
`accepted`, `source=Notarized Developer ID`; RightKit hardening scan is clean. Artifact:

```text
/Volumes/D/claude/viewright/ViewRight_0.1.98_universal.dmg
SHA-256 e91e6a2c3e9980d7880822ed59857dc43ee4a09d4f85fca879385178f16160cf
22,011,493 bytes
RightKit seal viewright-0.1.98-adbb45c8 (superseded)
```

Automated release-source acceptance passed 236 frontend files / 1,879 tests, typecheck, production
build, format graph, regression guards, 24/24 DOCX fidelity corpus, 168 Rust unit tests, two Rust
logging-contract tests, and static built-bundle association validation.

Physical packaged WKWebView acceptance used internal cache fixtures and discarded every QA draft:

- HTML exposed block, font family/size, bold/italic/code/strike/underline, text-color and highlight
  palettes, add-link, image insertion, More, Cancel, and Done in its in-flow editor.
- A selected HTML run was linked to `https://example.com`; Safari opened Example Domain while
  ViewRight remained on `about:srcdoc`.
- Markdown exposed H1-H6, bold/italic/strike/code, semantic highlight, lists/quote/link, image,
  fenced code, math, Mermaid, and insert tools. Native highlight changed source length by four
  characters, consistent with `==` delimiters; image insertion opened its local/URL/alt/title dialog.
- Runtime log entries produced during this run were info/perf only; no warning or error was recorded.

HTML supports arbitrary font family, size, foreground color, and background highlight because HTML
can preserve those declarations. Markdown intentionally exposes semantic `==highlight==` but not
arbitrary font family, size, or colors because CommonMark/GFM has no lossless representation for them.
Both formats support image insertion, with format-appropriate serialization.

Native association QA then exposed an unbounded consent sequence: unresolved
`NSWorkspace` requests accumulated in `CoreServicesUIAgent`, while ViewRight appeared to remain on
`Applying…`. The product path now dispatches each request on AppKit's main thread, retains its
completion block until callback, deduplicates targets, serializes prompts, & shares one 60-second
deadline across each action. Physical native QA approved all required prompts & finished with all
seven format groups / 86 supported extensions verified. This invalidates the superseded DMG above;
its replacement was rebuilt from `381f7f22` as ViewRight 0.1.99:

```text
/Volumes/D/claude/viewright/ViewRight_0.1.99_universal.dmg
SHA-256 d084dd6e54bfe86a8338c669053ab5574b75498e5e71c1b73cc1f180d2a72492
22,020,190 bytes
RightKit seal viewright-0.1.99-381f7f22
```

Apple accepted app submission `ec94f638-3a41-47ea-bb13-d640d16baa77` and DMG submission
`6b423fdc-4707-48aa-a5b8-82c5b01b162a`; both were stapled and validated. Gatekeeper reports
`accepted`, `source=Notarized Developer ID`; hardening scan is clean. Signed installed-app QA then
reverified external-link Safari routing, HTML font/size/text-color/highlight/link/image controls,
Markdown H1-H6/marks/highlight/link/image/structure controls, its local/URL/alt/title image dialog,
all seven association groups / 86 extensions, and clean process shutdown. No R2 or release upload
was performed.
