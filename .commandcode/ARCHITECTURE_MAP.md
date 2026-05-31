# ViewRight Architecture Map

## 1. Repository Structure

```
viewright/
├── src/                    # Frontend (React + TypeScript + Vite)
│   ├── main.tsx            # Entry point
│   ├── app/                # Application shell (27 files)
│   ├── documents/          # Document viewers/editors (7 format dirs + shared)
│   ├── settings/           # Theme, font, settings UI
│   ├── state/              # IPC bridge, library, telemetry
│   ├── styles/             # Global CSS (Tailwind)
│   └── types/              # Shared type declarations
├── src-tauri/              # Backend (Rust + Tauri 2)
│   └── src/
│       ├── main.rs         # Binary entrypoint
│       ├── lib.rs          # App builder, IPC registration, custom protocol
│       ├── commands/       # 6 IPC command modules (24 commands)
│       ├── path_broker.rs  # Security: opaque token system for file paths
│       ├── documents.rs    # File I/O, encoding detection, format detection
│       ├── binary_stream.rs# viewright-stream:// custom protocol (range requests)
│       ├── persistence.rs  # SQLite: recent files, pinned files, view state
│       ├── watcher.rs      # File system watching (notify crate)
│       └── app_lifecycle.rs# Single-instance, drag-drop, CLI file open
├── vendor/docx-editor/     # Vendored DOCX editor (4 packages)
│   └── packages/
│       ├── core/           # @eigenpal/docx-editor-core
│       ├── react/          # @eigenpal/docx-editor-react
│       ├── i18n/           # @eigenpal/docx-editor-i18n
│       └── agents/         # @eigenpal/docx-editor-agents
├── workers/                # Cloudflare Workers (waitlist)
├── site/                   # Marketing/landing site
├── public/                 # Static assets (boot.js, fonts)
├── scripts/                # Build scripts (vendor, installer copy)
└── docs/                   # Project documentation
```

## 2. Package Graph

### Frontend Dependencies

| Package | Purpose |
|---------|---------|
| `react` / `react-dom` ^18 | UI framework |
| `@tauri-apps/api` ^2 | Tauri IPC bridge |
| `@tauri-apps/plugin-dialog` ^2 | Native file dialogs |
| `pdfjs-dist` ^4.7.76 | PDF rendering |
| `@eigenpal/docx-editor-react` (vendored) | DOCX editor |
| `marked` ^18 | Markdown → HTML (for TXT editor WYSIWYG) |
| `turndown` ^7.2.4 | HTML → Markdown (for TXT editor WYSIWYG) |
| `unified` + `remark-*` | Markdown parsing pipeline |
| `shiki` ^4.1.0 | Syntax highlighting |
| `mermaid` ^11.15.0 | Diagram rendering |
| `katex` ^0.16.47 | Math rendering |
| `dompurify` ^3.4.5 | HTML sanitization |
| `fabric` ^7.4.0 | Image editing canvas |
| `react-image-crop` ^11.0.10 | Image cropping |
| `prosemirror-*` | Rich text editing (TXT editor) |
| `github-slugger` ^2.0.0 | Heading anchor generation |
| `react-file-icon` ^1.6.0 | File type icons |

### Rust Dependencies

| Crate | Purpose |
|-------|---------|
| `tauri` 2 | Desktop app framework |
| `tauri-plugin-dialog` 2 | Native dialogs |
| `tauri-plugin-single-instance` 2 | Single instance enforcement |
| `rusqlite` 0.31 (bundled) | SQLite persistence |
| `notify` 6 | File system watching |
| `encoding_rs` 0.8 | Legacy encoding support |
| `chardetng` 0.1 | Encoding detection |
| `winreg` 0.55 | Windows registry (font enumeration) |
| `dirs` 5 | Platform directory paths |
| `opener` 0.7 | External app launching |
| `serde` / `serde_json` | Serialization |
| `base64` 0.22 | Binary data encoding |
| `getrandom` 0.3 | Token generation |

## 3. Application Layers

```
┌─────────────────────────────────────────────────────────────────┐
│                    Presentation Layer                            │
│  Sidebar · Toolbar · DocActionBar · StatusBar · FindBar          │
│  CommandPalette · SettingsPanel · AppearanceMenu                 │
│  Chrome dialogs (QuitConfirm, CloseConfirm, ConflictReload, etc) │
└───────────────────────────┬─────────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────────┐
│                    Document Router                               │
│  Lazy-loaded viewers keyed by doc.path:                         │
│  MarkdownView · TextEditor · ViewRightTextEditor · HtmlDocument │
│  PdfViewer · DocxPane · ImageViewer · LivePreviewPane           │
└───────────────────────────┬─────────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────────┐
│                    Application Logic                             │
│  useDocuments (lifecycle) · useDocumentTabs (state)              │
│  useViewState (views/scroll) · useLibrary (recents/pins)         │
│  useHtmlSession (multi-page) · useFormatDirtyState              │
│  useSearchController · useCommandPalette · useGlobalShortcuts    │
│  useDocumentRuntimeEffects (OS events, persistence, quit guard)  │
└───────────────────────────┬─────────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────────┐
│                    State / Bridge Layer                           │
│  bridge.ts (Tauri IPC wrapper) · library.ts (DB ops)             │
│  telemetry.ts (diagnostics)                                      │
└───────────────────────────┬─────────────────────────────────────┘
                            │ IPC (invoke / listen)
┌───────────────────────────▼─────────────────────────────────────┐
│                    Tauri Backend (Rust)                           │
│  path_broker (security) · documents (I/O) · binary_stream       │
│  persistence (SQLite) · watcher (notify) · app_lifecycle         │
│  commands/ (dialogs, document_io, html_assets, library, external)│
└─────────────────────────────────────────────────────────────────┘
```

## 4. Supported Formats

| Format | Extensions | Viewer | Editable | View Modes |
|--------|-----------|--------|----------|------------|
| Markdown | `.md`, `.markdown` | `MarkdownView` / `TextEditor` | Yes | preview, source |
| MDX | `.mdx` | `MarkdownView` / `TextEditor` | Yes | preview, source |
| Text | `.txt` + fallback | `ViewRightTextEditor` | Yes | — |
| PDF | `.pdf` | `PdfViewer` | No | — |
| HTML | `.html`, `.htm` | `HtmlDocument` | Yes | interactive, safe |
| DOCX | `.docx` | `DocxPane` | Yes | — |
| Image | `.png/.jpg/.jpeg/.webp/.gif/.bmp/.svg/.ico/.avif` | `ImageViewer` | Yes | — |
| Web | localhost URLs | `LivePreviewPane` | No | — |

## 5. Security Model — Path Broker

All file paths are opaque-tokenized before reaching the frontend:

```
open_file_dialog → grant_existing_file_path → allowed set → token to frontend
recent/pinned   → register_known → known_tokens → grant_known_token → allowed set
binary viewer   → grant_stream_token → stream_tokens → viewright-stream:// resolves
tab close       → revoke_path → remove from allowed + delete stream tokens
```

Token types:
- `known:` — one-shot, consumed on use (recent/pinned file access)
- `stream-` — persistent until revoke (binary streaming via custom protocol)

## 6. IPC Commands (24 total)

### Dialogs (commands/dialogs.rs)
- `initial_open_path` — CLI/drag-drop path
- `open_file_dialog` — native open dialog
- `save_file_dialog` — native save dialog
- `open_known_file` — exchange known: token

### Document I/O (commands/document_io.rs)
- `read_document` — read + authorize + stream token
- `write_document` — text save with encoding preservation
- `write_document_base64` — binary save (DOCX)
- `revoke_path` — revoke authorization
- `file_fingerprint` — mtime + size
- `watch_file` / `watch_files` — file watching

### HTML Assets (commands/html_assets.rs)
- `read_relative_asset` — CSS/image/font (8 MB cap)
- `read_relative_script` — JS/CJS (2 MB cap)
- `grant_relative_file` — linked file access

### Library (commands/library.rs)
- `list_pinned` / `list_recent` — file listings
- `is_pinned_path` / `toggle_pin` — pin management
- `record_recent` — history recording
- `save_view_state` — persist scroll/page/zoom

### External (commands/external.rs)
- `open_external` — scheme-locked URL opening
- `edit_image_external` — open in Paint
- `reveal_in_file_explorer` — reveal a brokered file in the OS file manager
- `list_system_fonts` — Windows registry fonts

## 7. Startup Sequence

1. Windows: configure WebView2 user data folder (`%LOCALAPPDATA%/ViewRight/webview2/`)
2. Register `viewright-stream://` custom URI scheme
3. Register single-instance plugin (focuses existing window on second launch)
4. Register dialog plugin
5. Initialize SQLite DB (with in-memory fallback)
6. Initialize empty PathBroker and WatcherState
7. Register drag-drop handler (grants path, emits `open-file`)
8. Register 24 IPC commands
9. Frontend loads: `main.tsx` → `SettingsProvider` → `App`
10. `useReadyShow()` — reveal window after first paint
11. `useDocumentRuntimeEffects` — restore untitled drafts, open initial file, hydrate state
12. Sidebar, Toolbar render; empty state shown if no documents

## 8. Events

| Event | Source | Payload | Trigger |
|-------|--------|---------|---------|
| `open-file` | app_lifecycle, lib.rs | granted path string | Second instance / drag-drop |
| `file-changed` | watcher | changed path string | External file modification |

## 9. Data Flow: Open File

```
User action (dialog/drag-drop/sidebar/palette)
  → useDocuments.open(path)
    → isUnsupportedBinary()? reject
    → readDocument(path) [IPC → Rust]
      → path_broker.authorize
      → documents.read() — format detection, encoding, content
      → mints stream token for binary formats
      → loads saved view state from SQLite
    → add to openDocs, set view mode
    → activate(path) — watch file, check fingerprint
    → recordRecent() → SQLite
  → DocumentRouter switches on format
    → lazy-loads appropriate viewer
    → viewer mounts, registers SearchProvider
```

## 10. Data Flow: Save

```
Ctrl+S / Save button
  → useDocuments.onSave(doc)
    → web: no-op
    → image: writeImagePayload() or onSaveAs()
    → untitled: delegates to onSaveAs()
    → text: writeDocument(path, text, encoding) [IPC]
      → Rust: encode_text() — preserves original encoding
      → markSelfSaved() — suppress watcher echo
      → refreshFingerprint()
      → update openDocs content
      → clean draft from localStorage
```

## 11. Vendored Dependencies

The `vendor/docx-editor/` directory contains 4 packages from `@eigenpal/docx-editor`:
- Overridden via `pnpm.overrides` in package.json
- Path dependencies: `file:./vendor/docx-editor/packages/{react,core,i18n,agents}`
- Should not contain nested `.git`, `.github`, or `node_modules`
