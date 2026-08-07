# Optional Packet 14 — Separate authoring and dialect packs

> This file is not part of required Markdown Architecture v2 completion.
>
> Do not implement any subpacket without the user's explicit selection of that exact subpacket.
>
> Required companions: `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.

---

**Status:** not part of required Markdown completion  
**Default:** do not implement  
**Activation:** user must name one subpacket exactly.

## 24.1 Optional 14A — Dedicated semantic form editors

Activation:

```text
Implement Optional Packet 14A — dedicated semantic form editors.
```

Targets:

- FAQ;
- stepper;
- comparison;
- detector-backed rich table.

Preconditions:

- required Packet 13 complete;
- detector corpus is stable;
- no source-fidelity regression;
- generic semantic live-source editor remains available.

Rules:

- existing detector is authority;
- form mode only for a documented portable Markdown shape;
- unsupported shape opens Raw;
- serializer emits ordinary Markdown, not hidden JSON;
- explicit detector hints are preserved;
- each Apply is one core command;
- no detector confidence is exposed outside dev mode;
- form support is individually testable and reversible.

This pack must receive its own fixed plan/ceilings before implementation.

## 24.2 Optional 14B — Highlight syntax

Activation:

```text
Implement Optional Packet 14B — Markdown highlight syntax.
```

Syntax:

```md
==highlighted text==
```

Requirements:

- use a pinned micromark/remark extension after explicit dependency review;
- no global regex parser;
- exact positions/raw source;
- direct ProseMirror mark;
- source toolbar;
- canonical renderer/export;
- disabled inside code/math/HTML;
- untouched round-trip.

## 24.3 Optional 14C — Wiki-link convenience

Activation:

```text
Implement Optional Packet 14C — wiki-link convenience.
```

Syntax:

```md
[[path.md]]
[[path.md#heading|Display]]
```

Rules:

- backed by Packet 07 index;
- no vault/graph/database;
- no ambiguous filename auto-choice;
- source stays wiki syntax unless explicitly converted;
- standard links remain primary;
- no transclusion.

## 24.4 Optional 14D — Definition lists and abbreviations

Activation:

```text
Implement Optional Packet 14D — definition lists and abbreviations.
```

Requires a separately approved parser extension, rendering, protected editing, export, and diagnostics design.

## 24.5 Optional 14E — Citations and bibliography

Activation:

```text
Design Optional Packet 14E — citations and bibliography.
```

Design approval is required before implementation. The design must choose:

- syntax;
- BibTeX/CSL-JSON handling;
- CSL processor and license;
- style/locales;
- brokered bibliography path;
- editor UI;
- export.

## 24.6 Still out of scope

These require independent product decisions:

- transclusion;
- block references;
- collaboration;
- cloud publishing;
- plugin syntax;
- executable cells;
- remote includes;
- CriticMarkup;
- graph view.

The agent reports `outside the authorized Markdown v2 dispatch` rather than implementing them opportunistically.

---

