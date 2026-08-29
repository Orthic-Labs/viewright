# PDF Editor Architecture

Updated: 2026-08-28

This file routes PDF architecture by delivery horizon:

- [PDF Editor — Current Implementation Contract](PDF-EDITOR-NOW.md) owns current Setapp scope,
  interfaces, source graph, edit session, font pipeline, sparse persistence, Save/Save As protocol,
  migration, & acceptance.
- [PDF Editor — Later](pending/PDF-EDITOR-LATER.md) owns deferred capabilities. Deferred means not
  rejected; those capabilities cannot block current delivery.

Locked current decisions:

- PDF opens in View mode.
- **Edit PDF** switches same document surface into dedicated edit toolbar.
- Tools & formatting controls live in toolbar; text entry remains directly on page.
- Click-away commits to in-memory edit session, not disk.
- **Done** exits Edit PDF mode, not save.
- Undo operates in-memory history.
- Only Save, Save As, or explicit save shortcut writes PDF.
- Save composes annotations plus source-text commands into one atomic document write.
- Existing immediate-write source-text adapter is transitional & must be removed.
- Current delivery stays source-backed & sparse; full-page reconstruction is never silent default.
