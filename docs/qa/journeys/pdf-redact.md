# Blacking out PDF content

Covers: #372 · Platforms: macOS, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: any PDF with selectable text, in a scratch folder. Record its SHA-256 first.

Redaction removes the content from a new copy. The open file is never written.

| Step | Do | Expected |
|---|---|---|
| 1 | Open the PDF, enter editing and mark an area over one known word | The area is shown over the word |
| 2 | Apply the redaction, then cancel the save dialog | No file is written. The original's SHA-256 is unchanged |
| 3 | Apply it again and choose the original file's own name | The save is refused with a message. The original's SHA-256 is unchanged |
| 4 | Apply it again and choose a new name | The copy is saved. The original's SHA-256 is unchanged |
| 5 | Open the copy and look at the area | The area is black. The rest of the page looks the same as the original |
| 6 | In the copy, search for the word, then select and copy the text around it | The word is not found and is not in the copied text |
| 7 | Extract the copy's text with a separate PDF tool | The word is not in the extracted text |
