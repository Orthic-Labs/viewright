> Historical (2026-10-04). Current state: state.md.

# Assignment: ViewRight — horizontal tabs in the titlebar + Finder/Explorer sidebar

Code only. Do NOT run tests, builds, typecheck, formatters, installs, git, cargo, or dev servers. Do NOT commit. Do NOT edit existing tests (you may add new test files). The integrator verifies afterwards.

Repo: /Volumes/D/claude/viewright. Read `docs/agent-rules.md`, `AGENTS.md`, `docs/ARCHITECTURE.md` first.

**Visual spec (match it):** `docs/design/viewright-tabs-explorer.html` — open it in a browser and use every control (theme, macOS/Windows, toggle sidebar, open 10 more files, the cards button). The mockup is the look; this document is the behaviour. Where they disagree, this document wins.

## What changes

Today open documents are rows in the sidebar (`src/app/sidebar/*`), the active row fusing into the page. New model:
- **Open documents = horizontal tabs in the titlebar.** The active tab fuses down into the page (same fill as the page, concave 12px curves at both bottom corners — reuse/adapt `src/app/sidebar/SidebarTabFuseCurves.tsx`).
- **Sidebar = files on disk:** sections Pinned, Recent, Locations (folder tree). It no longer lists open documents.

## Locked — do not change
- Fused shell: sidebar and titlebar are one continuous chrome surface; the page sits inset with the curved top-left corner where it meets the sidebar (square when the sidebar is collapsed).
- Sidebar scrollbar stays on the OUTER LEFT edge (existing `[direction:rtl] [&>*]:[direction:ltr]` pattern, `SidebarExpandedPanel.tsx:208`).
- Theme tokens (`src/settings/themes.ts`), fonts, Phosphor icons, format colours/`FileTypeIcon`, existing shortcuts, floating format bar, `DocStatsPill`, native macOS menu bridge (`src-tauri/src/lib.rs`, `src/app/shell/nativeMenu.ts`), glass rules in `src/styles/index.css`.
- Path broker security model (`src-tauri/src/path_broker.rs`): the webview only ever receives broker-granted paths for files; follow `list_sibling_images` in `src-tauri/src/commands/document_io.rs` (canonicalize, symlink-escape guard, `spawn_blocking`, natural sort).
- No new dependencies (Rust or JS). `notify` is already a dependency for watching.

## Part A — Tabs (frontend)
State already exists: `useDocumentTabs()` in `src/app/App.tsx` (`openDocs`, `activePath`, dirty sets, `activate`, close). The tab strip is a new view of the same state — do not create a second source of truth.

1. New `src/app/tabs/TabStrip.tsx` rendered in the titlebar (`src/app/Toolbar.tsx` / shell), to the right of the sidebar column; when the sidebar is collapsed it starts after the traffic lights + sidebar toggle.
2. Tab = format icon tile + name (+ dirty dot) + close. Sizing: `flex: 0 1 220px`, `min-width: 104px` (icon + ~8 chars stays readable); active tab `min-width: min(170px, 30%)`. Beyond min width the strip scrolls horizontally (no visible scrollbar, wheel/trackpad scroll works); active tab is scrolled into view on activate. Name end fades (mask), no ellipsis.
3. Inactive tab close button overlays the name end on hover only (doesn't reserve space). Dirty tab shows a dot instead of × until hovered.
4. `+` (new untitled document, ⌘T / Ctrl+T) sits right after the last tab, sticky at the strip's right edge when it scrolls.
5. Empty titlebar space remains a window drag region (`data-tauri-drag-region`); tabs and buttons are not.
6. Interactions: click activates; middle-click closes; drag to reorder (pointer events, keep order in the existing tab state); context menu reuses `SidebarDocumentMenu` items (pin, reveal in Finder/Explorer, copy path, close, close others, close to the right).
7. Keyboard/a11y: `role="tablist"`/`role="tab"` with `aria-selected`, `aria-controls` the document pane (`role="tabpanel"`); roving tabindex; ←/→ move focus, Enter/Space activate, Delete closes; ⌘1–8 tab N, ⌘9 last tab, ⌃Tab / ⌃⇧Tab next/previous (Ctrl on Windows) — add to the native macOS Window menu too. Tooltip = full path. Targets ≥24px.
8. **Tab overview** (button at the strip's right end, shows the tab count when >3; ⌘⇧A / Ctrl+Shift+A): popover with search field (focused on open), type chips with counts (All, PDF, Markdown, Word, Images, HTML, Text — hide zero-count chips), list of matching tabs (icon, name, “Edited” if dirty, current one highlighted), footer “N of M tabs” and “Close N” (only when a filter/search is active; dirty tabs go through the existing unsaved-changes flow). Overview button is always visible, outside the scrolling strip. Each row shows full filename, parent folder path (muted second line) and an unsaved indicator. Bulk action label names type and count — “Close 8 PDFs”, “Close 3 Word documents”, “Close 5 tabs” for search-only — and adds “· 2 unsaved, will ask” when dirty tabs are included; dirty tabs always go through the existing unsaved-changes prompt. Keyboard: ↓/↑ move between the search field and rows, Enter in the field opens the first match, Enter on a row switches to it, Escape closes and returns focus to the button. Reuse `Popover` from `src/app/sidebar/SidebarPrimitives.tsx`.
9. Windows: tabs sit left of the existing caption buttons; no traffic lights. Reuse the current Windows titlebar code path — only the content between changes.

## Part B — Explorer (Rust)
New file `src-tauri/src/commands/explorer.rs`, registered in `lib.rs`:
- `explorer_locations() -> Vec<Location>`: Mac: Home, Desktop, Documents, Downloads, iCloud Drive (`~/Library/Mobile Documents/com~apple~CloudDocs` if it exists), mounted volumes (`/Volumes/*`, startup disk named from its volume name). Windows: Home, Desktop, Documents, Downloads, OneDrive (`%OneDrive%` if set), each existing drive letter. Linux: Home + `/`. `Location { id, label, kind, dir }`.
- `explorer_list_dir(dir: String) -> Vec<Entry>`: off the IPC thread (`spawn_blocking`); one level only (lazy tree). Skip hidden/dot entries and OS junk (`.DS_Store`, `desktop.ini`, `$RECYCLE.BIN`). `Entry { name, kind: "dir" | format id | "other", modified, size, path }` where `path` for **supported files** is broker-granted (`broker.grant_existing_file_path`) and for dirs is the canonical dir path; unsupported files return `kind:"other"` and no grant. Use `documents::format_of` for kind. Directories first, then natural sort (reuse `natural_cmp`). Cap 5,000 entries per dir with a `truncated` flag. Permission-denied → typed error the UI can show (“ViewRight needs access to Documents — allow in System Settings ▸ Privacy”), not a crash.
- `explorer_watch_dir(dir)` / `explorer_unwatch_dir(dir)`: non-recursive watch of expanded folders via the existing watcher infrastructure (`src-tauri/src/watcher.rs`), emitting `explorer:changed { dir }` so the UI re-lists that folder.
- Pinned folders: extend persistence (`src-tauri/src/persistence.rs`, `commands/library.rs`) so pins accept directories as well as files; add `list_pins` if not present returning both.
- Add unit tests in `src-tauri/src/commands/explorer_tests.rs` (or the module) for: hidden-file filtering, dirs-first natural sort, symlink escape not granted, truncation flag.

## Part C — Explorer (frontend)
Replace the open-documents list in `SidebarExpandedPanel.tsx` with sections (collapsible, state remembered): **Pinned** (pinned folders then files), **Recent** (existing `list_recent`, show 5 + “Show more”), **Locations** (lazy tree from Part B).
- Tree row: caret, folder icon or `FileTypeIcon`, name, ellipsis; indent 14px/level; unsupported files shown dimmed and not openable; context menu: open, reveal in Finder/Explorer, pin/unpin, copy path.
- Click a supported file → opens it (or focuses its tab if already open) through the same open path recents use.
- **Reveal current file:** when the active tab changes, expand the tree to that file's folder and select it (if it's under a location); scroll it into view without stealing focus.
- Selection: current file row gets a quiet fill (`chromeHover`) + semibold; hover tooltip = full path.
- Remember across launches (settings store via `settings_set`): expanded folders, section open/closed, sidebar width, scroll position.
- Type filter for the explorer is NOT in scope.
- Collapsed sidebar: no rail list any more — collapsed means hidden (⌘\ / Ctrl+\ toggles); keep the existing collapsed toggle button position. Remove `SidebarCollapsedRail.tsx` usage only if nothing else needs it.
- Tree is keyboard navigable (`role="tree"`/`treeitem`, ↑↓ move, →/← expand/collapse, Enter opens), focus ring visible.

## Session/startup
Existing `save_session`/`load_session` keep restoring tabs in order; persist tab order after reorder.

## Owned paths
`src/app/tabs/*` (new), `src/app/Toolbar.tsx`, `src/app/App.tsx` (wiring only), `src/app/Sidebar.tsx`, `src/app/sidebar/*`, `src/app/shell/*` (layout only), `src/styles/index.css`, `src/app/chrome.tsx`, `src-tauri/src/commands/explorer.rs` (new), `src-tauri/src/commands.rs`/`lib.rs` (registration + Window menu items), `src-tauri/src/persistence.rs`, `src-tauri/src/commands/library.rs`, `src-tauri/src/watcher.rs`, `src-tauri/capabilities/*` only if a new command needs it.

## Return
(a) files changed, (b) per part: what was done and anything not done, (c) Rust command signatures + event names exactly, (d) existing tests likely to break (file + assertion) — especially `src/app/Sidebar.test.tsx`, `src/app/Toolbar.test.tsx`, `src/app/chrome.test.tsx`, `src/app/App.test.tsx`.
