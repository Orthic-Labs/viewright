# Running a journey

A tester, a person or an agent, runs the pages in `journeys/` against `viewright-dev`: the real app plus a control door, never packaged or shipped. The door is eyes and hands only. It runs no script in the page and reports no pass or fail; the tester compares what happened with the page's Expected column and records the result in `ACCEPTANCE.md`.

## A session

1. Quit ViewRight. `right-ctl qa open --app viewright --exe <absolute path of viewright-dev>` sets the app's data aside and starts the app hidden. Add `--visible` only when a page asks for it.
2. Copy the page's sample files to a new scratch folder and record their SHA-256.
3. Accept the terms if they are shown, then open a file with `right-ctl viewright open <absolute path>`.
4. Send orders: `right-ctl qa do --app viewright` reads a JSON list of `{"method", "params"}` from standard input and stops at the first one that fails.
5. `right-ctl qa close --app viewright` ends the app and puts the data back. Its report must say the restore is verified.

A page that relaunches the app quits it and starts it again in the same data; `qa close` followed by `qa open` does not do that, because it puts the earlier data back. Until a session can restart the app, record those steps as blocked ([#393](https://github.com/bogusyogi/viewright/issues/393)).

## Shared steps and time limits

A limit on the page wins. Where a page gives none, use these. Anything slower is a fail.

| What | How, and how long |
|---|---|
| Start | The app answers `qa open` within 120 s. Within 60 s more it shows the terms (`.rk-legal-gate`) or the workspace (`[data-vr-content-plane]`). |
| Terms | Click the radio button and the checkbox until each reads checked: up to three clicks each, 2 s apart. The agree button is enabled within 10 s. The workspace is there and the terms are gone within 30 s. |
| Window | 1440 x 900 before the first step. |
| Find a control, row, tab or link | Within 20 s it is there, enabled, and has a width and height above 0. This holds inside a preview frame too. |
| Click it | If nothing changes within 8 s, click again, three clicks at most. Stop as soon as it has changed: one click too many can undo it. |
| Edit | A file opens for reading. The toggle `[data-vr-edit-toggle]` reads `edit` or `done`; click it only while it reads `edit`. |
| Find bar and command palette | If it does not open within 6 s, press the keys again, three times at most. The find status settles within 30 s. |
| Dialogs | Open or close within 20 s. |
| Type | The field or editor has the focus within 15 s of the click. The typed text shows within 15 s. |
| Select all of a field's text | Triple-click it: `click` with `count` 3. Check the selection in a screenshot. `cmd+a` can fail while the window is hidden. |
| Status item in the title bar | `[data-vr-doc-status-bar]` has a width and height above 0 within 10 s. |

## Orders

| Order | Takes | Gives |
|---|---|---|
| `wait` | one of `selector`, `role`, `text`, or `anyOf`; `state`: `present`, `absent`, `visible`, `hidden`, `checked`, `enabled`, `open`, `value`, `text`, `attribute`; `equals`, `name`, `timeoutMs` | succeeds when the state is reached |
| `dom` | `selector`, `role` or `text`; `all`; `styles` | text, attributes, position, checked, disabled, value, open, focused, and a few colours and outlines |
| `ax` | nothing | the controls with their names and positions |
| `screenshot` | `mask` | a picture of the window |
| `click`, `move`, `drag`, `pointer`, `wheel` | `x`, `y` in window points (`drag`: `x1`, `y1`, `x2`, `y2`); `count` 2 for a double-click, 3 for a triple-click | real pointer input |
| `key`, `type` | `key` such as `cmd+z`; `text` | real keyboard input |
| `set_viewport`, `set_position`, `focus` | size or place | moves or sizes the window |
| `timing` | nothing | page load times |

To click a control, read its `box` with `dom` and click the centre.

`dom` and `wait` see the main page only. Text inside an HTML preview is in a frame of its own: check it in a screenshot, or in the saved file. The caret's exact offset, scroll offsets and the page's own script state cannot be read; judge them from positions and pictures. Files on disk are read outside the app, with `shasum` or a ZIP or PDF reader.

## What the door cannot reach

Native menus, right-click menus, file dialogs, the general clipboard and dropping a file on the window. Do those by hand, or record them as not run.
