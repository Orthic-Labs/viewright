# Architecture v2 Fixture

This fixture exercises every Markdown feature the v2 pipeline must
preserve end-to-end: headings, paragraphs, lists, blockquote, fenced
code, tables, links, images, and inline code. It is intentionally
small but representative.

## Headings and paragraphs

A short paragraph follows a second-level heading. The body must stay
inline; no implicit line break should be introduced between sentences.

This is the second sentence of the same paragraph.

## Lists

- first item
- second item with `inline code`
- third item with **bold** and *italic*

### Ordered list

1. ordered one
2. ordered two

## Blockquote

> The round-trip serializer must preserve blockquote depth.
> Nested quote lines stay joined.

## Fenced code

```ts
const sum = (a: number, b: number): number => a + b;
console.log(sum(1, 2));
```

## Table

| Column A | Column B | Column C |
| -------- | -------- | -------- |
| alpha    | bravo    | charlie  |
| delta    | echo     | foxtrot  |

## Link and image

See [the chapter doc](chapter.md) for the embedded image:

![sample image](sample.png)

## Footnote

A trailing paragraph[^1] exercises footnote preservation across
round-trip.

[^1]: Footnote body.

## Final note

End of fixture.