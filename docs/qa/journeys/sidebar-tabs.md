# Sidebar file list and tab strip
Covers: none · Platforms: both
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/sidebar-tabs/docs/a.md` (bytes `# a.md`, a blank line, `Paragraph holding alpha-token-one and nothing else.`, and a newline), `docs/qa/fixtures/sidebar-tabs/docs/b.md` (the same shape, with `bravo-token-two`), and `docs/qa/fixtures/sidebar-tabs/docs/c.md` (the same shape, with `charlie-token-three`). Each file's text contains only its own token. "Shows only its own text" below means the page shows its own paragraph and none of the other two tokens.

Setup for every journey: create `docs/` with the three fixture files, and open `docs/a.md` first. Window 1440 × 900 points. Journeys 1 to 4 each start from this setup.

## 1. The sidebar lists the files, and each open adds exactly one tab

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md` with File > Open. | The tab `a.md` is selected. |
| 2 | Look at the sidebar Explorer under `docs` (rows match `aside [role="treeitem"][data-vr-tree-path]`). | Rows for `a.md`, `b.md` and `c.md` are listed. |
| 3 | Count the tabs in the tab strip (`[role="tablist"] [data-vr-tab-path]`). | Exactly one tab, `a.md`. |
| 4 | Click the `b.md` row in the sidebar. If the tab is not selected after the click, click again, up to three clicks in all. | A tab `b.md` is added after `a.md` and is selected. The strip reads `a.md`, `b.md`. |
| 5 | Click the `c.md` row in the sidebar. | A tab `c.md` is added and selected. The strip reads `a.md`, `b.md`, `c.md`. The page shows "charlie-token-three" and none of the alpha or bravo token text. |
| 6 | Click the `a.md` row in the sidebar again. | No tab is added. The strip still reads `a.md`, `b.md`, `c.md`. `a.md` is selected and the page shows "alpha-token-one" and none of the bravo or charlie token text. |

## 2. Switching tabs shows the right document without stale content

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md`, then click the `b.md` and `c.md` sidebar rows. | The strip reads `a.md`, `b.md`, `c.md`. `c.md` is selected and shows only its own token. |
| 2 | Click the `a.md` tab (`[role="tablist"] [data-vr-tab-path]`). Wait half a second. | `a.md` is the selected tab. The page shows only "alpha-token-one". A stale pane that flashes and then settles is a failure. |
| 3 | Click the `c.md` tab. Wait half a second. | `c.md` is selected. The page shows only "charlie-token-three". |
| 4 | Click the `b.md` tab. Wait half a second. | `b.md` is selected. The page shows only "bravo-token-two". |
| 5 | Click the `a.md` tab. Wait half a second. | `a.md` is selected. The page shows only "alpha-token-one". |
| 6 | Click the `b.md` tab. Wait half a second. | `b.md` is selected. The page shows only "bravo-token-two". |
| 7 | Click the selected `b.md` tab once to focus it, then press the Right Arrow key. | `c.md` becomes the selected tab. The page shows only "charlie-token-three". |

## 3. Dragging a tab reorders the strip

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md`, then click the `b.md` and `c.md` sidebar rows. | The strip reads `a.md`, `b.md`, `c.md`. |
| 2 | Drag the `a.md` tab by its left third, away from its close control, and drop it on the right 80% of the `c.md` tab. | The strip reads `b.md`, `c.md`, `a.md`. No tab is lost or duplicated. |
| 3 | Drag the `a.md` tab (now last) and drop it on the left 20% of the `b.md` tab. | The strip reads `a.md`, `b.md`, `c.md`. |
| 4 | Drag the `b.md` tab and drop it on the right 80% of the `c.md` tab. | The strip reads `a.md`, `c.md`, `b.md`. |
| 5 | Look at the selected tab and the page. | Whichever tab is selected, the page shows only the text of the file that tab names (its own token, no other). |
| 6 | Click the `c.md` tab. | `c.md` is selected and the page shows only "charlie-token-three". The strip still reads `a.md`, `c.md`, `b.md`. |

## 4. Closing tabs removes them and shows the neighbour without stale content

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md`, then click the `b.md` and `c.md` sidebar rows. | `c.md` is selected and shows only "charlie-token-three". |
| 2 | Hover the pointer over the `c.md` tab. | The tab's close control appears (`[data-vr-tab-action]`, labelled "Close c.md"). |
| 3 | Click the close control of `c.md`. If the tab is still there after a few seconds, click it again, up to three clicks in all. | The `c.md` tab disappears. The strip reads `a.md`, `b.md`. One of the remaining tabs is selected, and the page shows only that file's own token. |
| 4 | Click the `a.md` tab. | `a.md` is selected and the page shows only "alpha-token-one". |
| 5 | Press Cmd+W (Ctrl+W on Windows). | The `a.md` tab closes. The strip reads `b.md` only, and the page shows only "bravo-token-two". |
| 6 | From a terminal, run `cmp` on each of `docs/a.md`, `docs/b.md` and `docs/c.md` against the fixture files. | Each `cmp` reports no difference. Nothing was edited, so no file differs from what was written. |

## Not observable from outside

- The full path stored on each tab (`data-vr-tab-path`) and the pane's document path (`data-vr-document-path`) are read by the source. A tester sees only the file name on the tab. The full path can be read through the Info button (`#vr-inspector-toggle`) if it matters. Source: `sidebar_tabs.rs:36-41`, `:99-114`, `:137-183`.
- The exact drag start and drop points are computed from tab rectangles in the page. The tester uses the fractions in the steps instead. Source: `sidebar_tabs.rs:210-221`, `:304-329`.
- The drag is a 12-step pointer motion in the source, which the tester's drag tool may do differently. Source: `sidebar_tabs.rs:327`.

## Not in this journey

The source header says these were dropped from the old journeys: the `window.__viewrightQaText` byte reads, the new-buffer (Ctrl+N) reorder fixtures, the tab overview journey, and the 5,000-row Explorer regression, which is already in `shell.md` (`sidebar_tabs.rs:15-17`). There is no keyboard reorder of tabs, so reorder is by pointer drag only (`sidebar_tabs.rs:14`).
