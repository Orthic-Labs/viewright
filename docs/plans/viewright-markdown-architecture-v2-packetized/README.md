> Historical (2026-08-08). Current state: docs/FEATURES.md.

# ViewRight Markdown Architecture v2 — Packetized Implementation Package

This is the revised package for implementing the architecture-first Markdown program one packet at a time.

## The direct answer about Packet 00

Packet 00 is a real standalone file:

```text
packets/PACKET-00.md
```

The simplest handoff is the ready-made bundle:

```text
bundles/PACKET-00-bundle.zip
```

That bundle already contains Packet 00, the architecture, core rules, the reporting format, and the exact assignment prompt.

## Recommended workflow

1. Open `bundles/`.
2. Give the implementation agent **only** `PACKET-00-bundle.zip`.
3. Review the agent's evidence and Packet 00 result.
4. After acceptance, give it `PACKET-01-bundle.zip`.
5. Continue one packet at a time through Packet 13.
6. Do not authorize Optional Packet 14 implicitly.

Do not give a weak implementation model every packet at once.

## Files required for a manual packet handoff

When not using a ready-made bundle, attach:

- `00-CORE-RULES.md`
- `01-ARCHITECTURE.md`
- the current `packets/PACKET-NN.md`
- `reference/PACKET-RESULT-FORMAT.md`
- `prompts/ASSIGN-PACKET-NN.md`

Packet 13 additionally needs:

- `reference/ACCEPTANCE-MATRIX.md`
- `reference/MANUAL-QA.md`
- `reference/FILE-OWNERSHIP-MAP.md`
- `reference/FINAL-PROGRAM-REPORT.md`
- `reference/FINAL-MODEL-INSTRUCTIONS.md`

## Packet index

| Packet | Standalone document | Scope | Ready-made bundle |
|---:|---|---|---|
| 00 | [`packets/PACKET-00.md`](packets/PACKET-00.md) | Baseline, fixtures, and supersession guard | [`bundles/PACKET-00-bundle.zip`](bundles/PACKET-00-bundle.zip) |
| 01 | [`packets/PACKET-01.md`](packets/PACKET-01.md) | Logical/raw text buffer, patch algebra, and shared history | [`bundles/PACKET-01-bundle.zip`](bundles/PACKET-01-bundle.zip) |
| 02 | [`packets/PACKET-02.md`](packets/PACKET-02.md) | Stable source map and deterministic reconciliation | [`bundles/PACKET-02-bundle.zip`](bundles/PACKET-02-bundle.zip) |
| 03 | [`packets/PACKET-03.md`](packets/PACKET-03.md) | Revisioned core lifecycle and CodeMirror source projection | [`bundles/PACKET-03-bundle.zip`](bundles/PACKET-03-bundle.zip) |
| 04 | [`packets/PACKET-04.md`](packets/PACKET-04.md) | ProseMirror projection and changed-block source patching | [`bundles/PACKET-04-bundle.zip`](bundles/PACKET-04-bundle.zip) |
| 05 | [`packets/PACKET-05.md`](packets/PACKET-05.md) | Analysis, diagnostics, validators, and brokered local inspection | [`bundles/PACKET-05-bundle.zip`](bundles/PACKET-05-bundle.zip) |
| 06 | [`packets/PACKET-06.md`](packets/PACKET-06.md) | Transactional assets and shared smart paste | [`bundles/PACKET-06-bundle.zip`](bundles/PACKET-06-bundle.zip) |
| 07 | [`packets/PACKET-07.md`](packets/PACKET-07.md) | Explicit link index, completion, and references | [`bundles/PACKET-07-bundle.zip`](bundles/PACKET-07-bundle.zip) |
| 08 | [`packets/PACKET-08.md`](packets/PACKET-08.md) | Source-preserving properties and structural outline | [`bundles/PACKET-08-bundle.zip`](bundles/PACKET-08-bundle.zip) |
| 09 | [`packets/PACKET-09.md`](packets/PACKET-09.md) | Protected-block framework and direct inline atoms | [`bundles/PACKET-09-bundle.zip`](bundles/PACKET-09-bundle.zip) |
| 10 | [`packets/PACKET-10.md`](packets/PACKET-10.md) | Essential structured editors: table, code, block math, and Mermaid | [`bundles/PACKET-10-bundle.zip`](bundles/PACKET-10-bundle.zip) |
| 11 | [`packets/PACKET-11.md`](packets/PACKET-11.md) | Tasks, callouts, footnotes, semantic preview, and restricted HTML | [`bundles/PACKET-11-bundle.zip`](bundles/PACKET-11-bundle.zip) |
| 12 | [`packets/PACKET-12.md`](packets/PACKET-12.md) | Canonical rendered export, rich clipboard, and print | [`bundles/PACKET-12-bundle.zip`](bundles/PACKET-12-bundle.zip) |
| 13 | [`packets/PACKET-13.md`](packets/PACKET-13.md) | Security, performance, accessibility, documentation, and final gate | [`bundles/PACKET-13-bundle.zip`](bundles/PACKET-13-bundle.zip) |

Optional work is in [`optional/PACKET-14-OPTIONAL.md`](optional/PACKET-14-OPTIONAL.md).

## Package map

```text
viewright-markdown-architecture-v2-packetized/
├── README.md
├── SUPERSESSION-NOTICE.md
├── REVISION-NOTES.md
├── 00-CORE-RULES.md
├── 01-ARCHITECTURE.md
├── packets/
│   ├── PACKET-00.md
│   ├── ...
│   └── PACKET-13.md
├── optional/
│   └── PACKET-14-OPTIONAL.md
├── prompts/
│   ├── ASSIGN-PACKET-00.md
│   ├── ...
│   ├── ASSIGN-PACKET-13.md
│   └── ASSIGN-OPTIONAL-PACKET-14.md
├── reference/
│   ├── ACCEPTANCE-MATRIX.md
│   ├── MANUAL-QA.md
│   ├── FILE-OWNERSHIP-MAP.md
│   ├── PACKET-RESULT-FORMAT.md
│   ├── FINAL-PROGRAM-REPORT.md
│   ├── ASSIGNMENT-SEQUENCE.md
│   └── FINAL-MODEL-INSTRUCTIONS.md
├── bundles/
│   ├── PACKET-00-bundle.zip
│   ├── ...
│   └── PACKET-13-bundle.zip
├── full/
│   └── COMPLETE-DISPATCH-v2.md
├── PACKAGE-MANIFEST.json
└── MANIFEST.sha256
```

## Source integrity

Combined source dispatch SHA-256:

```text
b8f9bd2737d4e8809e7aa3978dadeba8da4de7e88d1d33c21e8db481c6be3e82
```

The full original v2 dispatch is retained under `full/` for audit and strong-model reference. It is not the recommended implementation handoff.
