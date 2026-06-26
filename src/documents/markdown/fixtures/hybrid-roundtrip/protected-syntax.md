---
title: "Hybrid Fixture"
tags:
  - viewright
  - prosemirror
---

# Heading *With Emphasis*

Paragraph with **strong**, *emphasis*, ~~deleted~~, `inline code`, [link title](https://example.com "Example"), ![alt text](./image.svg "Image Title"), and escaped characters \*literal\*.

> Quote with [local link](./other.md).

- [x] Done task
- [ ] Open task with **mark**
  - nested item

1. ordered
2. ordered two

| Left | Center | Right |
|:-----|:------:|------:|
| a \| b | **bold** | `code` |

```ts meta
const value = "**not markdown**";
```

```mermaid
flowchart LR
  A["one"] --> B["two"]
```

$$
E = mc^2
$$

Inline math: $a^2 + b^2 = c^2$.

<div data-vr="raw">
  <span>raw html **must not change**</span>
</div>

<!-- viewright: callout -->

[toc]

Footnote here.[^note]

[^note]: Footnote **definition** with `code`.
