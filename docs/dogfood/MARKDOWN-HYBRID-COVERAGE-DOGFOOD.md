> Historical (2026-06-27). Current state: docs/FEATURES.md.

---
title: "NO EDIT: YAML frontmatter title"
description: "NO EDIT: frontmatter is rendered/protected, edit in Source"
tags:
  - "NO EDIT: frontmatter list item"
  - "viewright"
---

# EDIT: Heading 1 is editable, including **bold** and *italic* marks

EDIT: Plain paragraph text is editable. Try clicking this line and typing. Inline marks should stay rendered: **bold**, *italic*, ~~strikethrough~~, `inline code`, [EDIT: link text](https://example.com "NO EDIT: link URL/title only in Source"), and escaped literal asterisks \*like this\*.

NO EDIT: Inline math makes this paragraph protected for now: $a^2 + b^2 = c^2$.

EDIT: Hard break line one uses an explicit break.<br>
EDIT: Hard break line two should stay in the same paragraph visually.

## EDIT: Heading 2 is editable

EDIT: Blockquote below is editable now.

> EDIT: Blockquote body text is editable.
> EDIT: Local link text inside quote is editable; URL target still needs Source: [local markdown](./MARKDOWN-HYBRID-PARITY-DOGFOOD.md).

EDIT: Bullet and ordered lists below are editable for text now.

- EDIT: Bullet item text is editable.
- EDIT: Bullet item with **bold**, `code`, and [link](https://example.com).
  - EDIT: Nested bullet item text is editable.

1. EDIT: Ordered item one is editable.
2. EDIT: Ordered item two is editable.

EDIT: Task checkbox state is editable by clicking the box; task text remains NO EDIT.

- [x] EDIT CHECKBOX ONLY / NO EDIT TEXT: Checked task row.
- [ ] EDIT CHECKBOX ONLY / NO EDIT TEXT: Open task row.

EDIT: Image below is NO EDIT content. It should render from a relative sibling file, not show a broken image icon.

![NO EDIT: relative image alt text](./MARKDOWN-HYBRID-COVERAGE-DOGFOOD.svg "NO EDIT: image title")

EDIT: Table below is NO EDIT.

| NO EDIT: Feature | NO EDIT: Expected render | NO EDIT: Editable? |
|:---|:---:|---:|
| Table row | Alignment works | No |
| Inline `code` | Renders in cell | No |
| **Bold cell** | Mark renders | No |

EDIT: Fenced code below is NO EDIT.

```ts
// NO EDIT: code fence language and body are protected.
const product = "ViewRight";
console.log(product);
```

EDIT: Mermaid diagram below is NO EDIT.

```mermaid
flowchart LR
  editable["EDIT: prose/headings"] --> protected["NO EDIT: complex blocks"]
  protected --> source["NO EDIT here: use Source for internals"]
  editable --> tasks["EDIT: task checkbox state"]
```

EDIT: Display math block below is NO EDIT.

$$
\text{NO EDIT: } E = mc^2
$$

EDIT: Horizontal rule below is NO EDIT.

---

NO EDIT: Raw HTML block below is source-owned and should stay visible as source text. Double-click it to open Source at this line.

<section data-vr-dogfood="html">
  <strong>NO EDIT: raw HTML is protected.</strong>
</section>

NO EDIT: HTML comment below is source-owned. It may render as source text in Hybrid; old read view may hide it.

<!-- NO EDIT: html comment is protected source syntax -->

NO EDIT: TOC marker below should render a table of contents, not literal editable text.

[toc]

PARITY GAP: Footnote reference currently appears too raw in Hybrid; old read view should render a numbered reference.[^dogfood]

[^dogfood]: NO EDIT: Footnote definition is protected; **bold** and `code` should render.

EDIT: Final plain paragraph. If this line is clickable/editable, prose after protected blocks still works.
