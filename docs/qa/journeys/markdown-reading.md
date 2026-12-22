# Markdown reading width, font size and line spacing
Covers: #353 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/read.md` (fixture `docs/qa/fixtures/markdown-reading/read.md`, 74 bytes):
```
# Reading title

first paragraph of the reading journey

second paragraph
```
Keys: Cmd = Cmd on Mac, Ctrl on Windows. Source: `src-tauri/qa-e2e/tests/markdown_reading.rs`.

The three reading sliders are in Settings > Typography, group "Markdown reading": "Markdown reading width" (480 px to 1400 px), "Markdown font size" (12 px to 28 px) and "Markdown line spacing" (1.2 to 2.4). Each has a readout and a "follow Typography" button (`button[aria-label="<label>: follow Typography"]`). A slider with no override reads "full" in its readout.

To set a slider to its end value, click the slider once to focus it, then press End for the maximum or Home for the minimum. The source uses these end values.

## 1. Markdown reading width, size and spacing apply live, persist across a restart, reset with Follow Typography, and never touch the file
| Step | Do | Expected |
|---|---|---|
| 1 | Launch ViewRight and open `docs/read.md` with File > Open | Tab `read.md` is active. The heading "Reading title" and both paragraphs show. Note the baseline look: text size, line spacing and column width (take a screenshot). |
| 2 | Click the Settings button in the sidebar footer (`button[aria-label="Settings"]`) | The Settings dialog opens. |
| 3 | Click "Typography" in the dialog | The Typography section opens and shows the "Markdown reading" group with the sliders `input[aria-label="Markdown font size"]`, `input[aria-label="Markdown line spacing"]` and `input[aria-label="Markdown reading width"]`. Each readout reads "full". |
| 4 | Focus the "Markdown font size" slider and press End | Its readout reads 28px. |
| 5 | Focus the "Markdown line spacing" slider and press Home | Its readout reads the minimum, 1.2. |
| 6 | Focus the "Markdown reading width" slider and press Home | Its readout reads 480px. |
| 7 | Close the dialog (`button[aria-label="Close settings"]`) | The dialog closes. |
| 8 | Look at `read.md` | The text is now 28 px. Lines are spaced at 1.2 times the font size (visibly tight, compared with the baseline). The text column is narrower (480 px measure), with wider margins on each side than the baseline. The headings and paragraphs are the same text. |
| 9 | Quit ViewRight (Cmd+Q on Mac, close the window on Windows). Launch ViewRight again and open `docs/read.md` | After the restart, `read.md` looks as in step 8: 28 px text, the same tight spacing, the same 480 px column. |
| 10 | Open Settings (`button[aria-label="Settings"]`), click "Typography" | The three sliders read 28px, 1.2 and 480px. |
| 11 | Click "Markdown font size: follow Typography" (`button[aria-label="Markdown font size: follow Typography"]`) | The "Markdown font size" readout changes from 28px to "full". |
| 12 | Click "Markdown line spacing: follow Typography" | The "Markdown line spacing" readout changes from 1.2 to "full". |
| 13 | Click "Markdown reading width: follow Typography" | The "Markdown reading width" readout changes from 480px to "full". |
| 14 | Close the dialog (`button[aria-label="Close settings"]`) | The dialog closes. `read.md` is back to its baseline look from step 1: same text size, line spacing and column width as the screenshot. |
| 15 | Look at the `read.md` tab | No dirty dot is shown on the tab. |
| 16 | Open `docs/read.md` outside ViewRight and compare it with the fixture | The file is byte-identical to `markdown-reading/read.md` (74 bytes). |

## 2. Pictures next to the file show, a missing one says so
Setup: a folder with `pics.md`, `img/logo.png` and `space name.png`. The document has the lines `Inline ![logo](img/logo.png) here.`, `![spaced](<space name.png>)` and `![missing one](nope.png)`.
| Step | Do | Expected |
|---|---|---|
| 1 | Open `pics.md` | The logo shows inside its line at its own size, up to the width of the text. The second picture shows too |
| 2 | Look at the third picture | A small box reads `Picture not found: missing one` |

## Not observable from outside
- Step 1 and step 8, the CSS variables `--md-measure`, `--md-size` and `--md-leading` on the document root are empty on a fresh install and set to `480px`, `28px` and `1.2` after step 6 (`markdown_reading.rs:52-54`, `:132-146`, `:179-184`). Only their visible effect can be checked.
- Step 8, the computed line height must be the font size times the spacing within 0.6 px, that is 33.6 px (`markdown_reading.rs:195-205`). A person cannot measure a 0.6 px tolerance by eye. Visible proxy: the line pitch looks like 1.2 times the 28 px text.
- Step 8, the padding of the open tab must grow compared with the baseline (`markdown_reading.rs:207-215`). Visible as the narrower column with wider margins.
- Step 8 and step 14, the computed font size is compared with the baseline (`markdown_reading.rs:216-224`, `:296-304`). Visible as the same text size as the baseline screenshot.
- Step 9 to step 10: the source clears the WebView's boot cache (`localStorage`) before the restart so the new process reads the native settings only (`markdown_reading.rs:226-229`), and checks the stored settings document (`:171-175`, `:250-259`). Not observable from outside. The visible result after the restart (step 9 and step 10) is the observable check.
- Step 11 to step 13: the source checks that each CSS variable is empty and each stored value is cleared (`markdown_reading.rs:263-281`). Not observable. Visible proxy: the readout reads "full" and the page returns to its baseline look.
- The source opens Settings by the `Settings` label and waits for a dialog (`markdown_reading.rs:71-78`), and closes it by `Close settings` (`:97-104`). The design source uses the same labels (`document-workspace/src/settings/SettingsPanel.tsx:206`, `:223`).
