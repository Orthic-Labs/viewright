# Final acceptance matrix

> **Status 2026-10-17.** Every row below is still `PENDING`; Packet 13 never closed. Per-row
> evidence, and which rows have any assertion today, is in
> [status ledger, Reconciliation 2026-10-17](../../markdown-architecture-v2-status.md#reconciliation-2026-10-17).
> Most unit tests this matrix assumed were consolidated into journeys (`docs/TESTING.md`), so read
> the "Verification" column as the original plan, not the current check.

Packet 13 copies this table into its final report and replaces every `PENDING` with:

- `PASS`
- `FAIL — <evidence>`
- `NOT RUN — platform unavailable`

`NOT RUN` is valid only for an unavailable native platform. It is invalid for unit, integration, browser, security, build, or documentation checks.

| ID | Requirement | Verification | Result |
|---:|---|---|---|
| ARC-001 | Initial raw Markdown materializes byte-for-byte exactly | buffer/corpus tests | PENDING |
| ARC-002 | BOM is preserved at offset zero | buffer tests | PENDING |
| ARC-003 | LF, CRLF, CR, and mixed endings are preserved exactly | buffer/property tests | PENDING |
| ARC-004 | No-final-newline and multiple-final-newline cases are exact | corpus tests | PENDING |
| ARC-005 | Logical offsets never split UTF-16 surrogate pairs | edit tests | PENDING |
| ARC-006 | Every applied edit has an exact inverse including line-ending tokens | randomized buffer tests | PENDING |
| ARC-007 | One Markdown core exists per mounted Markdown tab | lifecycle integration test | PENDING |
| ARC-008 | App `editsRef` is a persistence mirror, not a competing editor authority | architecture/ownership audit | PENDING |
| ARC-009 | Every committed Markdown edit enters the core command bus | ownership guard | PENDING |
| ARC-010 | Markdown core mode does not install CodeMirror document history | source adapter test/audit | PENDING |
| ARC-011 | Markdown editor does not install ProseMirror document history | projection test/audit | PENDING |
| ARC-012 | Source and hybrid edit actions share one undo/redo order | cross-surface integration test | PENDING |
| ARC-013 | Properties, outline, quick fixes, block editors, and inline editors share that history | cross-surface integration test | PENDING |
| ARC-014 | Typing coalesces only under the specified key/window rules | history tests | PENDING |
| ARC-015 | Paste, structural edits, and form Apply isolate history | history/integration tests | PENDING |
| ARC-016 | New ordinary command clears redo | history test | PENDING |
| ARC-017 | A stale command makes no source change | core tests | PENDING |
| ARC-018 | A stale source projection resynchronizes instead of overwriting the core | source adapter test | PENDING |
| ARC-019 | A stale hybrid projection resynchronizes instead of overwriting the core | PM sync test | PENDING |
| ARC-020 | App-mirror echo is a no-op | lifecycle test | PENDING |
| ARC-021 | External replacement clears history and rebuilds map | lifecycle test | PENDING |
| ARC-022 | Save retains history | lifecycle test | PENDING |
| ARC-023 | Save As with stable tab identity retains core/history | lifecycle test | PENDING |
| ARC-024 | Closing destroys core/subscribers; reopening creates fresh history | lifecycle test | PENDING |
| ARC-025 | Inactive kept-alive Markdown tabs retain their core/history | lifecycle test | PENDING |
| MAP-001 | Every live source node ID is unique | source-map tests | PENDING |
| MAP-002 | IDs are opaque and contain no path/source text | security test | PENDING |
| MAP-003 | Inserting before a node preserves its ID | reconciliation test | PENDING |
| MAP-004 | Editing a node preserves its ID through deterministic overlap | reconciliation test | PENDING |
| MAP-005 | Heading rename preserves target ID | outline/reconciliation test | PENDING |
| MAP-006 | Moving a section preserves moved node IDs | outline/reconciliation test | PENDING |
| MAP-007 | Split/join behavior is deterministic | reconciliation tests | PENDING |
| MAP-008 | Deleted IDs are never reused for unrelated nodes | reconciliation test | PENDING |
| MAP-009 | Duplicate identical content reconciles deterministically | reconciliation test | PENDING |
| MAP-010 | Parser failure produces a raw fallback without source loss | source-map/projection test | PENDING |
| PM-001 | Ordinary hybrid edit patches only changed top-level source range | PM patch test | PENDING |
| PM-002 | Heading-level-only edit serializes correctly | PM signature test | PENDING |
| PM-003 | Unchanged direct blocks reuse exact raw source | corpus test | PENDING |
| PM-004 | Structural fallback preserves every untouched raw block | PM fallback test | PENDING |
| PM-005 | Same-surface metadata sync emits no core command | PM sync test | PENDING |
| PM-006 | Other-surface commit minimally patches projection when possible | PM sync test | PENDING |
| PM-007 | Full projection replacement is history-neutral | PM sync test | PENDING |
| PM-008 | Hybrid selection survives source/property/outline edits where target survives | selection tests | PENDING |
| PM-009 | IME composition produces one revision-checked command | composition test | PENDING |
| PM-010 | External commit during IME creates explicit stale handling | composition test | PENDING |
| SRC-001 | Source edit publishes exact raw source once | source adapter test | PENDING |
| SRC-002 | Programmatic core edit syncs source without local history | source adapter test | PENDING |
| SRC-003 | Source selection maps through core synchronization | source adapter test | PENDING |
| SRC-004 | Source formatting/search replacement flows through the core | source integration tests | PENDING |
| ANA-001 | Analysis derives from one core revision and exact source map | analysis tests | PENDING |
| ANA-002 | H1–H6 issues/ranges are exact | analysis tests | PENDING |
| ANA-003 | Link/image/footnote ranges are exact for duplicate occurrences | analysis tests | PENDING |
| ANA-004 | Math/Mermaid validation cannot commit stale results | validator race tests | PENDING |
| ANA-005 | Issues panel and CodeMirror gutter show the same revision | component integration test | PENDING |
| ANA-006 | Stale quick fixes are rejected | issue/core test | PENDING |
| FS-001 | Local resource inspection is PathBroker-contained | Rust tests | PENDING |
| FS-002 | Resource `../`, absolute, drive, UNC, and symlink escapes are rejected | Rust security tests | PENDING |
| FS-003 | Ordinary Markdown open performs no recursive folder scan | integration/security test | PENDING |
| FS-004 | Folder index requires explicit consent | component/native QA | PENDING |
| FS-005 | Folder index is bounded and hard-fails rather than truncating | Rust tests | PENDING |
| AST-001 | Saved-image paste creates a relative contained asset | native QA | PENDING |
| AST-002 | Duplicate bytes reuse an existing asset | Rust/native QA | PENDING |
| AST-003 | Existing differing files are never overwritten | Rust test | PENDING |
| AST-004 | Unsafe SVG is rejected | Rust security test | PENDING |
| AST-005 | Untitled image paste uses data URI fallback | frontend test | PENDING |
| AST-006 | Stale asset insertion rolls back only the newly created unchanged asset | Rust/frontend integration test | PENDING |
| AST-007 | Rollback cannot delete reused or subsequently modified files | Rust test | PENDING |
| PST-001 | URL over selected text creates a Markdown link in both surfaces | source/hybrid tests | PENDING |
| PST-002 | Rich HTML clipboard converts predictably | converter tests | PENDING |
| PST-003 | Spreadsheet paste creates a GFM table | paste tests | PENDING |
| PST-004 | One paste is one shared history event | integration test | PENDING |
| LNK-001 | Link completion activates only in valid Markdown destinations | completion tests | PENDING |
| LNK-002 | Completion inserts relative paths and canonical heading IDs | completion QA | PENDING |
| LNK-003 | Incoming/outgoing references are correct | index tests | PENDING |
| LNK-004 | Broken-link repair never guesses among multiple candidates | picker/repair tests | PENDING |
| YML-001 | Opening Properties makes no source change | component test | PENDING |
| YML-002 | Editing one property preserves comments/order/body | YAML tests | PENDING |
| YML-003 | Invalid YAML is never silently replaced | YAML/component test | PENDING |
| YML-004 | Properties actions participate in global history | integration test | PENDING |
| OUT-001 | Outline includes H1–H6 and active tracking | component/browser QA | PENDING |
| OUT-002 | Filter/collapse do not alter source | component test | PENDING |
| OUT-003 | Rename updates exact same-document anchors | heading-command test | PENDING |
| OUT-004 | Move swaps exact sibling section slices | heading-command test | PENDING |
| OUT-005 | Promote/demote changes target subtree markers only | heading-command test | PENDING |
| OUT-006 | Focus is source-neutral and reversible | component test | PENDING |
| OUT-007 | Outline operations participate in global history | integration test | PENDING |
| BLK-001 | Every protected block has keyboard-accessible Edit and Source affordances | component/accessibility QA | PENDING |
| BLK-002 | A block draft can rebase over unrelated edits | draft test | PENDING |
| BLK-003 | A changed/deleted target creates explicit conflict | draft test | PENDING |
| BLK-004 | Reload/Keep editing conflict choices are deterministic | draft/component tests | PENDING |
| BLK-005 | One block Apply is one global history event | integration test | PENDING |
| BLK-006 | Block editors do not dispatch direct persisted PM source mutation | ownership audit | PENDING |
| INL-001 | Inline image remains inside a direct paragraph | projection corpus test | PENDING |
| INL-002 | Inline math remains inside a direct paragraph | projection corpus test | PENDING |
| INL-003 | Footnote reference remains inside a direct paragraph | projection corpus test | PENDING |
| INL-004 | Untouched inline syntax serializes exactly | inline serializer tests | PENDING |
| INL-005 | Inline editors use revision-checked core commands | component/core test | PENDING |
| TBL-001 | Table editor supports cells, rows, columns, movement, and alignment | component QA | PENDING |
| TBL-002 | Table serializer handles escaped pipes and line endings | model tests | PENDING |
| COD-001 | Code editor preserves safe fence character/length/info/meta | model/component tests | PENDING |
| COD-002 | Code is never executed | security test | PENDING |
| MTH-001 | Inline/block math validate with KaTeX trust disabled | validator/component tests | PENDING |
| MMD-001 | Mermaid editor rejects invalid source and retains strict security | component/security tests | PENDING |
| MMD-002 | Mermaid rendering never executes authored JavaScript | security test | PENDING |
| INS-001 | Contextual insert menu exists in source and hybrid | component/browser QA | PENDING |
| INS-002 | Slash insertion removes trigger and inserts block in one history event | integration test | PENDING |
| TSK-001 | Task editor supports supported nested structures and Raw fallback | model/component tests | PENDING |
| TSK-002 | Rendered task toggle is one global history event | integration test | PENDING |
| CAL-001 | Callout editor preserves type/title/body/collapse marker | model tests | PENDING |
| FNT-001 | Footnote manager supports add/edit/rename/delete | component tests | PENDING |
| FNT-002 | Footnote rename updates every exact reference once | model test | PENDING |
| SEM-001 | Existing semantic blocks have source/live-preview editing | component QA | PENDING |
| SEM-002 | Unsupported semantic shapes retain Raw fallback | component test | PENDING |
| HTML-001 | Safe HTML is opt-in and off by default | settings/component test | PENDING |
| HTML-002 | Scripts, events, style, forms, embeds, SVG, and dangerous schemes are blocked | sanitizer tests | PENDING |
| HTML-003 | Local safe-HTML images are brokered; remote images are blocked | component/security test | PENDING |
| HTML-004 | Sanitized output never replaces raw source automatically | component test | PENDING |
| EXP-001 | Export captures one immutable core revision | export integration test | PENDING |
| EXP-002 | Export uses canonical `MarkdownDocumentBody` | ownership test | PENDING |
| EXP-003 | Local images are embedded | export test/native QA | PENDING |
| EXP-004 | KaTeX HTML/MathML survives | export test/manual open | PENDING |
| EXP-005 | Mermaid SVG survives | export test/manual open | PENDING |
| EXP-006 | Shiki and semantic blocks survive | export test/manual open | PENDING |
| EXP-007 | Task/details/callout output is static and expanded | export test | PENDING |
| EXP-008 | Export contains no script and has strict CSP | security test | PENDING |
| EXP-009 | Hidden export host cleans up on success/error/timeout | lifecycle test | PENDING |
| EXP-010 | Copy rendered provides HTML and plain fallback | clipboard test/manual QA | PENDING |
| EXP-011 | Print uses the same export snapshot | integration/manual QA | PENDING |
| EXP-012 | File menu exposes rendered export/copy/print | component/browser QA | PENDING |
| EXP-013 | Old independent HTML renderer has no caller | ownership audit | PENDING |
| PERF-001 | Buffer/source-map/projection/history budgets pass | performance suite | PENDING |
| PERF-002 | Source typing batches PM projection repaint | performance/integration test | PENDING |
| PERF-003 | NodeViews/export hosts leak no roots/listeners | lifecycle tests | PENDING |
| A11Y-001 | Panels/editors/insert menu have accessible names and focus behavior | accessibility suite | PENDING |
| A11Y-002 | Essential workflows are keyboard-operable at compact width | browser QA | PENDING |
| A11Y-003 | Reduced motion and non-color error states pass | accessibility/browser QA | PENDING |
| DOC-001 | Architecture documentation matches implementation | documentation audit | PENDING |
| DOC-002 | Feature documentation makes no unsupported claim | documentation audit | PENDING |
| SEC-001 | Security invariants are documented and tested | security/doc audit | PENDING |
| DEP-001 | Dependency additions and upgrades stay within authorized Markdown, release, and security scope, with each recorded in the dependency audit | dependency diff and authorization audit | PENDING |
| VER-001 | Typecheck passes | broad gate | PENDING |
| VER-002 | Frontend tests pass | broad gate | PENDING |
| VER-003 | Build passes | broad gate | PENDING |
| VER-004 | Rust formatting/check/tests/clippy pass | broad gate | PENDING |
| VER-005 | Browser QA passes | broad gate | PENDING |
| VER-006 | Full `pnpm verify` passes or unrelated baseline failure is evidenced | broad gate | PENDING |
| NAT-001 | Available native-platform QA passes | native QA | PENDING |
| GOV-001 | Every packet is recorded in the v2 ledger | ledger audit | PENDING |
| GOV-002 | Superseded dispatch was not executed after v2 began | ledger/diff audit | PENDING |
| GOV-003 | No unapproved commit, push, release, publication, upload, or version change occurred; Adrian-authorized release/security work is recorded and scoped | Git/package audit | PENDING |

A single required `FAIL` means:

```text
MARKDOWN ARCHITECTURE V2 BLOCKED
```

Feature breadth cannot override an architectural failure.

---
