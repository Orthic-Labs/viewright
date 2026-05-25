---
title: ViewRight Feature Tour
author: Sample Document
date: 2026-05-22
---

# ViewRight Feature Tour

A single document that exercises the markdown renderer — typography, code, math,
diagrams, tables, footnotes, and the semantic detectors. Open it in **Preview** to
see the premium render; toggle to **Source** to see the raw markdown.

## Typography

This paragraph has *italic*, **bold**, ***bold italic***, `inline code`, and a
[link to the web](https://example.com) that should open in your system browser.
Smart typography turns "straight quotes" into curly ones, -- into en/em dashes,
and ... into an ellipsis. The body should read like a typeset document, not a webpage.

> A blockquote, set with a left rule. The yellow eyes are real — restraint is part
> of the design.

---

## Lists & tasks

1. First ordered item
2. Second ordered item
   1. A nested step
   2. Another nested step
3. Third ordered item

- Unordered item
- Another, with `code`
- [x] A completed task
- [ ] An open task

## A short stepper

Step 1: Open a document.
Step 2: Read it beautifully.
Step 3: Close it and move on.

## Comparison

| Feature        | ViewRight | Plain viewer |
|----------------|:---------:|:------------:|
| Premium render | yes       | no           |
| Local-first    | yes       | maybe        |
| Fast open      | yes       | no           |

## FAQ

**Is anything sent to the cloud?**
No. Everything stays on your device.

**Does it open big files?**
Yes — PDFs stream page-by-page; text opens instantly.

## Code (Shiki highlighting)

```ts
function greet(name: string): string {
  // a comment, to check token colors
  return `Hello, ${name}!`;
}
console.log(greet("ViewRight"));
```

```python
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)
```

## Math (KaTeX)

Inline: the mass–energy relation is $E = mc^2$, and $\sum_{i=1}^{n} i = \frac{n(n+1)}{2}$.

Block:

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

## Diagram (Mermaid)

```mermaid
flowchart LR
  A[Open file] --> B{Format?}
  B -->|md| C[Markdown engine]
  B -->|pdf| D[pdf.js stream]
  B -->|html| E[Sandboxed iframe]
  C --> F[Premium render]
  D --> F
  E --> F
```

## Footnotes

Here is a claim that needs a source.[^1] And a second note.[^2]

[^1]: This is the first footnote — it should render at the bottom with a back-link.
[^2]: The second footnote, to confirm numbering and ordering.

## Headings deep-dive

### Level 3 heading

Used to verify the outline / TOC scroll-spy picks up depths 1–3.

#### Level 4 heading

Should still render, but may not appear in the floating outline.

---

*End of tour. Word count and reading time should show in the status bar below.*
