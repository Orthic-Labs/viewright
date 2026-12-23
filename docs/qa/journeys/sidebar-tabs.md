# Sidebar file list and tab strip
Covers: none · Platforms: both
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/sidebar-tabs/docs/a.md` (bytes `# a.md`, a blank line, `Paragraph holding alpha-token-one and nothing else.`, and a newline), `docs/qa/fixtures/sidebar-tabs/docs/b.md` (the same shape, with `bravo-token-two`), and `docs/qa/fixtures/sidebar-tabs/docs/c.md` (the same shape, with `charlie-token-three`). Each file's text contains only its own token.

Sizes and SHA-256: `a.md` 60 bytes `7e0f6c08fe67115ac7932fb1207cf4c428aab2a91aaeb9f6776e7bf1f6e810d8`; `b.md` 60 bytes `0b9c63d3851747ac69017202e4b0ddc519c65902b088b4c04faaac7f34e5fb39`; `c.md` 64 bytes `bbaa9f854ac920c8edf48879d3f55e781a412264c3ac52306cd929d4091b50d9`.

Setup for every journey: copy `docs/` with the three fixture files to a scratch folder inside your Home folder, and open `docs/a.md` first. Within 90 seconds its tab is selected. Journeys 1 to 4 each start from this setup. If the terms are shown (`.rk-legal-gate`): click `.rk-legal-gate input[type="radio"][value="individual"]` and `.rk-legal-gate input[type="checkbox"]` until each is checked (up to three clicks each), wait up to 10 seconds for `.rk-legal-gate__agree:enabled`, click it, and wait up to 30 seconds until `[data-vr-content-plane]` is present and `.rk-legal-gate` is absent. Set the window to 1440 × 900 points (`set_viewport`). When a step says a path "ends" with something, read the attribute with `dom` and read every `\` as `/`.

"Shows only X" below means all of these: within 30 seconds the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a path ending `/docs/X`; within 60 seconds the active pane (`[data-vr-pane-state="active"]`) has a `data-vr-document-path` ending `/docs/X`, and its text includes X's token and neither other token; and half a second later that is still true. The tokens are `alpha-token-one` (`a.md`), `bravo-token-two` (`b.md`) and `charlie-token-three` (`c.md`).

"The strip reads" means the file names of `[role="tablist"] [data-vr-tab-path]`, in order, exactly; wait up to 20 seconds. If a clicked sidebar row or tab is not selected, click again, up to three clicks in all.

## 1. The sidebar lists the files, and each open adds exactly one tab

| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/a.md`. | Its tab is selected. |
| 2 | Read the sidebar rows `aside [role="treeitem"][data-vr-tree-path]`. Wait up to 60 seconds. | Rows ending `/docs/a.md`, `/docs/b.md` and `/docs/c.md` are listed. |
| 3 | Read the tab strip. | The strip reads `a.md` only. |
| 4 | Click the sidebar row ending `/docs/b.md`. | The strip reads `a.md`, `b.md`. |
| 5 | Click the sidebar row ending `/docs/c.md`. | The strip reads `a.md`, `b.md`, `c.md`. The page shows only `c.md`. |
| 6 | Click the sidebar row ending `/docs/a.md`. | No tab is added: the strip reads `a.md`, `b.md`, `c.md`. The page shows only `a.md`. |

## 2. Switching tabs shows the right document without stale content

| Step | Do | Expected |
|---|---|---|
| 1 | Click the sidebar rows ending `/docs/b.md`, then `/docs/c.md`. | The strip reads `a.md`, `b.md`, `c.md`. The page shows only `c.md`. |
| 2 | Click the `a.md` tab. | The page shows only `a.md`. |
| 3 | Click the `c.md` tab. | The page shows only `c.md`. |
| 4 | Click the `b.md` tab. | The page shows only `b.md`. |
| 5 | Click the `a.md` tab. | The page shows only `a.md`. |
| 6 | Click the `b.md` tab. | The page shows only `b.md`. |
| 7 | Click the selected `b.md` tab. If `dom` does not show it `focused`, press `tab` or `shift+tab` until it is. Then send `key` `right`. | The page shows only `c.md`. |

## 3. Dragging a tab reorders the strip

For each drag, read the boxes of both tabs with `dom`. Within 20 seconds both have a width and height above 0, and both must lie fully inside the window's width. Start at the dragged tab's left edge plus one third of its width (no more than 30 points), at mid height. End at the target tab's left edge plus the stated share of its width, at mid height.

| Step | Do | Expected |
|---|---|---|
| 1 | Click the sidebar rows ending `/docs/b.md`, then `/docs/c.md`. | The strip reads `a.md`, `b.md`, `c.md`. |
| 2 | Drag `a.md` to 80% of `c.md`. | The strip reads `b.md`, `c.md`, `a.md`. |
| 3 | Drag `a.md` to 20% of `b.md`. | The strip reads `a.md`, `b.md`, `c.md`. |
| 4 | Drag `b.md` to 80% of `c.md`. | The strip reads `a.md`, `c.md`, `b.md`. |
| 5 | Read which tab is selected. | The page shows only that tab's file. |
| 6 | Click the `c.md` tab. | The page shows only `c.md`. The strip still reads `a.md`, `c.md`, `b.md`. |

## 4. Closing tabs removes them and shows the neighbour without stale content

| Step | Do | Expected |
|---|---|---|
| 1 | Click the sidebar rows ending `/docs/b.md`, then `/docs/c.md`. | The strip reads `a.md`, `b.md`, `c.md`. The page shows only `c.md`. |
| 2 | Move the pointer to the middle of the `c.md` tab (`move`). | The tab's close button (`[data-vr-tab-action]` inside that tab, labelled `Close c.md`) has a size. |
| 3 | Click that button. If the tab is still there after 8 seconds, click again, up to three clicks. | The strip reads `a.md`, `b.md`. The selected tab is `a.md` or `b.md`, and the page shows only that file. |
| 4 | Click the `a.md` tab. | The page shows only `a.md`. |
| 5 | Press Cmd+W (Ctrl+W on Windows). | The strip reads `b.md` only. The page shows only `b.md`. |
| 6 | Compare `docs/a.md`, `docs/b.md` and `docs/c.md` with the fixtures (`cmp`, or SHA-256). | All three are byte for byte the same as the fixtures. |

## Also check by eye

- A stale document that flashes before the right one shows is a failure.
