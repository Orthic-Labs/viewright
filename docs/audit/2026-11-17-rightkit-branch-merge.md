# ViewRight RightKit branch merge

Main `860a3d89d31d310037b513e5e6533b8d9d27ad69` absorbs
`claude/hopeful-hypatia-x956lw` at `13489e6770e1dd43f5c39e9657e4b4f3883f0295`.
Merge base `6ea6c6e`.

- Adopted shared PDF text reads with streaming & cancellation (`97512f83`), RGB companions
  & unchanged-write skipping (`4c31a6c0`), manifest document links (`6b60c238`), shared
  license section behavior (`00e26d5b`) & suite license host configuration (`0ae2da63`).
  Kept ViewRight labels, theme, settings storage, native consent receipts & credential identities.
- Kept main's host-window navigation & hardening (`5edf5849`), published DOCX core imports
  (`c0c2ae0b`) & installed journeys (`24bb2062`, `b59599d2`). The branch's lifecycle-only
  navigation predates main's policy. Main's e2e-only rule supersedes its browser helpers
  (`13489e67`), fixture DB scenario (`68fd281c`), benchmark & isolated unit coverage.
- Kept main's Rust locks, pnpm 12 lock structure & gate pin. Deferred the branch's bundled
  native shell, workspace, roots, device & credentials refresh (`983e261a`, `55963c16`).
  Port the modal print hand-off, scoped reveal, menu, per-window tab routing, app activation,
  profile setup & early logs against the current shell without dropping legal/settings services
  or navigation enforcement. Keep the configured updater key under C14/G1
  ([settings, licensing & update contract](../contracts/settings-licensing-update.md)).
- The branch's snapshot work (`2d653eec`) covers three retained journeys & the removed fixture
  upgrade. Adopt it across main's installed suite with serial snapshot ownership, the app's actual
  root & existing credential slots, then prove restoration on both hosts. Main keeps its current
  QA client & native control pins pending that coordinated migration.

Source reconciliation only. Compile & installed acceptance require separately approved runs.
