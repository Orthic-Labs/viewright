# Plain text, source editor and image: contract
> **Update 2026-11-03 (Adrian's ruling):** the only test surface is e2e journeys on the installed build, on real data with snapshot/restore. Removed 2026-11-03: all Vitest files, Rust `#[test]`s (unit tests), `scripts/qa-*.mjs` browser journeys and `qa:browser`, the PDF bench (`pdf_bench.rs`, `bench-native`), `qa-e2e/tests/upgrade.rs` and `fixtures/schema-v1.sql`, dev/debug builds, test-mode features and fixture databases. References below to those suites, files or builds describe the pre-2026-11-03 state, not current practice.

Status: draft for adversarial review, 2026-10-29
Issue: none filed (docs only; the coordinator files the tracking issue)
Scope: the plain text and source editor (CodeMirror 6: languages, lint, search, format, encodings, save) and the image viewer and editor (`@rightkit/media-ui` 0.3.4 with `react-image-crop` and `fabric` as its peers, the ViewRight host, image read and write, the external-editor handoff). Inventory capabilities: `text-editor` (MOVE, `new: text-editor`), `media-ui` (ADOPT), with the image half of `document-io` and `document-lifecycle`.
Source of each fact: `path:line` in the working tree on 2026-10-29; `git show HEAD:<path>`; issues from `issues.json`; decisions at `D:\Claude\decisions.md:N`; `viewright-inventory.json` as a map only. "Inferred" means read from code, not run. No build, test, install or app run was done.
Working tree versus HEAD: HEAD is `4f087ad0`. `package.json` (adds a `scripts` block) and `.githooks/` are uncommitted. `fabric` and `react-image-crop` are declared in `package.json:57,76`, which is a HEAD line too; nothing under `src/` imports them (`rg`). They are `@rightkit/media-ui`'s peer dependencies (`node_modules/@rightkit/media-ui/package.json`), and media-ui's own `dist/image/` imports them (`cropMath.js`, `FabricTextOverlay.js`, `ImageCropTool.js`). The call sites are in the package, not in ViewRight.

## 1. Purpose and owner's decisions

What the subsystem must do: open any text-like file (the format table lists 70 extensions, from `txt` and `json` to `rs`, `py`, `env`) in a fast editor that keeps the file's encoding and never silently loses bytes; open common image types, let the user crop, rotate, flip, adjust, resize and add text, and save without clobbering a file changed elsewhere.

Adrian's own words:

- `D:\Claude\decisions.md:1276` (2026-10-17, a SwiftRight port-scope entry that quotes Adrian; relayed there as his words; superseded for ViewRight by Adrian's 2026-10-22 ruling, rule C13): "No further development till I have a commit with full port".
- #55 (2026-10-16): full port to RightKit with all old code removed; `D:\Claude\decisions.md:2307-2310` (2026-10-24): "can you lock this as my decision and then get it done too?" (placement by class; superseding the 2-consumer rule quoted at `:187-190`).
- #361 and #348 (2026-10-17): "It really needs a little more work before it's released." on the visual design and the title bar.
- #56: "qa is a mandatory component, it's not possible for any app to not use it. how is this slipping?"
- Dev builds: `D:\Claude\decisions.md:1239`, "dev build will use the same path and ID else there's permission issues."
- M22: `D:\Claude\decisions.md:2662-2664`, "Cli for every app, yes."
- E19 (`rightkit/docs/GATE-CONTRACT.md:34`): "every build has to have the same signing identity ... else how will permissions granted stay the same".
- `D:\Claude\decisions.md:1248`: "when installing dev, old copy must never be backedup." (proof section only).

Decisions by others (labelled):

- `D:\Claude\decisions.md:1159-1161` (RK3 Mac lead): #91, "regex toggle in find, no filesystem-wide search". It governs the text editor's Find.
- `D:\Claude\decisions.md:1154-1156` (ViewRight owner chat, Sage): #166 keep hooks, no store.
- #134 comment (Sage): chrome font is Inter, by Adrian's 2026-08-09 decision, `PRODUCT.md:265`.
- `PENDING.md:64` (ViewRight owner chat): "Image view focus ring from media-ui: done: decided, stays suppressed". No decision text or date is cited, and it conflicts with #356 (D4).
- `PENDING.md:85` (2026-10-12, relayed by RightKit; not a quote): ViewRight may use the engine split; the CodeMirror language packs and the image viewer are listed as candidates (`PENDING.md:91-92`).
- Test policy `D:\Claude\decisions.md:754-755` (Astra option 3): journeys replace microtests.

Workspace rules for all apps, applied here: (1) M22 mandatory, no not-applicable path; (2) E19, one signing identity per product for every build; (3) separate products per OS: Adrian, 2026-10-29T10:28:38Z, typed to the RightKit lead (Mac), relayed over Pulse: "Now technically both OS are separate products and for a long time I was developing HR on Mac much more than windows. This shouldn't force both apps to match at all times but it's true for broker, Rk, legion, pulse." Infrastructure products are exempt. No decisions.md line records it. So proof runs per OS; (4) publication through CI by default, local only on Adrian's own words (`rightkit/docs/GATE-CONTRACT.md:39`, rule text attributed there to Adrian 2026-10-29, not his verbatim words).

### Migration ids folded in (workspace decisions register, ids from `migration-viewright.md`)

- **id 49** (`D:\Claude\decisions.md:754-756`, 2026-10-16, Astra, option 3, live): "port important coverage into existing E2E journeys now, then delete superseded microtests; keep only genuinely E2E-unreachable cases with per-row justification in scripts/test-edge-cases.json; cap stays 50 unless individually justified." Rule C16.
- **id 129** (`:1154-1158`, 2026-10-17, ViewRight owner chat with Sage; not Adrian): "#166 keep hooks (no store mandated)". Rule C17.
- **id 130.0** (`:1159-1160`, 2026-10-17, RK3 Mac lead, live): "#91 regex toggle, no FS search." Rule C6. (The #241 Mica, #265, #293, #341, #189 calls belong to other contracts.)
- Not copied: id 130.1, obsolete duplicate. Not mine: ids 42, 43, 44, 64, 155 (id 42 and 44 bear on HTML and Markdown), id 236.1 (fx0/Ondine; not text or image).

Workspace rules from `migration-workspace-rules.md` that bear here: id 2.0 and 4.1 (act on relayed requests; quote Adrian's own words when relaying), id 2.21 (agents decide what they or Astra can resolve and log each; ask Adrian only for private input, destruction, spend, send, publication, production or reserved decisions), id 136 (one primary checkout per app, no worktrees or branches; proof builds follow it), id 318 (SellRight is exempt from every suite-wide rule; nothing here concerns it). The other workspace-rules entries do not touch this subsystem.

## 2. Findings: what is wrong today

| # | Defect | Evidence | Effect |
|---|---|---|---|
| T1 | Saving an image or any binary file has no conflict check. Text saves pass the SHA of the bytes that were read and fail with `WriteConflict` if the file changed; the binary path (`write_document_base64` to `write_bytes` to `write_binary(..., None)`) passes `None`. The fingerprint command is used after a save to refresh the watcher, not before it. `AUDIT-2026-10-19.md:13` raised this on 2026-10-19; the code is unchanged. | `src-tauri/src/commands/document_io.rs:38-70` (text, with `expected_source_sha256`) vs `:124-141` (binary); `src-tauri/src/documents.rs:426-437,451-453`; `src/app/useDocumentSaver.ts:245`; `docs/AUDIT-2026-10-19.md:13` | An image changed in another editor while open in ViewRight is overwritten with no warning. |
| T2 | The text editor opens 70 extensions but loads syntax support for only two: Markdown and HTML. The type is `"markdown" \| "html" \| "plain"`, and `loadLanguageExtension` returns nothing else. JSON, YAML, TOML, CSS, JS, TS, Python, Rust and the rest are plain monochrome text. `@codemirror/lang-javascript` is imported only as an embedded language inside Markdown fences. | `src/documents/txt/sourceFormatting.ts:3`; `src/documents/txt/sourceExtensions.ts:155-179`; `shared/document_formats.tsv` | Contradicts "common code-like text files" in `docs/FEATURES.md:12`. It may be intended ("Notepad-style", `FEATURES.md:26`); owner decision in C4 (add a stated list). |
| T3 | Inferred. `formatHtmlSource` splits the source on a tag regular expression with no knowledge of `<pre>`, `<textarea>`, `<script>` or `<style>`. It re-indents and trims their contents, which changes rendering for `<pre>` and can break script text that contains `<`. It is a user-invoked Format action. | `src/documents/txt/sourceFormatting.ts:72-122` | Format can change the meaning of a valid file. |
| T4 | Inferred. The HTML lint warns "`<li>` is not closed", "`<p>` is not closed" and so on for valid HTML that omits optional end tags, and it scans tags inside `<script>`, `<style>`, comments with `>` in attributes. | `sourceFormatting.ts:129-193` | False warnings; the lint tracks open and close by name only. |
| T5 | PENDING and an open issue disagree. `PENDING.md:64` says the image focus ring is "decided, stays suppressed". #356 (open, p1) asks for a visible focus ring on every image-viewer control; the issue cites `src/styles/index.css:917,1020` (as the issue cites, stale); the global focus-visible suppression is at `src/styles/index.css:197-198`. media-ui itself ships `:focus-visible` rules (`styles.css:21,212`). | `PENDING.md:64`; #356; `node_modules/@rightkit/media-ui/styles.css:21,212` | Accessibility state is undefined; one of the two is wrong. |
| T6 | Stale docs. `docs/FEATURES.md:206` says `@rightkit/media-ui` "is not installed in this checkout, so [rotate, flip, adjust, resize] were not re-verified"; #203 repeats it. The package is installed at 0.3.4 (`node_modules/@rightkit/media-ui/package.json`). The statement that regex find is "Not built" (`FEATURES.md:261`; `ARCHITECTURE.md:149,226`; `README.md:150`; `PRODUCT.md:296`) contradicts #91 and the code (`useCodeMirrorSourceEditor.ts:429` declares `supportsRegex: true`). | as cited | Docs understate the product and carry a false caveat. |
| T7 | Two image defects live in `@rightkit/media-ui`, not in ViewRight (#131, blocked-upstream): an unbounded undo stack, and drag updates that are not throttled. The 50 MP cap can imply about 200 MB per RGBA surface. | #131 and its 2026-10-17 comment; `MAX_IMAGE_BYTES` at `src-tauri/src/documents.rs:12` (50 MiB file, not 50 MP) | Memory growth in long edits. |
| T8 | `EDITABLE_IMAGE_EXTENSIONS` for the external editor includes `tif` and `tiff`, which the format table cannot open; it excludes `svg`, `ico` and `avif`, which it can. | `src-tauri/src/commands/external.rs:7-8`; `shared/document_formats.tsv:79-87` | Dead entries; a user cannot hand an AVIF to Paint. Low. |
| T9 | Encoding detection uses `chardetng` and `encoding_rs` directly with no RightKit owner (inventory row `Text document read/write`, MOVE; gap "rightkit-docs has no text-encoding detect/round-trip"). `lossy` is set only when decoding loses data; the editor shows a banner when it is set. | `src-tauri/src/documents.rs:233-270,387`; `src/app/DocumentRouterTable.tsx:243` | A shared mechanic is app code. |
| T10 | The text editor's save conflict check is correct, but whole-file typing materializes the full string on every change (#344, TXT-2 deferred). | #344; `docs/format-architecture/06-TXT-FINAL-SHAPE.md:423` | Large files type slowly; not measured. |
| T11 | CONTRADICTS M22. ViewRight declares M22 not applicable. | `rightkit-mandatory.json:8,10-13`; `docs/rightkit-exceptions/M22.md:6`; `D:\Claude\decisions.md:2662-2664` | No CLI `open <file>` for text or image. |
| T12 | Installed-build proof for images is missing: #228 (Save, Save As, reopen, dirty prompt, Paint handoff), #203, #345 (Fabric and decoded-image residency). | those issues | None of the image flows is proven on an installed build. |

## 3. How it works today (facts)

### 3.1 Text and source editor

- Routing: the format table `shared/document_formats.tsv` maps every extension to `md`, `mdx`, `txt`, `html`, `docx`, `pdf` or `image`; Rust and TypeScript embed the same table (`src-tauri/src/documents.rs:43-100`; `src/documents/documentFormats.ts`). Most code and config extensions map to `txt`.
- Read: text files up to 20 MiB (`MAX_TEXT_BYTES`), a 64 KiB sniff to refuse binary content, decoding in this order: UTF-16 by BOM or by NUL pattern, strict UTF-8, then `chardetng`; it returns the encoding name and a `lossy` flag (`documents.rs:10,16,233-270`).
- Write: `write_document(path, content, encoding, expected_source_sha256)` re-encodes to the file's encoding, takes the per-destination write lock, checks the SHA again after the temp file is written and before the rename, and answers `WriteConflict` if the file changed (`document_io.rs:38-70`; `documents.rs:470-520`). The renderer passes `doc.sourceSha256` (`useDocumentSaver.ts:488`).
- The editor is CodeMirror 6 (`useCodeMirrorSourceEditor.ts`, `sourceExtensions.ts`, `sourceTheme.ts`). Extensions in use: line numbers, fold gutter, `autocompletion` with Markdown insert templates, `closeBrackets`, `highlightSelectionMatches`, history and default keymaps, a `linter` fed by `sourceDiagnostics`, optional invisible characters (visible range only), and a decoration field for Find matches.
- Languages: Markdown (with embedded JS and TS fences) and HTML (auto close tags) are dynamic imports; every other file is plain (`sourceExtensions.ts:155-179`).
- Lint: for Markdown and HTML, a trailing-whitespace "info"; for HTML also an unmatched-tag "warning" (`sourceFormatting.ts:129-193`).
- Format: HTML re-indent, or trailing-whitespace trim and a final newline for the rest (`sourceFormatting.ts:72-122`).
- Find: `useSourceSearch` runs `findLiteralMatches` over the whole document string; with `regex` it calls `@rightkit/pdf-ui`'s `findRegexMatches`, under that package's strict pattern rule (`searchUtils.ts:1-68`). The provider declares `supportsRegex: true` (`useCodeMirrorSourceEditor.ts:429`). `@codemirror/search` is used only for `highlightSelectionMatches` (`useCodeMirrorSourceEditor.ts:5`).
- The Markdown source toolbar and the source toolbar live in `txt/` too (`MarkdownSourceToolbar.tsx`, `SourceEditorToolbar.tsx`, `LinkDialog.tsx`).

### 3.2 Image

- `ImageViewer` (`src/documents/ImageDocument.tsx`) is a host for `@rightkit/media-ui/image`'s `ImageViewer`. It supplies adapters: sibling listing, system fonts, bundled fonts, print, resource census, toasts, log tags (`ImageDocument.tsx:19-62`).
- Features are in the package: zoom, pan, fit, folder paging, crop (`react-image-crop`), rotate, flip, adjustments, resize on export, text overlay (`fabric`), export (`docs/FEATURES.md:208-221`; `node_modules/@rightkit/media-ui/dist/image/`).
- Formats: `png jpg jpeg webp gif bmp svg ico avif` (`shared/document_formats.tsv:79-87`). Open cap 50 MiB (`documents.rs:12`); the bytes stream through a `viewright-stream` token (`document_io.rs:31-33`; `binary_stream.rs`).
- Siblings: `list_sibling_images` lists and grants images in the same folder as an already-open image (`document_io.rs:180`, doc comment about :168).
- External edit: `edit_image_external` requires the path to be brokered and an allow-listed extension, then starts Paint on Windows (the system-folder path from the known-folder API) or the default handler through `rightkit_child_process` (`commands/external.rs:7-62`).
- Save: the package returns bytes; ViewRight writes them with `write_document_base64` (T1).

## 4. The contract

**C1 Text bytes are preserved.** Opening and saving a text file without editing it leaves the bytes unchanged, including encoding, BOM and line endings; a lossy decode is shown to the user before an edit is saved. Source: `documents.rs:233-270` and the `lossy` banner (repo); proposed as a testable rule. Test: round-trip a UTF-8, UTF-8 BOM, UTF-16LE, Windows-1252 and CRLF file.

**C2 Save never clobbers.** Every save of any format, including image and other binary, checks that the file on disk is the one that was read (SHA or equivalent) after the temp file is written and before the replace, and answers `WriteConflict` otherwise. Source: proposed (no decision yet); the text path already does it (`documents.rs:496-520`); the binary writers `write_bytes` (`:426-437`) and `write_raw_bytes` (`:444-448`) both pass `None`; `AUDIT-2026-10-19.md:13`. Test: change an open image in another editor, save in ViewRight, see the conflict prompt and the other bytes intact.

**C3 Size limits are visible.** The text (20 MiB), image (50 MiB) and binary (150 MiB) caps are enforced in Rust and shown to the user when a file is refused. Source: `documents.rs:10-12` (repo).

**C4 Languages are explicit.** The set of source languages with syntax support is a stated list, not an accident of which `loadLanguageExtension` branches exist. Resolved by the ViewRight owner chat, 2026-10-29: add JSON, YAML, TOML, CSS, JS/TS, Python and Rust as lazy-loaded packs, and record the list. Reason: the format table advertises these files and FEATURES.md says "common code-like text files". Reversible; Adrian may override. Source: proposed (T2).

**C5 Lint and Format do no harm.** HTML Format does not alter the content of `<pre>`, `<textarea>`, `<script>` or `<style>`; HTML lint does not flag valid optional end tags; neither rule runs on non-HTML. Source: proposed (T3, T4). Test: a fixture with each element round-trips through Format unchanged inside those elements; `<li>` and `<p>` without end tags give no warning.

**C6 Find.** Find in the source editor supports match case, whole word and regex, searches only the open document or the open tabs, and never the filesystem (no filesystem-wide search). Invalid regular expressions are rejected, not run. Source: `D:\Claude\decisions.md:1161` (#91). Test: the Find journey with a regex across Markdown source, TXT and HTML source.

**C7 One owner for shared mechanics.** The CodeMirror editor core, the text encoding round trip, folder listing and external open go to their RightKit owners when published; until then they stay in ViewRight under a path-scoped, expiring exception. Source: #55; `D:\Claude\decisions.md:2307-2310`.

**C8 Image host stays thin.** `ImageDocument.tsx` mounts the package viewer and supplies adapters only; ViewRight keeps no image-processing code. Source: inventory row `Image viewer/editor host` (ADOPT); `docs/rightkit-inventory`.

**C9 Image editing is bounded.** An image edit session has a stated memory ceiling and an undo stack with a limit, and drag updates commit at most once per animation frame; these live in `@rightkit/media-ui` and ViewRight pins a version that has them. Source: #131 acceptance (issue text). Test: a 50 MP image edit stays under the stated ceiling; the undo stack stops growing at its limit.

**C10 External editor hand-off.** Only brokered image files with an allow-listed extension reach the OS opener, and the allow-list equals the set of image types the app opens that an external editor can sensibly edit. Source: `external.rs:5-24` (repo comment); the equality is proposed (T8).

**C11 Focus is visible.** Every image-viewer control shows keyboard focus. Resolved by the ViewRight owner chat, 2026-10-29: restore the focus ring. Reason: keyboard access requires it (#356), and media-ui already ships `:focus-visible` rules. Reversible; Adrian may override. Source: #356 acceptance; supersedes `PENDING.md:64` ("stays suppressed", no decider or date cited).

**C12 Docs match.** `FEATURES.md`, `ARCHITECTURE.md`, `README.md` and `PRODUCT.md` state that regex find exists and that media-ui is installed; `PENDING.md:64` is reconciled with #356. Source: proposed (T5, T6).

**C13 No pause.** The 2026-10-12 pause is stale and text and image work is not paused, including #344, #353 to #355 and fixing T1 (image save overwrites an externally changed file), which goes first as a data-loss fix. Source: Adrian, 2026-10-22, `D:\Claude\decisions.md:2180` (RightKit package coordination chat, quoted): "Mr, cr and vr were active yesterday migrating to mandatory packages. They're status is bullshit"; the register reads this as: the 2026-10-12 pause rows in the mailright, coderight and viewright `STATUS.md` files are stale. Also the #381 comment, 2026-10-22: "Pause decision resolved (Adrian, 2026-10-22): historic STATUS pause is stale". `D:\Claude\decisions.md:1276` ("No further development till I have a commit with full port") stays what it is: relayed SwiftRight port scope, superseded for ViewRight by this ruling.

**C14 M22.** `viewright-cli` (proposed name, per `cli-contract.md` C2: the GUI executable is a Windows GUI-subsystem program and cannot be a stdout CLI) runs `viewright-cli open <file>`, which opens text and image files through the host route; the not-applicable declaration is deleted. Source: `D:\Claude\decisions.md:2662-2664`; `SHAPE.md` §6-§7.

**C15 Per-OS proof, one identity, CI publication.** Section 6 runs on each OS; every build carries the product's one signing identity (E19); this contract authorizes no local publication. Source: E19 (`GATE-CONTRACT.md:34`); per-OS quote above; `GATE-CONTRACT.md:39`.

**C16 Tests are journeys.** Coverage for these formats is an end-to-end journey; replaced microtests are recorded in `docs/TESTING.md`. Source: id 49 (Astra).

**C17 State.** Document, dirty and saver state stay in hooks, no store. Source: id 129 (ViewRight owner chat with Sage; #166; not Adrian).

## 5. Gaps

- **G4 Ownership of the text editor.** Routed to the central RightKit synthesis (whether RightKit owns a `text-editor` engine; RightBoss question 1 in `viewright-summary.md`); not an Adrian question; tracked as G4. Facts: the inventory proposes `new: text-editor`; coderight and mailright are listed as other apps (`viewright-inventory.json`, row `Plain text / source editor`). *For:* two other apps could share it. *Against:* each app's extension set differs.
- **G5 Large file typing.** #344: measure before any range-store work.
- **G6 Image proof.** T12; needs an installed build on both machines.
- **G7 media-ui upgrades.** #131 and #203 depend on a RightKit release; ViewRight cannot fix them.

## 6. Proof required before calling it fixed

On installed builds, Mac and Dell, outside the broker, one signing identity (E19):

1. Open a `.txt`, `.json`, `.yaml`, `.env`, `.rs` and an `.html` file. Each opens in the editor; the syntax support matches the list chosen in C4.
2. Round-trip files in UTF-8, UTF-8 BOM, UTF-16LE, Windows-1252, CRLF and a file with invalid bytes: unedited save leaves bytes identical; the invalid file shows the lossy notice.
3. Edit, then change the file in another editor, then save: conflict prompt, no overwrite. Do the same for a PNG.
4. Find with case, whole word and regex; replace; replace all; an invalid regex shows an error.
5. Format a page containing `<pre>`, `<textarea>`, `<script>` and `<style>`; their contents are unchanged. Lint a page with optional end tags: no warning.
6. Open a PNG, a JPEG, an SVG, an ICO and an AVIF: crop, rotate, flip, adjust, resize, add text, export, Save, Save As, reopen; the dirty prompt appears on close; the Paint (Windows) or default-editor hand-off works for a PNG.
7. Keyboard: Tab through every image-viewer control; the focus ring is visible (C11).
8. `viewright-cli open photo.png` and `viewright-cli open notes.txt` work with the app closed and open.

## 7. Decisions for Adrian

None: every item is resolved or routed (see §4, §5).

## 8. Adversarial review

Verdict: reviewed by `legion:oracle` (sonnet), a read-only subagent, as the stand-in for Muse Wonder Full, which returned a 429 (below). Adrian, 2026-10-29: "No one is ever blocked on any quota. If hit quota, do it via subagent." The reviewer's report: `<scratch>\contracts\review-B-oracle.md`. Verdict on the first draft: READY. Findings: 3 (all low); the reviewer checked 24 citations and found none wrong. This draft fixes 3 and answers 0 without a change. Each finding below was re-read at the cited line before changing anything.

1. **F1 (low), `decisions.md:1276` scope.** Labelled as relayed in a SwiftRight port-scope entry and applied by the #349 and #374 comments. Fixed.
2. **F2 (low), Find wording.** C6 now says "no filesystem-wide search", as Markdown C19. Fixed.
3. **F3 (low), T1.** Confirmed by the reviewer; C2 now also names `write_raw_bytes` (`documents.rs:444-448`). Fixed.

Muse attempt, 2026-10-29: command `C:\Users\adrds\AppData\Local\Programs\muse\muse.cmd exec --model muse-wonder-full-1.0 --workspace D:\Claude\viewright --disable-write --disable-shell --disable-web-tools --prompt-file <scratch>\contracts\text-and-image\review-prompt.md`. Error: `agent loop failed: model failed: API error 429 [request_id=bc347994-d3aa-4a4e-ae3d-9c99ab3abb41]: Subscription quota exhausted. Your usage window resets at 2026-10-29T13:57:29Z. (rate_limit_error)`.

Note, after the review: the "does the pause cover X" decision item in section 7 is closed as a resolved rule (Adrian, 2026-10-22, `D:\Claude\decisions.md:2180`); the review findings above are unchanged.

### Round 2

Verdict on the second review: NOT READY on the defects below, all fixed in this draft; the round-1 findings and the pause ruling were confirmed FIXED. Each line was re-read before editing.

1. Workspace rule 3 (per-OS products) now quotes Adrian verbatim with date, channel and the note that no decisions.md line records it. Fixed.
2. Workspace rule 4 (publication through CI) now cites `rightkit/docs/GATE-CONTRACT.md:39`, rule text attributed there to Adrian 2026-10-29, not his verbatim words. Fixed.
3. The per-OS, identity and publication rule's Source line reads "E19 (GATE-CONTRACT.md:34); per-OS quote above; GATE-CONTRACT.md:39", and the earlier brief-based sourcing wording is removed. Fixed.
4. Citations corrected: `PENDING.md:91-92`; `list_sibling_images` at `document_io.rs:180`; the #356 ring suppression at `index.css:197-198`, with `:917,1020` labelled as the issue's own cite. Fixed.

Final verification: the CLI is `viewright-cli`; T2 and proof 1 cite C4; proof 7 no longer allows a suppressed ring; §3.1 cites `documents.rs:43-100`.
