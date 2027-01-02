# Journey runner

Journeys run through RightKit's `qa-journeys` on the programs Gate stored (`[programs]` in `journeys.toml`; steps in RightKit `docs/RUNNING-JOURNEYS.md`). The `hidden` group holds every journey except the clipboard ones, which replace the real clipboard and need `VIEWRIGHT_QA_CLIPBOARD=1` on an idle machine. The memory soak is in the slow tier.

A run opens its own empty profile (`VIEWRIGHT_QA_RUN`), so the installed ViewRight can stay open and its data is never read. Not yet run on macOS. A failed journey restarts the app before the next one; a reset that cannot be read back blocks the rest. Journeys with a window are on hold until RightKit's tester stops reading the owner's data (rightkit#4058; Adrian, 2 January 2027).

# Acceptance checks by platform

The one list of what was checked in the real app, on which platform and at which commit. Update the row when a check runs again. The steps are in `docs/qa/journeys/`.

Mac results are from signed `viewright-dev` builds driven through their control port (`right-ctl` / `rightkit-qa-host`), on sample files, with the app's real data restored and verified afterwards (`62/62` non-clipboard Go journeys pass in `336.86 s` at `9d31f3ed`, plus `SIGTERM` + Dock Quit dirty-tab guard pass; 4 clipboard journeys `not run` on Mac without `VIEWRIGHT_QA_CLIPBOARD=1`). Windows results are from `viewright-dev.exe` driven on Dell through `right-ctl` (`66/66` Go journeys including all 4 clipboard journeys pass cumulatively across `4a3c8760`–`2aff95cc`, plus `9d31f3ed` `WM_CLOSE` `0.12 s` clean exit and hidden-window `vis=False` checks).

| Check | Mac | Last passing commit | Windows |
|---|---|---|---|
| Every main screen in the light and the dark look | pass | `9d31f3ed` | pass (`4a3c8760`–`9d31f3ed`) |
| Tabs: open, close, reopen, return to the last one, two side by side | pass | `9d31f3ed` | pass (`6079c88a`) |
| Close or outside change with unsaved edits warns | pass | `9d31f3ed` | pass (`9d31f3ed`) |
| File moved or deleted while open: message, keep editing, save elsewhere | pass | `9d31f3ed` | pass (`4a3c8760`) |
| Files on an external drive: outside change noticed, save keeps the file whole | pass | `011ac6a9` | not run |
| Markdown: maths, diagrams, footnotes, callouts, tables, tasks, code, local pictures | pass | `9d31f3ed` | pass (`4a3c8760`) |
| Markdown: undo puts the text and the cursor back; the next words go where they belong | pass | `9d31f3ed` | pass (`4a3c8760`) |
| HTML: browse, block edit, cancel, undo and redo | pass | `9d31f3ed` | pass (`9d31f3ed`) |
| PDF: 50 pages, outline, find | pass | `9d31f3ed` | pass (`2aff95cc`) |
| PDF: fill a form on the page, save with Cmd+S and with `Save form`, reopen | pass | `9d31f3ed` | pass (`4a3c8760`) |
| PDF: draw a signature, place it, save, reopen | pass | `9d31f3ed` | pass (`4a3c8760`) |
| PDF: highlight text, save, list the note, delete it | pass | `9d31f3ed` | pass (`4a3c8760`) |
| PDF: move, turn and delete pages, save; order and page count checked in the file | pass | `9d31f3ed` | pass (`4a3c8760`) |
| PDF: present full screen, next page with Space and the button, leave (the test driver cannot send arrow keys) | pass | `9d31f3ed` | pass (`4a3c8760`) |
| PDF: mark areas to black out, also right after the panel opens | pass | `9d31f3ed` | pass (`4a3c8760`) |
| PDF: save the blacked-out copy (needs the system save window) | not run | | not run |
| PDF: text recognition on scanned pages | pass | `03afa69d` | not run |
| PDF: edit one line in 14 real files from different makers; only that line changes | pass | `91fe67a3` | not run |
| PDF: a letter the font lacks, a line that is too long, and text that cannot be read are refused with a message | pass | `91fe67a3` | not run |
| PDF: add text, undo, redo, save | pass | `9d31f3ed` | pass (`4a3c8760`) |
| Word: 24 sample files open and look right | pass | `9d31f3ed` | pass (`9d31f3ed`) |
| Word: type and save in 16 sample files; nothing else in the file changes | pass | `9d31f3ed` | pass (`9d31f3ed`) |
| Word: bold, undo, new paragraph, table cell, alignment, suggestion, lists | pass | `9d31f3ed` | pass (`9d31f3ed`) |
| Images: 6 to 48 megapixels open; a file over the limit is refused with a message | pass | `9d31f3ed` | pass (`9d31f3ed`) |
| Installer: signature valid (Mac: Developer ID, notarisation, Apple silicon; Windows: Authenticode) | pass | `9e87b043` | pass at `9e87b043` |
| Upgrade from the last published version keeps settings and recent files | not run | | not run |
| Saved Word files opened in Microsoft Word | not run: Word is not on this Mac | | not run |
| Printing on paper | not run | | not run |
| Native menus, right-click menus and file dialogs | not run: the test driver cannot reach them | | not run |

## Known limits of PDF text editing

- Text can only use letters that are in the font inside the PDF.
- Text whose font does not say which letter is which, and text in a reused form, cannot be edited.
- An edited line can grow into the empty space after it. It does not wrap to the next line.
