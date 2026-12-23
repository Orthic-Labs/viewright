# Regex find in an interactive HTML page
Covers: #91 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/page.html`: fixture `docs/qa/fixtures/find-regex/page.html`, 103 bytes, SHA-256 `1e54602f1e1aa5695af5befa33b8652fd0bf13d016b66ebf71f2d47f41095c32`. Copy it into a scratch folder named `docs`. It has no trailing newline:
```
<!doctype html><title>t</title><main><h1>Local HTML page</h1><p>Another Local HTML paragraph</p></main>
```

Keys: Cmd = Cmd on Mac, Ctrl on Windows. Open the file with `right-ctl viewright open <absolute path>`.

Selectors:
- Preview frame: `[data-vr-pane-state="active"] iframe[title="Interactive HTML preview"]`. The text inside it is checked by screenshot.
- Find bar `[role="search"][aria-label="Find in document"]`, field `[aria-label="Find text"]`, toggle `button[aria-label="Regex"]`, status `[role="search"][aria-label="Find in document"] [role="status"]` (screen-reader text; read with `dom` or `wait` state `text`).

## 1. Regex on matches in the HTML page, regex off finds none, an invalid pattern is reported
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/page.html` | Within 90 s the selected tab's `data-vr-tab-path` ends `/docs/page.html`. Within 60 s the preview frame is present, showing heading `Local HTML page` and paragraph `Another Local HTML paragraph`. |
| 2 | Press Cmd+F. If the bar does not open within 6 s, press again (three times at most) | The Find bar is present. Its counter reads `0 / 0`. |
| 3 | Click the Regex toggle (up to 3 clicks, 8 s each) | `aria-pressed="true"`. |
| 4 | Click the field and type `Loc[a-z]+ HTML` | Within 30 s the status reads `Match 1 of 2` and the counter `1 / 2` (`Local HTML page`, `Local HTML paragraph`). |
| 5 | Click the Regex toggle (same limits) | `aria-pressed="false"`. Without retyping, within 30 s the status is exactly `No matches` and the counter `0 / 0`. |
| 6 | Click the Regex toggle again | `aria-pressed="true"`. Without retyping, within 30 s the status reads `Match 1 of 2` again. |
| 7 | Click the field, press Cmd+A, type `(Local` | Within 30 s the status is exactly `Invalid regular expression` (not `No matches`). The counter reads `Invalid` and the field has `aria-invalid="true"`. |
| 8 | Compare the SHA-256 of `docs/page.html` with the fixture | Unchanged. Finding never changes the HTML file. |
