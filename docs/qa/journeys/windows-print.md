# Printing from Windows

Covers: #390 · Platforms: Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: any short Markdown file with one heading and one paragraph, in a scratch folder

On Windows, printing opens a second window titled "ViewRight Print" that shows the document and then opens the system print panel. The window starts hidden and must show itself.

| Step | Do | Expected |
|---|---|---|
| 1 | Open the Markdown file with File > Open (accept ViewRight's own legal gate if shown) | The rendered document is shown |
| 2 | Press Ctrl+P | Within 10 s a window titled "ViewRight Print" is visible in front, and the system print panel opens. No visible window, or the text "Print preview failed", is a FAIL |
| 3 | Look at the page in the print panel | It shows the heading and the paragraph, not a blank page |
| 4 | Cancel the print panel | The "ViewRight Print" window closes. The main window has focus and takes clicks |
| 5 | Press Ctrl+P again, then cancel | Same result as steps 2 to 4 |
| 6 | Compare the Markdown file with the original | Byte-identical |

Never send the job to a printer.
