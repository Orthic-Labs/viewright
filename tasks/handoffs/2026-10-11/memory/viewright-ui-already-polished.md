---
name: viewright-ui-already-polished
description: "ViewRight's UI is already mature; audit it by running the app, not grepping — and don't invent gaps."
metadata: 
  node_type: memory
  type: project
  originSessionId: 609d75da-6bfd-4f89-b388-1a7f48048288
  modified: 2026-08-20T09:12:23.431Z
---

ViewRight already ships: a fuzzy command palette (⌘⇧P), a designed empty state, a deep theme
system (independent Shell/Body surfaces + 8-swatch Interface & Code accents, Dark/Light presets),
8 selectable app fonts + free-text family + size/line-height/contrast, global keyboard shortcuts
with a full help overlay (?), a native macOS menu, in-app File/Edit/View menus, a mature sidebar
(reorderable/pinnable tabs + recents + search + collapsed rail), and a coherent motion layer
(vr-press/vr-pop/toast, prefers-reduced-motion honored globally). ⌘K is already bound to add-link
in editors — do NOT propose rebinding it to the palette.

**Why:** Adrian pushed back hard when an audit invented gaps (native menu "stub", "⌘K free")
that a real look would have caught. A shallow grep-and-infer pass misread a genuinely complete UI.

**How to apply:** For UX/UI audits, RUN the app (`preview_start` name `viewright-dev`, port 1422;
click through the legal gate) and screenshot real surfaces before claiming anything. The real
opportunity is polish→delight (micro-interactions, motion) not missing features. Brand motion
doctrine: slow-is-premium, restraint, spring(60/14), single blue accent. See
[[verify-by-reading-not-grepping]] and [[audit-code-before-writing-architecture]].
