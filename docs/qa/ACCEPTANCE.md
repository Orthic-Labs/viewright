# Acceptance checks by platform

The one list of what was checked in the real app, on which platform and at which commit. Update the row when a check runs again. The steps are in `docs/qa/journeys/`.

Mac results are from signed test builds driven through their control port, on sample files, with the app's real data restored and compared afterwards. Windows: the source builds and its automated checks pass at `9e87b043`. The app has not been run there, so every Windows row is "not run".

| Check | Mac | Last passing commit | Windows |
|---|---|---|---|
| Every main screen in the light and the dark look | pass | `011ac6a9` | not run |
| Tabs: open, close, reopen, return to the last one, two side by side | pass | `011ac6a9` | not run |
| Close or outside change with unsaved edits warns | pass | `011ac6a9` | not run |
| File moved or deleted while open: message, keep editing, save elsewhere | pass | `332a4989` | not run |
| Files on an external drive: outside change noticed, save keeps the file whole | pass | `011ac6a9` | not run |
| Markdown: maths, diagrams, footnotes, callouts, tables, tasks, code, local pictures | pass | `332a4989` | not run |
| Markdown: undo puts the text and the cursor back; the next words go where they belong | pass | `c52537da` | not run |
| HTML: browse, block edit, cancel, undo and redo | pass | `011ac6a9` | not run |
| PDF: 50 pages, outline, find | pass | `011ac6a9` | not run |
| PDF: fill a form on the page, save with Cmd+S and with `Save form`, reopen | pass | `c52537da` | not run |
| PDF: draw a signature, place it, save, reopen | pass | `c52537da` | not run |
| PDF: highlight text, save, list the note, delete it | pass | `d08cc28b` | not run |
| PDF: move, turn and delete pages, save; order and page count checked in the file | pass | `c52537da` | not run |
| PDF: present full screen, next page with Space and the button, leave (the test driver cannot send arrow keys) | pass | `d08cc28b` | not run |
| PDF: mark areas to black out, also right after the panel opens | pass | `d08cc28b` | not run |
| PDF: save the blacked-out copy (needs the system save window) | not run | | not run |
| PDF: text recognition on scanned pages | pass | `03afa69d` | not run |
| PDF: edit one line in 14 real files from different makers; only that line changes | pass | `91fe67a3` | not run |
| PDF: a letter the font lacks, a line that is too long, and text that cannot be read are refused with a message | pass | `91fe67a3` | not run |
| PDF: add text, undo, redo, save | pass | `7eced028` | not run |
| Word: 24 sample files open and look right | pass | `011ac6a9` | not run |
| Word: type and save in 16 sample files; nothing else in the file changes | pass | `332a4989` | not run |
| Word: bold, undo, new paragraph, table cell, alignment, suggestion, lists | pass | `7eced028` | not run |
| Images: 6 to 48 megapixels open; a file over the limit is refused with a message | pass | `03afa69d` | not run |
| Installer: signature valid (Mac: Developer ID, notarisation, both processor types) | pass | `9e87b043` | pass at `9e87b043` |
| Upgrade from the last published version keeps settings and recent files | not run | | not run |
| Saved Word files opened in Microsoft Word | not run: Word is not on this Mac | | not run |
| Printing on paper | not run | | not run |
| Native menus, right-click menus and file dialogs | not run: the test driver cannot reach them | | not run |

## Known limits of PDF text editing

- Text can only use letters that are in the font inside the PDF.
- Text whose font does not say which letter is which, and text in a reused form, cannot be edited.
- An edited line can grow into the empty space after it. It does not wrap to the next line.
