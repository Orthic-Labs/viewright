# Running a journey

A tester, a person or an agent, runs the pages in `journeys/` against `viewright-dev`: the real app plus a control door, never packaged or shipped. The door is eyes and hands only. It runs no script in the page and reports no pass or fail; the tester compares what happened with the page's Expected column and records the result in `ACCEPTANCE.md`.

## A session

1. Quit ViewRight. `right-ctl qa open --app viewright --exe <absolute path of viewright-dev>` sets the app's data aside and starts the app hidden. Add `--visible` only when a page asks for it.
2. Copy the page's sample files to a new scratch folder and record their SHA-256.
3. Accept the terms if they are shown, then open a file with `right-ctl viewright open <absolute path>`.
4. Send orders: `right-ctl qa do --app viewright` reads a JSON list of `{"method", "params"}` from standard input and stops at the first one that fails.
5. `right-ctl qa close --app viewright` ends the app and puts the data back. Its report must say the restore is verified.

A page that relaunches the app quits it and starts it again in the same data; `qa close` followed by `qa open` does not do that, because it puts the earlier data back. Until a session can restart the app, record those steps as blocked ([#393](https://github.com/bogusyogi/viewright/issues/393)).

## Orders

| Order | Takes | Gives |
|---|---|---|
| `wait` | one of `selector`, `role`, `text`, or `anyOf`; `state`: `present`, `absent`, `visible`, `hidden`, `checked`, `enabled`, `open`, `value`, `text`, `attribute`; `equals`, `name`, `timeoutMs` | succeeds when the state is reached |
| `dom` | `selector`, `role` or `text`; `all`; `styles` | text, attributes, position, checked, disabled, value, open, focused, and a few colours and outlines |
| `ax` | nothing | the controls with their names and positions |
| `screenshot` | `mask` | a picture of the window |
| `click`, `move`, `drag`, `pointer`, `wheel` | `x`, `y` in window points (`drag`: `x1`, `y1`, `x2`, `y2`); `count` 2 for a double-click | real pointer input |
| `key`, `type` | `key` such as `cmd+z`; `text` | real keyboard input |
| `set_viewport`, `set_position`, `focus` | size or place | moves or sizes the window |
| `timing` | nothing | page load times |

To click a control, read its `box` with `dom` and click the centre.

`dom` and `wait` see the main page only. Text inside an HTML preview is in a frame of its own: check it in a screenshot, or in the saved file. The caret's exact offset, scroll offsets and the page's own script state cannot be read; judge them from positions and pictures. Files on disk are read outside the app, with `shasum` or a ZIP or PDF reader.

## What the door cannot reach

Native menus, right-click menus, file dialogs, the general clipboard and dropping a file on the window. Do those by hand, or record them as not run.
