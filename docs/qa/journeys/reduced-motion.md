# Motion setting reduces and restores the app's motion, survives a restart, the file untouched
Covers: #355 · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/motion.md` in a scratch folder, text sample at `docs/qa/fixtures/reduced-motion/motion.md` (source `src-tauri/qa-e2e/tests/reduced_motion.rs:53` and `143`). Its exact content is the heading `# Motion title`, a blank line, the paragraph `paragraph for the reduced motion journey`, and a final newline. Precondition (`reduced_motion.rs:9-10`): note the operating system's reduce-motion setting before starting. The `full` option overrides it only when that OS setting is on.

## 1. The Motion setting reduces and restores the app's motion, survives a restart, the file untouched
| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/motion.md` in a scratch folder from the sample. Record its SHA-256. Open it with File > Open. | The tab `motion.md` is selected. The rendered page shows the heading `Motion title` and the paragraph `paragraph for the reduced motion journey`. |
| 2 | Click the Settings button in the sidebar (`button[aria-label="Settings"]`). | The Settings dialog opens. |
| 3 | Click `Editor` in the Settings navigation. | The Editor section shows a Motion group with three options: `system`, `reduced`, `full`. |
| 4 | Click `reduced`. | The `reduced` option is selected in the Motion control. |
| 5 | Click `Close settings`. | The Settings dialog closes. |
| 6 | Open Settings again (`button[aria-label="Settings"]`), click `Editor`, and click `full`. Then click `Close settings`. | The `full` option was selected in the Motion control before the dialog closed. |
| 7 | Open Settings again, click `Editor`, and click `reduced`. Then click `Close settings`. | The `reduced` option is selected before the dialog closes. |
| 8 | Quit ViewRight (Cmd+Q on Mac, or close the window on Windows). Open `docs/motion.md` with File > Open again, then open Settings and click `Editor`. | The `reduced` option is still selected after the restart. |
| 9 | Compare the SHA-256 of `docs/motion.md` with step 1. | The hash is unchanged. |

**Not observable from outside**
- The computed transition duration of the app chrome `.vr-chrome`: under 1 ms when reduced, at least 100 ms at full, and the baseline at its own timing (`reduced_motion.rs:58-74`, `148-164`, `179-180`). A tester cannot read computed styles; the motion itself is too brief to judge by eye. The reduced-versus-full difference is not checked visually.
- The root attribute `data-motion` (`reduced_motion.rs:109-111`, `175`): not visible.
- The stored settings document `vr.settings.v1` in local storage (`reduced_motion.rs:56`, `106`, `175`): not on disk as a file; step 8 shows the same choice survived as the visible selection.
- Settings dialog open checks (`reduced_motion.rs:94-98`, `123-130`): the dialog's appearance and disappearance are visible in steps 2 and 5.
- The unverified selector notes (`reduced_motion.rs:16-18`): source commentary, not a check.
