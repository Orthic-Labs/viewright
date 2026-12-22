# Release audit: the 38 findings left open on 22 December, rechecked 23 December 2026

The audit of 22 December found 141 faults. 103 were fixed that day. This page settles the other 38, read again in
today's source. "Read" means the source was read, not that the fault was replayed in the app.

## Fixed since (20)

HTML: inline tags such as `sub` and `mark` lost on Done (5); empty links (7, 131); Escape and Alt+arrows while editing in
the page (17). Markdown: paste dropped after an edit (41). Text: Windows line endings lost (49); paste dropped (123, 144);
rollback after a commit (124). MDX: import matching and rewriting now use the parsed document (50, 51); the preview
stays loaded in full-screen source (125). PDF: empty module (32); made-up save result (96). Drafts: a stale draft is kept,
not deleted (62). Files: listing a folder grants nothing (73, 89). Print: a page can no longer open the print dialog
on its own (the rest of 1). Find: a pattern that could freeze the app is refused before any search runs (120).
HTML sub-page save: the writer compares the content hash, so a failed date check cannot overwrite a newer file (145).

## Kept as designed (7)

| No. | What | Why |
|---|---|---|
| 74, 81 | A typed or pasted path opens without a prompt | Only the app's own window can ask; `refuse_page_script` rejects a page in the preview. The outdated comment is corrected. |
| 75 | Saves of Word, PDF and image files carry no hash | Every save first compares the file's date and size with the ones read, and asks if they differ. A change in the moment between check and write is not caught. |
| 77 | Watching a folder or showing a file in Finder needs no grant | Neither reads file contents, and pages cannot call them. |
| 82 | Opening a file clears its macOS download mark | Stated in the shared code: otherwise macOS blocks later opens of a file the person chose. |
| 84 | A file opened for reading can also be saved | It is an editor; saving needs the person's action. |
| 137 | `url()` in a style is kept while editing | The preview's content policy decides what may load. The comment now says so. |

## Known limits, not fixed (11)

| No. | What a person can notice |
|---|---|
| 13 | None found: a locked part of a page is matched by count, not position. No way to reach a wrong match was found. |
| 20 | A key pressed within 1.5 seconds of Reload can reload the page once more. |
| 30, 85 | Printing or editing a very large PDF holds it in memory. The size at which this hurts is unmeasured. |
| 95 | If the settings store and its fallback both fail, turning diagnostics off may not survive a restart. |
| 98 | None today: a dropped setting key belongs to an option ViewRight does not show. |
| 111, 126, 140 | None found in Markdown up to 600 KB: a letter takes 6 to 21 ms, Return 17 to 31 ms and Undo about 1 second (measured on the editor code, outside the app). |
| 113 | The welcome screen's code loads at every start. Cost unmeasured. |
| 127 | Find in a very slow page can show 0 first; the real count follows when the page answers. |

## Known faults in the libraries we ship (23 December 2026)

Checked the locked web packages with `pnpm audit --prod` and the locked Rust crates against the RustSec advisory list.
The build gate runs neither check, so both have to be run by hand before a release.

- Updated because an advisory named them: DOMPurify 3.5.1 (page cleaning), parse5 8.1.1, es-toolkit 1.53.1, ws 8.23.2,
  semver, serde_json 1.0.157, url 2.5.9, cookie 0.18.4 and curve25519-dalek 5.1.0.
- Left: glib 0.18.5 and the zbus and zvariant crates are used on Linux only, which ViewRight does not ship.
- Left: chrono, ttf-parser and proc-macro-error are listed as no longer maintained. No fault is known in them.
