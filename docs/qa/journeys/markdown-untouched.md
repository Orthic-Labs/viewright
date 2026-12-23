# Markdown: an edit changes only what was typed
Covers: #303 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample file: `docs/qa/fixtures/markdown-untouched/page.md`. Copy it into a test folder; compare every saved file with the fixture line by line.

## 1. Enter in the first paragraph leaves the rest of the file alone
| Step | Do | Expected |
|---|---|---|
| 1 | Open the copy, press Edit, click at the end of `start line`, press Return and type `new` | A new paragraph `new` shows |
| 2 | Press Cmd+S (Ctrl+S on Windows) and compare | Only a blank line and `new` were added. The escapes, the table's own spacing, the trailing spaces and the `*[HTML]` line are unchanged and appear once |

## 2. Typing in a code block after an edit above it lands where it was typed
| Step | Do | Expected |
|---|---|---|
| 1 | In the same file, click at the end of `let a = 1;` and type `9` | The block shows `let a = 1;9` |
| 2 | Type ` ok` at the end of the escaped paragraph, save and compare | `let a = 1;9` and `here ok` are in the file, the escapes in that paragraph are still there, and nothing else changed |
| 3 | Undo until the button is off, save and compare with the fixture | Byte-identical |

## 3. Enter is quick in a large file
Setup: a Markdown file of about 500 KB with headings, paragraphs and lists.
| Step | Do | Expected |
|---|---|---|
| 1 | Press Edit, press Return after the first paragraph and type a word | Each letter shows within half a second |
