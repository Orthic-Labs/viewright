# Changelog

All notable ViewRight release changes are recorded here. The project follows the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) structure and uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html) for release numbers.

> From 0.1.20 on, only two published versions have an entry: macOS 0.1.111 and Windows 0.1.43. Customers have macOS 0.1.123 and Windows 0.1.48; what those later patches changed is in git (`git show 6d6e9262:state.md`).

## Unreleased

### Changed

- ViewRight's source is licensed under Apache-2.0. The first-run screen asks
  only that you read the privacy notice.
- Sentient and Switzer are replaced by Newsreader and Inter. A saved choice of
  either font moves to its replacement. The wordmark keeps its look and is now
  drawn as outlines.

### Added

- A new look: documents sit on a rounded page inside a quiet frame, with light
  and dark grey themes, tabs in the title bar and one tool bar under the page.
- Two documents side by side, pinned tabs, and a preview of each tab on hover.
- Search for text in every text file of a folder.
- PDF: fill in forms on the page, draw a signature, list notes and highlights, rearrange
  and extract pages, black out content so it is removed from the file, make
  scanned pages searchable, and present full screen.
- Tables for CSV files, a tree for JSON, colours and folding for code, and a
  log view that follows new lines.
- Markdown page and source side by side.
- Word: comments, tracked changes, headers and footers in view, and Save as PDF.
- Images: HEIC and TIFF, camera details and location, and printing at actual
  size.
- Save as PDF for every document that prints.

### Fixed

- Undo in Markdown puts the cursor back where it was before the edit.
- Lists started in a Word file keep their bullets or numbers when the file is
  opened in Word, and never take over the style of a list already in the file.
- Local HTML pages now load assets that live outside the file's own folder, the
  way a browser does. Opening an HTML file grants that tab a *site root* — the
  nearest enclosing project directory, found by walking up for markers such as
  `.git`, `package.json` or `Cargo.toml` — and relative references resolve
  anywhere inside it. A gallery in one subfolder referencing `../repos/...`
  previously rendered every image as a placeholder; there was no size or path
  problem to fix, the reads were simply confined to the document's directory.
- Video and audio in local HTML stream instead of being inlined. Base64
  inlining capped media at 8 MiB and could not answer range requests, so large
  clips failed outright and playable ones could not seek. Media is now served
  over a tokenized `viewright-site://` protocol with HTTP range support and no
  size ceiling.
- `srcset`, `poster`, `@import`, inline `style="url()"`, `<track>` and web
  fonts now resolve in local HTML previews. These were never rewritten by the
  asset inliner, so they silently failed; the preview now carries a `<base>`
  and the WebView resolves them itself.
- Filenames containing spaces or non-ASCII characters resolve in HTML
  previews (the URL was not percent-decoded before hitting the filesystem).
- An image the preview cannot read is labelled "Image unavailable" rather than
  "Image not found" — the read can also fail on containment or size, and
  asserting the file was missing sent people looking for the wrong problem.
- A file changed by another program is no longer overwritten. ViewRight asks
  first, and closing that question does not count as "keep mine".
- Editing Markdown changes only what you typed. Pressing Enter no longer
  rewrites escapes, tables or spacing elsewhere in the file, and typing in a
  code block after an earlier edit goes to the right place.
- Pressing Enter in a large Markdown file is immediate.
- Text recognition works from the first click on a scanned page.
- Text recognition works on scans with a very large page. They were refused as
  too big.
- The size shown for a very large image is the size of the file, and it follows
  a quarter turn.
- The image tools show their names beside the icon, and their panels are easier
  to read.
- Editing a PDF is marked Experimental, as editing a Word file is.
- An edited picture that is too large to save says how large it is and what the
  limit is.
- Typing in a Word document works after pressing Edit.
- Editing a line of a PDF shows its words at their real size, and a letter the
  PDF's own font does not have is refused with the reason instead of being saved
  as an empty box.
- Pictures stored next to a Markdown file show on the page. A picture that
  cannot be found says so.
- When a file with unsaved edits was moved or deleted, ViewRight says so and
  offers Save as.
- An HTML page that froze the app no longer freezes the next launch: it opens
  with scripts off.
- Find in PDFs finds words drawn in pieces, marks every match, and accepts
  everyday patterns such as `\d+-\d+`.
- A password-protected PDF asks for its password once, not again after a zoom.
- Undoing the last change to a PDF shows it as saved again.
- Web pages in hidden tabs go quiet and slow down.
- The notice about a missing site root shows only on pages that need one.

### Security

- The site-root grant is display-only. It is scoped to a MIME allowlist,
  refuses `.env`-style files, rejects symlinks that resolve outside the root,
  and is revoked when its tab closes. `connect-src` deliberately excludes
  `viewright-site:`, so a local page can render granted files but cannot read
  their bytes back and send them anywhere — matching what a browser permits a
  `file://` document.
- A page in the preview cannot open files or the print dialog by itself.
- Licence records and sign-in tokens are kept in the system's secure storage,
  not in web storage.

## 0.1.111 (macOS) - 2026-08-28

### Fixed

- PDF: text set in the subset fonts most design tools and slide programs embed
  can be edited, and the page is checked after the edit.
- PDF: selecting text on the page works again.

## 0.1.43 (Windows) - 2026-07-29

### Fixed

- Markdown and text files print as the document only, without the app around it,
  and wide code and tables wrap on paper.

## 0.1.19

### Changed

- Exported diagnostics now name each event. Telemetry previously carried only
  `kind` and `surface`, so every lifecycle event arrived as an anonymous
  `renderer_event` and every timing as a bare duration — an export could show
  how often something happened but never what. The call-site label now rides
  along as `name`.
- `detail` remains stripped from telemetry and is now covered by a test. It
  holds file paths, document names, and hrefs, none of which belong there.

## 0.1.18

### Fixed

- A corrupt database is no longer terminal. Previously the app fell back to an
  in-memory database and, because the unreadable file stayed on disk, did so on
  every later launch — silently dropping recents, pins, session restore, and the
  settings mirror for good. The bad file is now moved aside (kept for diagnosis)
  and a working persistent database is rebuilt in its place.
- Saving the session is atomic. The clear-then-reinsert pair ran outside a
  transaction, so a failure partway through left the previous session already
  deleted and the replacement half-written, and the next launch restored a
  truncated set of tabs or none at all.
- Recording a recent file is atomic. The insert and the 200-row prune ran as two
  independent statements, so a failed prune left the new row committed alone.
- Schema migrations are atomic. The migration and the row recording it were
  applied separately, so an interruption between them could leave a migration
  applied but unrecorded, or recorded but never applied. A migration that fails
  partway now leaves no partial schema behind.
- Unreadable view state no longer disappears silently. A missing row is still the
  ordinary first-open case, but a genuine read failure is now logged instead of
  being flattened into the default alongside it.

### Changed

- SQLite persistence now applies WAL, NORMAL durability, a five-second busy
  timeout, a 64 MB journal backstop, and memory-backed temporary work as one
  checked contract. Pragma failures are logged and returned instead of being
  silently discarded.
- Startup integrity checking uses `quick_check` instead of `integrity_check`.
  The old check cross-referenced every index against its table on the
  window-blocking startup path, so its cost grew with the user's history.
- The journal mode actually adopted is read back after configuration. SQLite
  reports a refused `journal_mode=WAL` as a result row rather than an error, so
  a filesystem that cannot do WAL previously downgraded the database silently.

### Operations

- Development and macOS/Windows packaging entry points now use the shared build
  guard to reap orphaned processes, avoid competing Rust builds, and reclaim
  stale Cargo cache.

## 0.1.17

### Added

- PDF links are clickable through the annotation layer (`f725f63`).

### Fixed

- Windows updater relaunch reliability, macOS Finder open-event routing, and
  paid-entitlement migration across updates.

### Performance

- Expensive PDF pages stay rendered across scroll-out (`8111b38`).

## 0.1.6

### Added

- Local-first editing and viewing across Markdown, text/code files, HTML, DOCX, images, and PDF.
- Session restore, brokered binary streams, shared Find, and paid updater access.

### Security

- PathBroker authorization for local file access and opaque-origin HTML/MDX preview sandboxes.
