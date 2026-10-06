function at(source, needle, offset = 0) {
  const index = source.indexOf(needle);
  if (index < 0) throw Error(`Missing fixture token: ${needle}`);
  return index + offset;
}
export const MIXED = `---
title: Window fixture
tags:
  - a
---

# Intro

First paragraph with a [link](https://example.com) and \`code\`.
It continues on a second line.

## Details

- item one
- item two with *emphasis*
  - nested item

1. first
2. second

> Quoted text that spans
> two lines.

| A | B |
| - | - |
| 1 | 2 |

\`\`\`ts
const x = 1;

const y = 2;
\`\`\`

<!-- protected block -->

<div>
html block
</div>

$$
x^2
$$

Term
: Definition

---

Setext heading
==============

Last paragraph with [[Wiki Link]] and [@cite].

## Details

Tail paragraph.
`;
export const STRUCTURAL_EDITS = [
  ["Enter mid-paragraph", at(MIXED, "a [link]"), at(MIXED, "a [link]"), "\n\n"],
  ["soft break mid-paragraph", at(MIXED, "a [link]"), at(MIXED, "a [link]"), "\n"],
  ["Enter at paragraph end", at(MIXED, "line.\n", 5), at(MIXED, "line.\n", 5), "\n\n"],
  ["Enter at paragraph start", at(MIXED, "First"), at(MIXED, "First"), "\n\n"],
  ["newline paste", at(MIXED, "a [link]"), at(MIXED, "a [link]"), "alpha\n\nbeta\n\ngamma "],
  ["join paragraph lines", at(MIXED, "\nIt continues"), at(MIXED, "It continues"), " "],
  ["Enter inside a heading", at(MIXED, "Intro", 2), at(MIXED, "Intro", 2), "\n\n"],
  ["Enter after a heading", at(MIXED, "Intro", 5), at(MIXED, "Intro", 5), "\n\n"],
  ["join heading and paragraph", at(MIXED, "\n\nFirst"), at(MIXED, "First"), ""],
  ["Enter inside a list item", at(MIXED, "item two", 4), at(MIXED, "item two", 4), "\n"],
  ["new list item", at(MIXED, "item two", 8), at(MIXED, "item two", 8), "\n- item three"],
  ["split a list", at(MIXED, "- item two"), at(MIXED, "- item two"), "\n"],
  ["Enter inside an ordered list", at(MIXED, "2. second"), at(MIXED, "2. second"), "\n\n"],
  ["Enter inside a blockquote", at(MIXED, "text that"), at(MIXED, "text that"), "\n"],
  ["break out of a blockquote", at(MIXED, "> two"), at(MIXED, "> two"), "\n\n"],
  ["Enter inside a table row", at(MIXED, "| 1 |"), at(MIXED, "| 1 |"), "\n"],
  ["new table row", at(MIXED, "| 1 | 2 |", 9), at(MIXED, "| 1 | 2 |", 9), "\n| 3 | 4 |"],
  ["Enter inside a fence", at(MIXED, "const x"), at(MIXED, "const x"), "\n\n"],
  ["open an unclosed fence", at(MIXED, "a [link]"), at(MIXED, "a [link]"), "\n```\n"],
  ["break a closing fence", at(MIXED, "```\n\n<!--"), at(MIXED, "```\n\n<!--", 3), "\n``"],
  ["Enter inside an HTML block", at(MIXED, "html block"), at(MIXED, "html block"), "\n\n"],
  ["unclose an HTML comment", at(MIXED, "block -->", 6), at(MIXED, "block -->", 9), "\n"],
  ["open an HTML comment", at(MIXED, "Tail"), at(MIXED, "Tail"), "<!--\n"],
  ["open a pre block", at(MIXED, "Tail"), at(MIXED, "Tail"), "<pre>\n"],
  ["Enter inside math", at(MIXED, "x^2"), at(MIXED, "x^2"), "\n"],
  ["open math block", at(MIXED, "Tail"), at(MIXED, "Tail"), "$$\n"],
  ["Enter inside frontmatter", at(MIXED, "tags:"), at(MIXED, "tags:"), "\n"],
  ["break frontmatter", at(MIXED, "---\n\n# Intro"), at(MIXED, "---\n\n# Intro", 3), "\n"],
  ["setext underline", at(MIXED, "Last paragraph"), at(MIXED, "Last paragraph"), "===\n"],
  ["setext underline after text", at(MIXED, "\n\nLast"), at(MIXED, "\n\nLast"), "\n---"],
  ["Enter in setext text", at(MIXED, "Setext heading", 6), at(MIXED, "Setext heading", 6), "\n"],
  ["definition term split", at(MIXED, "Term"), at(MIXED, "Term", 4), "Term\n\nMore"],
  ["new definition detail", at(MIXED, "Tail"), at(MIXED, "Tail"), "Word\n: detail\n\n"],
  ["detail merges backwards", at(MIXED, "Tail"), at(MIXED, "Tail"), ": detail\n\n"],
  ["duplicate heading slug", at(MIXED, "Tail"), at(MIXED, "Tail"), "## Details\n\n"],
  ["remove duplicate heading", at(MIXED, "## Details\n\nTail"), at(MIXED, "Tail"), ""],
  ["indented code", at(MIXED, "Tail"), at(MIXED, "Tail"), "    indented\n\n"],
  ["lazy continuation", at(MIXED, "\n\n> Quoted"), at(MIXED, "> Quoted"), "\n"],
  ["Enter at document start", 0, 0, "\n\n"],
  ["Enter at document end", MIXED.length, MIXED.length, "\n\nNew end\n"],
  ["delete across blocks", at(MIXED, "second line"), at(MIXED, "item two"), "\n\n- "],
];

const LONG = "A very long heading ".repeat(6).trim();
export const HEADINGS = `# Alpha

para one

# Alpha

para two

- # Alpha
- item

## ${LONG}

## Spaced  heading

para three

# Alpha
`;

export const HEADING_EDITS = [
  ["split before a duplicate", at(HEADINGS, "para one", 4), at(HEADINGS, "para one", 4), "\n\n"],
  ["new duplicate heading", at(HEADINGS, "para two"), at(HEADINGS, "para two"), "# Alpha\n\n"],
  ["remove a duplicate", at(HEADINGS, "# Alpha\n\npara two"), at(HEADINGS, "para two"), ""],
  ["list heading removed", at(HEADINGS, "- # Alpha"), at(HEADINGS, "- item"), ""],
  [
    "new heading after a list heading",
    at(HEADINGS, "para three"),
    at(HEADINGS, "para three"),
    "# Alpha\n\n",
  ],
  [
    "rename into a list heading's slug",
    at(HEADINGS, "Spaced"),
    at(HEADINGS, "Spaced  heading", 15),
    "Alpha\n\nx",
  ],
  ["split long heading", at(HEADINGS, "long heading"), at(HEADINGS, "long heading"), "\n\n"],
  ["split spaced heading", at(HEADINGS, "Spaced  ", 7), at(HEADINGS, "Spaced  ", 7), "\n"],
  ["join into heading", at(HEADINGS, "\n\npara three"), at(HEADINGS, "para three"), " "],
];
export const DEFS = `# Notes

See [the docs][docs] and a footnote[^1].

Another paragraph.

[docs]: https://example.com

[^1]: The footnote text.

*[HTML]: Hyper Text Markup Language

Final HTML paragraph.
`;
export const DEFINITION_EDITS = [
  ["Enter near a reference", at(DEFS, "and a"), at(DEFS, "and a"), "\n\n"],
  ["Enter in another paragraph", at(DEFS, "paragraph."), at(DEFS, "paragraph."), "\n\n"],
  ["split a definition", at(DEFS, "]: https"), at(DEFS, "]: https", 1), "\n"],
  ["new definition", at(DEFS, "Final"), at(DEFS, "Final"), "[more]: /x\n\n"],
  ["new footnote definition", at(DEFS, "Final"), at(DEFS, "Final"), "[^2]: two\n\n"],
];

DEFINITION_EDITS.push([
  "keeps the historical single-block path for typing",
  at(DEFS, "Another"),
  at(DEFS, "Another"),
  "x",
]);
