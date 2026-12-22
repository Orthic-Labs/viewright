# MDX preview renders, finds and reports errors
Covers: none · Platforms: Mac, Windows
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files:
- `docs/deck.mdx`: fixture `docs/qa/fixtures/mdx-preview/deck.mdx` (249 bytes). Its source:
```
export const answer = 'Computed-' + (6 * 7);

export const Badge = ({ children }) => <mark>{children}</mark>;

# MDX journey heading

First paragraph with a needle in it.

Second paragraph with another needle.

{answer}

<Badge>Component-ok</Badge>
```
- `docs/broken.mdx`: fixture `docs/qa/fixtures/mdx-preview/broken.mdx` (37 bytes): "# Broken document", a blank line, then `<div>never closed`. The MDX compiler refuses it.

Keys: Cmd = Cmd on Mac, Ctrl on Windows. Source: `src-tauri/qa-e2e/tests/mdx_preview.rs`. The preview is a sandboxed frame; the Find bar (`[role="search"][aria-label="Find in document"]`, field `[aria-label="Find text"]`, status line in the bar, "Next match" button `button[aria-label="Next match"]`) searches its text. Press Cmd+F or the Find button in the title bar.

## 1. MDX preview renders an exported expression and a local component
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/deck.mdx` with File > Open | Tab `deck.mdx` is active. The preview shows the heading "MDX journey heading" and the two paragraphs. The preview pane is the page view (the "Page" segment of the bottom bar is selected). |
| 2 | Look at the preview | The text "Computed-42" is shown in place of `{answer}`. The text "Component-ok" is shown highlighted, as a `mark` element. The source lines "export const" and "6 * 7" are not shown as text. |
| 3 | Press Cmd+F | The Find bar opens with its field focused. |
| 4 | Type `Computed-42` | The status line reads `Match 1 of 1`. |
| 5 | Clear the field and type `Component-ok` | The status line reads `Match 1 of 1`. |
| 6 | Clear the field and type `MDX journey heading` | The status line reads `Match 1 of 1`. |
| 7 | Clear the field and type `6 * 7` | The status line reads exactly `No matches`. The expression source is not shown as text. |
| 8 | Press Escape | The Find bar closes. |
| 9 | Look at the preview pane | No MDX error card is shown. |
| 10 | Open `docs/deck.mdx` outside ViewRight and compare it with the fixture | The file is byte-identical to `mdx-preview/deck.mdx` (249 bytes). |

## 2. MDX find counts matches, steps to the next one and reports no matches
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/deck.mdx` with File > Open. Wait for the preview | The preview shows its text. |
| 2 | Press Cmd+F | The Find bar opens. |
| 3 | Type `needle` | The status line reads exactly `Match 1 of 2`. |
| 4 | Click "Next match" (`button[aria-label="Next match"]`) | The status line reads exactly `Match 2 of 2`. The preview scrolls to the second match. |
| 5 | Clear the field and type `no-such-text-zzz` | The status line reads exactly `No matches`. |
| 6 | Press Escape | The Find bar closes. |

## 3. MDX preview shows an error card for a file that does not compile
| Step | Do | Expected |
|---|---|---|
| 1 | Open `docs/broken.mdx` with File > Open | Tab `broken.mdx` is active. |
| 2 | Wait up to 60 s for the preview pane | An error card (`[data-vr-mdx-error-card]`) appears in the preview pane. It names the document `broken.mdx`. |
| 3 | Read the card | The card text includes the file name `broken.mdx`. |
| 4 | Open `docs/broken.mdx` outside ViewRight and compare it with the fixture | The file is byte-identical to `mdx-preview/broken.mdx` (37 bytes). |

## Not observable from outside
- Section 1, step 2 and section 2, step 4: the frame's own document (the rendered text) is not read by the source. The source only reads the Find status, because the frame has an opaque origin (`mdx_preview.rs:13-14`, `:171-172`, `:199-204`). The visible text is the same.
- Section 1: the frame's `sandbox` attribute must include `allow-scripts` and must not include `allow-same-origin` (`mdx_preview.rs:183-196`). The attribute is not visible from outside. Only the working preview shows the frame runs scripts.
- Section 1, steps 2 and 7: the source says the expression's source text is not shown and checks it with Find (`mdx_preview.rs:203-204`). Only the visible text can be checked.
- Section 1 and section 2: the source waits for the preview frame to mount (`mdx_preview.rs:92-98`). Visible as the preview on screen.
- The journeys named in the source header that were dropped (exact-byte source assertions, `--vr-*` theme variables inside the frame, the native click on a JSX button inside the frame, the source/preview switch edit loop) are not part of these journeys (`mdx_preview.rs:16-20`). Not covered here.
