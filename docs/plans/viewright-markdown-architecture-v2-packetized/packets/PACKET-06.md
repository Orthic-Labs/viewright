# Packet 06 — Transactional assets and shared smart paste

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-05.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 07.

**Original combined-dispatch section:** 16

---

**Total elapsed-clock budget:** 450 minutes  
**File ceiling:** 28 changed + created files  
**Changed-line ceiling:** 3,650 insertions + deletions  
**Inputs:** Packets 03–05; Rust resource command module, `Cargo.toml`, settings, source paste extensions, PM paste handler, clipboard HTML, existing DOMPurify  
**Expected code volume:** 2,800 lines at 7 lines/minute = 400 typing minutes; inspect 16, baseline 8, tests 18, verification/report 8.

## 16.1 Fixed plan

```text
0–16: inspect native write, settings, clipboard, source, and PM paste paths
16–24: run core/source/PM/Rust baseline tests
24–424: implement transactional asset protocol, settings, and shared smart paste
424–442: run focused frontend/Rust tests
442–450: run typecheck/build/verify:rust and report
```

## 16.2 Add one Rust dependency

```toml
sha2 = "0.10"
```

No image-processing dependency.

## 16.3 Native asset state

Create in `markdown_resources.rs` or a focused sibling module:

```rust
#[derive(Default)]
pub struct MarkdownAssetWriteState(
    std::sync::Mutex<std::collections::HashMap<String, MarkdownAssetRollbackRecord>>,
);

struct MarkdownAssetRollbackRecord {
    path: PathBuf,
    sha256: [u8; 32],
    byte_length: u64,
}
```

Manage it in `lib.rs`.

Tokens are generated with `getrandom`, encoded lowercase hex, and never contain a path.

## 16.4 Save result

```rust
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedMarkdownAsset {
    pub relative_path: String,
    pub absolute_path: String,
    pub reused_existing: bool,
    pub byte_length: usize,
    pub rollback_token: Option<String>,
}
```

Commands:

```rust
save_markdown_asset
commit_markdown_asset
rollback_markdown_asset
```

## 16.5 Asset rules

- Max decoded bytes: 20 MiB.
- MIME allowlist:
  - PNG
  - JPEG
  - WebP
  - GIF
  - SVG
- SVG UTF-8 required; reject script, event handlers, `javascript:`, `data:text/html`, `foreignObject`, and entity declarations.
- Asset folder is safe relative only.
- Root is canonical document parent.
- Canonical containment and symlink checks.
- Filename:
  - sanitized stem;
  - first 12 SHA-256 hex;
  - MIME-derived extension;
  - suffix `-2..-999` on collision.
- `create_new(true)`.
- Existing identical bytes are reused.
- Existing differing file is never overwritten.
- Returned Markdown path uses `/`.

When a new file is created, store rollback record and return token.

`commit_markdown_asset(token)` removes authority only.

`rollback_markdown_asset(token)`:

1. remove record atomically from state;
2. canonicalize parent;
3. verify exact path;
4. verify file length and SHA-256;
5. delete only when both match;
6. never delete a reused file;
7. return false when token absent/expired.

## 16.6 Frontend asset transaction

```ts
export async function insertMarkdownImageAsset(args: {
  core: MarkdownDocumentCore;
  snapshot: MarkdownDocumentSnapshot;
  documentPath?: string;
  file: File;
  folder: string;
  selection: { from: number; to: number };
  alt: string;
  title?: string;
}): Promise<MarkdownApplyResult>;
```

Workflow:

1. untitled/no native file → data URI command;
2. saved document:
   - save asset;
   - construct token;
   - core apply with expected revision captured before native write;
3. if core result applied:
   - call `commitMarkdownAsset(token)` best-effort;
4. if stale/invalid:
   - call `rollbackMarkdownAsset(token)`;
   - return result;
5. if rollback fails:
   - warn `The document changed before insertion; an unused asset may remain.`;
6. no automatic document save.

## 16.7 Settings

Add:

```ts
markdownAssetFolder: string;
markdownPasteImagesAsFiles: boolean;
markdownPromptForImageAlt: boolean;
```

Defaults:

```ts
markdownAssetFolder: "assets",
markdownPasteImagesAsFiles: true,
markdownPromptForImageAlt: true,
```

Inline validation rejects unsafe paths.

## 16.8 Shared smart paste

Create:

```text
src/documents/markdown/paste/clipboardHtmlToMarkdown.ts
src/documents/markdown/paste/clipboardHtmlToMarkdown.test.ts
src/documents/markdown/paste/markdownSmartPaste.ts
src/documents/markdown/paste/markdownSmartPaste.test.ts
```

No new conversion dependency.

`DOMParser` converter supports:

- paragraphs/divisions;
- headings;
- strong/emphasis/delete/code;
- pre/code fences;
- links/images;
- blockquotes;
- nested lists/tasks;
- tables;
- horizontal rules;
- text/entities.

Drop scripts, styles, embeds, forms, hidden content, and event attributes.

Decision priority:

1. image file;
2. URL over nonempty selection;
3. meaningful HTML;
4. rectangular TSV/CSV clipboard;
5. recognized multiline Markdown;
6. default text insertion.

## 16.9 Surface adapter contract

Create one function returning a core command draft:

```ts
export interface MarkdownInsertionTarget {
  revision: number;
  from: number;
  to: number;
  surfaceId: string;
}

export function markdownInsertionCommand(
  target: MarkdownInsertionTarget,
  insert: string,
  label: string,
  origin: "source" | "hybrid" | "asset" | "link",
): MarkdownCommand;
```

Source CodeMirror and hybrid ProseMirror must both use the shared decision functions. They may differ only in obtaining the current selection.

ProseMirror paste selection must be converted to logical source through the projection’s block/range mapping. If no exact logical range exists for a structural selection, use the PM structural command path and isolate history.

## 16.10 Tests

Rust:

- MIME allowlist;
- oversize;
- unsafe folder;
- traversal;
- symlink;
- SVG rejection;
- deterministic names;
- duplicate reuse;
- collision suffix;
- no overwrite;
- rollback exact file;
- rollback rejects changed file;
- commit removes rollback authority.

Frontend:

- saved asset commit;
- stale asset rollback;
- untitled data URI;
- alt/title escaping;
- URL over selection;
- rich HTML;
- spreadsheet;
- source/hybrid equivalence;
- one history event;
- no duplicate publish.

## 16.11 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/paste/clipboardHtmlToMarkdown.test.ts \
  src/documents/markdown/paste/markdownSmartPaste.test.ts \
  src/documents/markdown/MarkdownEditor.behavior.test.tsx \
  src/documents/txt/TxtEditor.test.tsx \
  src/settings/settings.test.tsx \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
pnpm verify:rust
pnpm qa:browser
pnpm qa:browser:stop
```

## 16.12 Acceptance criteria

- Saved image paste creates contained relative assets.
- A stale insertion rolls back only its newly created file.
- Source and hybrid smart paste behavior matches.
- Each paste is one core history event.
- Untitled documents remain functional.
- Existing files are never overwritten.

---

