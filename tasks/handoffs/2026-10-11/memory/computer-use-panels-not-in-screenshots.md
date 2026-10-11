---
name: computer-use-panels-not-in-screenshots
description: "A missing macOS open/save panel in a computer-use screenshot is not evidence the panel didn't open; verify via the app's resulting state or ask the user."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 6cf83310-c241-4d90-888d-047fed1c6a0b
  modified: 2026-09-02T13:50:15.894Z
---

On 2026-09-02 I reported ViewRight's PDF stamp file picker as "opens no dialog" because it never appeared in computer-use screenshots of the dev app. The user then showed the NSOpenPanel open in the installed app. Either the pixel-guessed click missed, or screenshot filtering ("screenshotFiltering: native") hides system panels.

**Why:** A false "broken" report cost a wrong fix, a wrong commit comment, and a spurious task chip. See [[verify-by-reading-not-grepping]].
**How to apply:** Treat "not visible in screenshot" as unconfirmed. Confirm dialogs by their effect (typed path → file picked → state change) or by reading DOM/logs, and label anything unconfirmed as such rather than open/broken.
