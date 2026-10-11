---
name: verify-by-reading-not-grepping
description: "Confirm code claims by opening the file, not by grepping for a guessed name — three architecture-doc errors came from grep false negatives"
metadata: 
  node_type: memory
  type: feedback
  originSessionId: c1dc8a5c-8f1e-450a-a711-74f9386ca5de
  modified: 2026-08-17T21:04:19.588Z
---

Before asserting what code does or does not contain, open the file. A grep that
returns nothing is not evidence of absence — it is evidence the pattern did not
match.

**Why:** Writing ViewRight's HTML editing architecture doc, I grepped
`raw_island|rawIsland`, got zero hits, and wrote that no schema-level raw island
existed and that adding one was "the whole unlock". The node is named
`raw_html_island` and was fully built — schema node, projection, verbatim
serialisation. Sol caught it by reading the file. Two further revisions were
needed for the same class of error: I called `htmlSourcePatch.ts` the commit path
without checking its callers (it has none in production), and claimed parse5
"refuses to commit a corrupting patch" when it actually repairs malformed markup
and only a `try/catch` guards it.

**How to apply:** For any claim of the form "X does not exist" or "Y is the
current path", read the module and check its call sites (`grep -rn "name" src |
grep -v test`) before writing it down. Treat a negative grep as a prompt to open
the file, never as a result. Confidence in a written artefact should match how the
fact was obtained — grep suggests, reading confirms. See
[[architecture-docs-need-code-verification]].
