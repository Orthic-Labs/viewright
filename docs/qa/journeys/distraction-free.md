# Distraction-free reading hides the chrome, and Escape restores it
Covers: #354 · Platforms: both
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/distraction-free/docs/a.md` (59 bytes, SHA-256 `02672f4d5cf2a2cd44532e3c87ea57f732e706ab626a5f10a2d44b3909fe11c3`): `# Focus journey`, a blank line, `Body paragraph for distraction-free mode.`, and a newline.

"The chrome" is these five, each found by `dom`: the sidebar (`aside`), the toolbar (`.vr-chrome`), the tab strip (`[role="tablist"]`), the document bar (`[data-vr-doc-bar]`) and the title bar status (`[data-vr-doc-status-bar]`). "The document is shown" means `[data-vr-pane-state="active"] .vr-pm-markdown-doc` is present and its text contains `Body paragraph for distraction-free mode.`.

## 1. Distraction-free mode hides the sidebar, toolbar, tabs and document bar, then restores them, and the file is untouched

| Step | Do | Expected |
|---|---|---|
| 1 | Copy `a.md` into a scratch folder `docs`. | The copy has the sample's SHA-256. |
| 2 | Open it with `right-ctl viewright open <path>`. Accept the terms if they are shown. | Within 90 seconds the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending `/docs/a.md` (read `\` as `/`). |
| 3 | `dom` the five chrome parts and the document. | Within 60 seconds all five are present, at least one of each, and the document is shown. |
| 4 | `key` `cmd+shift+f` (`ctrl+shift+f` on Windows). If the chrome is not all gone within 6 seconds, press again, up to three presses in all. | All five are absent (no `aside` at all, collapsed rail included), and the document is still shown. |
| 5 | Check again, within 5 seconds, without pressing anything. | All five are still absent and the document is shown. |
| 6 | `key` `escape`. If the chrome is not all back within 6 seconds, press again, up to three presses in all. | All five are present again, and the document is shown. |
| 7 | Check again, within 5 seconds, without pressing anything. | All five are still present and the document is shown. |
| 8 | Run `cmp` on the copy against the sample. | No difference: the file is byte for byte unchanged. |
