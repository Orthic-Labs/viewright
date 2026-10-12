# Workspace cleanup, 2026-10-12

Adrian's order (relayed by the RightKit lead): no stashes, no branches, no worktrees, nothing on origin except main; all work committed to main first.

Everything that was in a stash or on a branch that main did not already contain is preserved here as a patch, so nothing is lost. None of it was applied to the live code: the stashes are from 2026-08-11 to 2026-10-04 and are diffs against old bases (several touch files that have since been rewritten or are generated), and the dependabot branches are dependency bumps that would change what ships. Applying any of them is a separate, deliberate change.

- `stashes/NN-*.patch`: stash@{NN} as it was, tracked changes against its base and any untracked files saved with it. Each was also on origin as `mac-stash-backup/2026-10-11-NN` (the same commit), deleted in this cleanup.
- `branches/dependabot_*.patch`: the one commit of each dependabot branch (`git format-patch`), deleted from origin in this cleanup.

Branches already contained in main and deleted without a patch: `refactor/viewright-pdf-crate` (local and origin), `claude/wonderful-shannon-mh2vpu` (origin).
