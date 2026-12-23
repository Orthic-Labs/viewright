# Motion setting reduces and restores the app's motion, survives a restart, the file untouched
Covers: #355 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/reduced-motion/motion.md` (57 bytes, SHA-256 `5082a626e09b568a62d6f728660a480c2650cde88eb1696f138531be59c3ef64`). Its content is `# Motion title`, a blank line, `paragraph for the reduced motion journey`, and a final newline. Note the operating system's reduce-motion setting before starting. The `full` option overrides it, which shows only when that OS setting is on.

Selectors: the terms are `.rk-legal-gate` and the workspace is `[data-vr-content-plane]`. The settings document is `settings-v2.json` in `~/Library/Application Support/Orthic Labs/ViewRight/` (Windows: `%LOCALAPPDATA%\Orthic Labs\ViewRight\`). Read it outside the app.

## 1. The Motion setting reduces and restores the app's motion, survives a restart, the file untouched
| Step | Do | Expected |
|---|---|---|
| 1 | Copy `motion.md` into a scratch folder `docs`. Open it with `right-ctl viewright open <path>`. Accept the terms if they are shown. | Within 90 seconds the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending `/docs/motion.md` (read `\` as `/`). Within 60 seconds `[data-vr-pane-state="active"] .vr-pm-markdown-doc` is present, showing `Motion title` and the paragraph. |
| 2 | Click `button[aria-label="Settings"]`. | Within 20 seconds `[role="dialog"]` is present. |
| 3 | Click the dialog's `Editor` button. | `[role="radiogroup"][aria-label="Motion"]` shows three options (`button[role="radio"]`): `system`, `reduced`, `full`. |
| 4 | Click `reduced`. | `reduced` has `aria-checked="true"`. Within 30 seconds `motion` in the settings document is `reduce`. Within 10 seconds more `html[data-motion="reduce"]` is present. |
| 5 | Click `button[aria-label="Close settings"]`. | Within 20 seconds `[role="dialog"]` is absent. |
| 6 | Open Settings and `Editor` again, and click `full`. | `full` has `aria-checked="true"`. Within 30 seconds `motion` in the settings document is `full`. Within 10 seconds more `html[data-motion="full"]` is present. |
| 7 | Click `Close settings`. | Within 20 seconds the dialog is gone. |
| 8 | Open Settings and `Editor`, click `reduced`, then click `Close settings`. | `reduced` had `aria-checked="true"`. Within 30 seconds `motion` in the settings document is `reduce`. Within 10 seconds more `html[data-motion="reduce"]` is present. Within 20 seconds of the last click the dialog is gone. |
| 9 | Blocked until a session can restart the app: quit ViewRight, start it again in the same data and open the same `motion.md`. | The tab is selected within 90 seconds and the document is shown within 60 seconds. Within 30 seconds `html[data-motion="reduce"]` is present, and `motion` in the settings document is still `reduce`. |
| 10 | Blocked until a session can restart the app: open Settings and click `Editor`. | `reduced` has `aria-checked="true"`: the stored choice survived. |
| 11 | Compare the file with the sample (`cmp`, or SHA-256). This runs even while steps 9 and 10 are blocked. | It is byte for byte unchanged. |

## Not observable from outside
- The transition duration of the app chrome `.vr-chrome` cannot be read, so these are lost: at least 100 ms in some property before any choice and again at `full`, and under 1 ms in every property when `reduced`, also after a restart.
