# Distraction-free reading hides the chrome, and Escape restores it
Covers: #354 · Platforms: both
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/distraction-free/docs/a.md` (bytes `# Focus journey`, a blank line, `Body paragraph for distraction-free mode.`, and a newline).

## 1. Distraction-free mode hides the sidebar, toolbar, tabs and document bar, then restores them, and the file is untouched

| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/a.md` from the fixture. Keep a copy of it for the final comparison. | The file exists with the fixture bytes. |
| 2 | Open `a.md` with File > Open. | The tab `a.md` is selected. The sidebar (`aside`), the toolbar (`.vr-chrome`), the tab strip (`[role="tablist"]`), the document bar at the bottom (`[data-vr-doc-bar]`) and the title bar status (`[data-vr-doc-status-bar]`) are all shown. The text "Body paragraph for distraction-free mode." is shown. |
| 3 | Press Cmd+Shift+F (Ctrl+Shift+F on Windows). If the chrome is still shown after the press, press again, up to three presses in all. | The sidebar, including its collapsed rail, the toolbar, the tab strip, the document bar and the title bar status are all gone. The text "Body paragraph for distraction-free mode." stays on screen. |
| 4 | Wait five seconds without pressing anything. | The chrome stays hidden, and the document text is still shown. |
| 5 | Press Escape. If the chrome is still hidden after the press, press Escape again, up to three presses in all. | The sidebar, toolbar, tab strip, document bar and title bar status all come back. The document text is still shown. |
| 6 | Wait five seconds without pressing anything. | The chrome stays restored, and the document text is still shown. |
| 7 | From a terminal run `cmp` on `docs/a.md` against the copy kept in step 1. | `cmp` reports no difference. The file is byte for byte unchanged. Nothing was typed into the document. |

## Not observable from outside

- The element counts behind each visible check (`aside`, `.vr-chrome`, `[role="tablist"]`, `[data-vr-doc-bar]`, `[data-vr-doc-status-bar]`), read through JavaScript in `distraction_free.rs:27-32` and `:50-61`. The tester judges the same elements on screen.
- The check that the reading surface is mounted (`[data-vr-pane-state="active"] .vr-pm-markdown-doc`), in `distraction_free.rs:55-58`. The tester sees the document text instead.
- The source header marks the chord `cmd+shift+f` as UNVERIFIED (`distraction_free.rs:10-12`). The design packages define the chord as `ctrlormeta+shift+f` (`rk/design/packages/document-workspace/src/app/useGlobalShortcuts.ts:324`), and Escape leaves the mode (`useDistractionFree.ts:65`). The sidebar root is `aside` (`SidebarExpandedPanel.tsx:84`, `SidebarRail.tsx:42`). The step result still needs a live run.
