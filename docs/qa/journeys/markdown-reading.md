# Markdown reading width, font size and line spacing
Covers: #353 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files (copy them to a scratch folder; keep `read.md` in a folder named `docs`):
- `docs/read.md`: fixture `docs/qa/fixtures/markdown-reading/read.md`, 74 bytes, SHA-256 `0018496d0e1a958c1b6e6a5dea98111155bd66e8296b6243cf9f07106522a006`:
```
# Reading title

first paragraph of the reading journey

second paragraph
```
- `pics.md`: 90 bytes, SHA-256 `d43e7739271230930d85bfe1a6ad22e89ba751c3776cc1de5a2afd1da42b8167`.
- `img/logo.png`: 120 x 40 pixels, 139 bytes, SHA-256 `f0a5245864070eb0755ccc7ea0cbf4f2a6f2436f609a3bb27e89b892986f8c54`.
- `space name.png`: 64 x 64 pixels, 136 bytes, SHA-256 `5e84676283f345b9fbd7c0516e1561e36c0759e19e09a721c3f7967041b3be41`.

Keys: Cmd = Cmd on Mac, Ctrl on Windows. Open files with `right-ctl viewright open <absolute path>`. Before step 1 send `set_viewport` 1440 x 900 and keep that size.

Selectors:
- Document: `[data-vr-pane-state="active"] .vr-pm-markdown-doc` (call it DOC).
- Second paragraph: the `DOC p` whose text is `second paragraph` (find it with `dom`, `all`).
- Settings: `button[aria-label="Settings"]`, the dialog `[role="dialog"]`, `button[aria-label="Close settings"]`.
- Sliders: `[role="dialog"] input[aria-label="Markdown font size"]`, `... "Markdown line spacing"`, `... "Markdown reading width"`.

The sliders are in Settings > Typography, group "Markdown reading": reading width (480 px to 1400 px), font size (12 px to 28 px) and line spacing (1.2 to 2.4). A slider with no override has no "follow Typography" button and its readout ends with "(follows the settings above)".

Settings document: `settings-v2.json` in `~/Library/Application Support/Orthic Labs/ViewRight/` (Windows: `%LOCALAPPDATA%\Orthic Labs\ViewRight\`). Read it outside the app.

CSS variables: read them in the `style` attribute that `dom` gives for `html`. `dom` cuts an attribute at 2048 characters; a name missing from a cut value proves nothing.

## 1. Markdown reading width, size and spacing apply live, persist across a restart, reset with Follow Typography, and never touch the file
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/read.md` | Within 90 s the tab is selected: `[data-vr-tab-path][aria-selected="true"]` has a `data-vr-tab-path` ending `/docs/read.md` (either separator). Within 60 s DOC is present. |
| 2 | `dom` on `html`. If one of the three names below is there, an earlier choice is stored: clear it as in steps 14 to 18, then start again | The `style` attribute has no `--md-measure`, no `--md-size` and no `--md-leading`. |
| 3 | `dom` on DOC and on the second paragraph; take a screenshot | Record the baseline: paragraph `box` height, and left padding (paragraph `box.x` minus DOC `box.x`). |
| 4 | Click the Settings button | The dialog `[role="dialog"]` is present. |
| 5 | Click the "Typography" button in the dialog | The "Markdown font size" slider is present, with the other two. |
| 6 | Click the "Markdown font size" slider, press End | Its `value` is `28`. Readout `28px`. |
| 7 | Click the "Markdown line spacing" slider, press Home | Its `value` is `1.2`. Readout `1.20`. |
| 8 | Click the "Markdown reading width" slider, press Home | Its `value` is `480`. Readout `480px`. |
| 9 | Within 30 s, read the settings document | `markdownFontSizePx` is 28, `markdownLineHeight` is 1.2 (within 0.001), `markdownReadingWidthPx` is 480. |
| 10 | Close the dialog | `[role="dialog"]` is absent. |
| 11 | Within 30 s, `dom` on `html` | `style` has `--md-size: 28px`, `--md-measure: 480px`, `--md-leading: 1.2`. |
| 12 | `dom` on DOC and the second paragraph; screenshot | The one-line paragraph's `box` height is 33.6 (28 x 1.2) within 0.6, and differs from step 3. The left padding is greater than in step 3. The text is larger and the column narrower; the words are the same. |
| 13 | Blocked until a session can restart the app. Restart it in the same data and open `docs/read.md` | Tab and DOC as in step 1. Within 60 s `style` on `html` has `--md-size: 28px`, `--md-measure: 480px`, `--md-leading: 1.2`. Within 30 s the settings document holds 28, 1.2, 480. |
| 14 | Open Settings, click "Typography" (if step 13 is blocked, do this in the same run) | The sliders read `28`, `1.2`, `480`. |
| 15 | Scroll to and click `button[aria-label="Markdown font size: follow Typography"]` (up to 3 clicks, 8 s each) | `style` on `html` no longer has `--md-size`; `markdownFontSizePx` is null or absent in the settings document. The button goes and the readout ends "(follows the settings above)". |
| 16 | The same with `Markdown line spacing: follow Typography` | `--md-leading` is gone; `markdownLineHeight` is null or absent. Same readout ending. |
| 17 | The same with `Markdown reading width: follow Typography` | `--md-measure` is gone; `markdownReadingWidthPx` is null or absent. Same readout ending. |
| 18 | Close the dialog | It is absent. The paragraph `box` height equals step 3 (baseline text size is back). The screenshot looks like step 3. |
| 19 | Compare the SHA-256 of `docs/read.md` with the fixture | Byte-identical (74 bytes). |
| 20 | `wait` `[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]`, `absent`, 10 s | The tab has no dirty dot. |

## 2. Pictures next to the file show, a missing one says so
Setup: the folder holds `pics.md`, `img/logo.png` and `space name.png`. The document has the lines `Inline ![logo](img/logo.png) here.`, `![spaced](<space name.png>)` and `![missing one](nope.png)`, with a blank line between them.
| Step | Do | Expected |
|---|---|---|
| 1 | Open `pics.md`; `dom` on `img[alt="logo"]` and `img[alt="spaced"]`; screenshot | The logo shows inside its line at its own size (box 120 x 40), up to the width of the text. The second picture shows too (box 64 x 64). |
| 2 | `dom` on `[role="img"][aria-label="Picture not found: missing one"]` | A small box reads `Picture not found: missing one`. |

## 3. A picture from the web never reaches this computer or the private network, or another site

Not run in the app yet. Needs the internet. Read what a picture shows with `dom` on the paragraph; its button is `[data-vr-remote-image-control]`.

| Step | Do | Expected |
|---|---|---|
| 1 | Start `nc -lk 127.0.0.1 8791 > hits.txt` (Windows: any listener that writes down what connects). Run `curl -m 2 http://127.0.0.1:8791/control`, then empty `hits.txt`. | `hits.txt` held the `curl` request, so the listener works. It is now empty. |
| 2 | Write `web.md` with four paragraphs, one picture each: `![here](http://127.0.0.1:8791/a.png)`, `![name](http://localhost:8791/a.png)`, `![direct](https://avatars.githubusercontent.com/u/9919?v=4)`, `![moved](https://github.com/github.png)`. Open it. | Four buttons read `Allow images from` and the site. No picture shows. `hits.txt` is empty. |
| 3 | Click the buttons for `http://127.0.0.1:8791` and `http://localhost:8791`. | Within 30 s both read `Image unavailable`. `hits.txt` is still empty: nothing connected. |
| 4 | Click the button for `https://github.com`. Its picture is sent on to `avatars.githubusercontent.com`, which was not allowed. Check with `curl -sI https://github.com/github.png`. | Within 30 s it reads `Image unavailable`. |
| 5 | Click the button for `https://avatars.githubusercontent.com`. | Within 30 s that picture shows, so step 4 was refused for the redirect and not for the network. The `github.com` one still reads `Image unavailable`. |
| 6 | Stop the listener. | `hits.txt` is empty. |

## Also check by eye

- At line spacing 1.2 the lines are visibly tighter. At a 480 px measure the text column is narrower, with wider margins.

## Not observable from outside
- The computed font size is not readable; it is shown by the paragraph height at a known spacing (steps 12 and 18).
- No order can clear the WebView's saved page storage (`localStorage`) before the restart, so step 13 cannot prove the settings were read from the settings document alone.
