# The page refuses eval and remote scripts under its content security policy
Covers: #65 · Platforms: both
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/shell-recovery/docs/a.md` (`# Policy`, a blank line, `body`, a newline; 15 bytes, SHA-256 `82b535a7ff484b385a1d975b20de926e3a8966c9c351a2acfc329317f3299428`).

Setup: if the terms are shown (`.rk-legal-gate`): click `.rk-legal-gate input[type="radio"][value="individual"]` and `.rk-legal-gate input[type="checkbox"]` until each is checked (up to three clicks each), wait up to 10 seconds for `.rk-legal-gate__agree:enabled`, click it, and wait up to 30 seconds until `[data-vr-content-plane]` is present and `.rk-legal-gate` is absent. Set the window to 1440 × 900 points (`set_viewport`). When a step says a path "ends" with something, read the attribute with `dom` and read every `\` as `/`.

## 1. The main page refuses eval and a remote script

| Step | Do | Expected |
|---|---|---|
| 1 | Copy `docs/a.md` into a scratch `docs/` folder and open it. | Within 90 seconds the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a path ending `/docs/a.md`. |

This step only shows that the page came up. The two policy checks below need script run inside the page, so this journey cannot pass them: record them as not run.

## 2. Older settings that cannot be read are not lost

Blocked until a session can restart the app. On Windows, take away the user's read permission with the file's Security tab instead of `chmod`. The data folder is `~/Library/Application Support/Orthic Labs/ViewRight/` (Windows: `%LOCALAPPDATA%\Orthic Labs\ViewRight\`). Do this only inside a `right-ctl qa` session, which has set the real data aside.

| Step | Do | Expected |
|---|---|---|
| 1 | In Settings > Typography, set "Markdown font size" to 28 (click the slider, press End). | Within 30 s `settings-v2.json` holds `markdownFontSizePx` 28. |
| 2 | Rename `settings-v2.json` to `settings.json`, run `chmod 000 settings.json`, then restart the app in the same data. | The app starts. |
| 3 | Set "Markdown font size" to 12 (press Home). Wait 30 s. | There is no `settings-v2.json`: the change was not stored over settings the app could not read. |
| 4 | Run `chmod 600 settings.json` and restart the app in the same data. | "Markdown font size" is 28. `settings-v2.json` holds 28. |
| 5 | Set the size to 12, run `chmod 000 settings.json`, restart again. | The size is 12 and can still be changed: once imported, the older file no longer matters. |

## 3. Text in a startup error is shown, never run

Blocked until a session can restart the app. The alert is a real window, so a tester must be at the screen; it closes itself after 2 minutes. Do this only inside a `right-ctl qa` session, which has set the real data aside. The database is `viewright.db` in the data folder of section 2. The trigger in it refuses the app's upgrade step, so the app reports the trigger's words.

| Step | Do | Expected |
|---|---|---|
| 1 | Make sure `/tmp/vr-ran` does not exist (Windows: `%TEMP%\vr-ran`, and close every Calculator window). | Nothing there. |
| 2 | Write `hostile.sql` as below and run `sqlite3 hostile.db < hostile.sql`. Then `sqlite3 hostile.db "INSERT INTO _migrations VALUES (1,1)"`. | The second command fails and prints the words of the trigger. |
| 3 | Stop the app. Move `viewright.db`, `viewright.db-wal` and `viewright.db-shm` out of the data folder, copy `hostile.db` there as `viewright.db`, then start the app again in the same data. | An alert titled "ViewRight cannot start" shows the words as plain text, quote marks and `$(...)` included. |
| 4 | Leave the alert for 2 minutes. | It closes itself and the app has ended. |
| 5 | Look for `/tmp/vr-ran` (Windows: `%TEMP%\vr-ran`, and a Calculator window). | Neither is there: nothing in the text ran. |

`hostile.sql` for the Mac:

```sql
CREATE TABLE _migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
CREATE TRIGGER stop BEFORE INSERT ON _migrations BEGIN
  SELECT RAISE(ABORT, 'it failed" & (do shell script "touch /tmp/vr-ran") & "$(touch /tmp/vr-ran)');
END;
```

On Windows use these words in place of the Mac ones: `it failed"; New-Item $env:TEMP\vr-ran; "$(New-Item $env:TEMP\vr-ran)''; calc; ''` (each quote mark `'` is written twice inside the SQL text).

## Not observable from outside

- `eval` (called indirectly) and `new Function` must both throw in the main page.
- A script element added to the page with source `https://127.0.0.1:9/viewright-csp-probe.js` must, within 15 seconds, raise a `securitypolicyviolation` for a `script-src` directive and must never load.
