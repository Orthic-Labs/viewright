---
name: viewright-fused-shell-locked
description: "ViewRight shell: fused sidebar+titlebar chrome with curved pane corner stays; open docs moved to horizontal tabs (active tab fuses into page), sidebar becomes a Finder/Explorer-rooted file browser."
metadata:
  node_type: memory
  type: feedback
  originSessionId: 56767d96-d6bd-49c4-9ed9-16f450cd421b
  modified: 2026-10-04T12:46:22.896Z
---

ViewRight's sidebar and title bar are one continuous chrome surface; the document pane sits inset with a curved top-left corner. Adrian locked this on 2026-10-03. On 2026-10-04 he chose to move open documents to horizontal tabs in the titlebar (active tab fuses down into the page) and turn the sidebar into a file browser rooted like Finder/Explorer (Home, Desktop, Documents, Downloads, iCloud/drives), remembering expanded folders and position across launches. Mockup: `docs/design/viewright-tabs-explorer.html`.

**Why:** He runs with the sidebar collapsed, so vertical tabs showed no names; "a good product is my priority, not reducing work". He rejected defending the old layout with effort/complexity arguments.

**How to apply:** Keep the fused chrome, the pane corner curve, and the active-tab-into-page fusion. Judge layout by product quality, not by what is already built. Sidebar/explorer scrollbar stays on the outer left edge (rtl trick), never between sidebar and page. Don't make the explorer guess a folder — root it like the OS file manager and remember state. Related: [[viewright-ui-already-polished]].
