# MDX preview renders, finds and reports errors
Covers: none · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files (copy into a scratch folder named `docs`):
- `docs/deck.mdx`: fixture `docs/qa/fixtures/mdx-preview/deck.mdx`, 249 bytes, SHA-256 `a995aa1f97d71f57e8190129a121a14f404ccf8e5789ec6a1709f413e884a2fe`. Its source:
```
export const answer = 'Computed-' + (6 * 7);

export const Badge = ({ children }) => <mark>{children}</mark>;

# MDX journey heading

First paragraph with a needle in it.

Second paragraph with another needle.

{answer}

<Badge>Component-ok</Badge>
```
- `docs/broken.mdx`: fixture `docs/qa/fixtures/mdx-preview/broken.mdx`, 37 bytes, SHA-256 `cc6bafce0cd49285292d8d6064358dcd5957538229ce004fd1ff3948003bc3a2`: `# Broken document`, a blank line, then `<div>never closed`. The MDX compiler refuses it.

Keys: Cmd = Cmd on Mac, Ctrl on Windows. Open files with `right-ctl viewright open <absolute path>`. A tab is selected when `[data-vr-tab-path][aria-selected="true"]` has a `data-vr-tab-path` ending `/docs/<name>` (either separator); allow 90 s.

Selectors:
- Preview frame: `[data-vr-pane-state="active"] iframe[title="MDX preview"]`. Its text is checked with Find.
- Find bar `[role="search"][aria-label="Find in document"]`, field `[aria-label="Find text"]`, status `[role="search"][aria-label="Find in document"] [role="status"]` (read with `dom` or `wait` state `text`), `button[aria-label="Next match"]`.
- Error card: `[data-vr-mdx-error-card]`.

Find: open it with Cmd+F; if it does not open within 6 s, press again (three times at most), or use the Find button in the title bar. To type a query, click the field, press Cmd+A, then type. Before each query that expects a match, first type `zz-no-such-text-zz` and wait for `No matches`, so an old count cannot pass. Allow 30 s for each status; it must be exactly the text given.

## 1. MDX preview renders an exported expression and a local component
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/deck.mdx` | The tab is selected. Within 60 s the preview frame is present. The preview shows the heading "MDX journey heading" and the two paragraphs. The "Page" segment of the bottom bar is selected. |
| 2 | `dom` on the frame element | Its `sandbox` attribute includes `allow-scripts` and does not include `allow-same-origin`. |
| 3 | Screenshot | `Computed-42` shows in place of `{answer}`. `Component-ok` shows highlighted (a `mark`). "export const" and "6 * 7" are not shown as text. |
| 4 | Press Cmd+F | The Find bar opens. |
| 5 | Query `Computed-42` | `Match 1 of 1` |
| 6 | Query `Component-ok` | `Match 1 of 1` |
| 7 | Query `MDX journey heading` | `Match 1 of 1` |
| 8 | Query `6 * 7` (no reset needed) | `No matches` |
| 9 | Press Escape | The Find bar closes. |
| 10 | `wait` `[data-vr-mdx-error-card]`, `absent` | No error card. |
| 11 | Compare the SHA-256 of `docs/deck.mdx` with the fixture | Byte-identical (249 bytes). |

## 2. MDX find counts matches, steps to the next one and reports no matches
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/deck.mdx`; wait up to 60 s for the preview frame | The preview shows its text. |
| 2 | Press Cmd+F | The Find bar opens. |
| 3 | Query `needle` | `Match 1 of 2` |
| 4 | Click "Next match" (up to 3 clicks, 8 s each, until the status changes) | `Match 2 of 2`. The preview scrolls to the second match. |
| 5 | Query `no-such-text-zzz` | `No matches` |
| 6 | Press Escape | The Find bar closes. |

## 3. MDX preview shows an error card for a file that does not compile
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/broken.mdx` | The tab is selected. |
| 2 | Wait up to 60 s for `[data-vr-mdx-error-card]` | The error card appears in the preview pane. |
| 3 | `dom` on the card | Its text includes `broken.mdx`. |
| 4 | Compare the SHA-256 of `docs/broken.mdx` with the fixture | Byte-identical (37 bytes). |

## Also check by eye

- The source of the expression is not shown as text.
