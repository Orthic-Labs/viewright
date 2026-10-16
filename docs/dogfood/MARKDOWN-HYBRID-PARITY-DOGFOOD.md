> Historical (2026-06-27). Current state: docs/FEATURES.md.

---
title: "Markdown Hybrid Parity Dogfood"
tags:
  - viewright
  - markdown
---

# Markdown Hybrid Parity Dogfood

This file is for checking that the hybrid editor looks like the old rendered Markdown view while ordinary prose remains editable.

Plain prose should be clickable and editable. Inline formatting should render normally: **bold**, *italic*, ~~deleted text~~, `inline code`, and [a link](https://example.com "Example").

> A blockquote should look like a blockquote, not raw Markdown text.

## Lists

- Bullet one with **formatting**
- Bullet two with `inline code`
  - Nested bullet

1. Ordered one
2. Ordered two

- [x] Checked task
- [ ] Open task

## Table

| Area | Status | Notes |
|:-----|:------:|------:|
| Prose | Editable | Click normal text and type |
| Table | Protected | Cells render visually for now |
| Code | Protected | Fences should render as code blocks |

## Code Fence

```ts
const product = "ViewRight";
console.log(product);
```

## Mermaid

```mermaid
flowchart LR
  source["Source paste"] --> render["Rendered hybrid"]
  render --> save["Markdown source preserved"]
```

## Math And Footnotes

Inline math should render: $a^2 + b^2 = c^2$.

Footnote here.[^note]

[^note]: Footnote **definition** with `code`.
