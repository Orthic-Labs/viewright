# Final instructions to a literal implementation model

The most important rule in this dispatch is:

> Never repair a projection by treating its serialized document as newer than the core. The revisioned core is the only mounted editing authority. A projection either submits a command against its applied revision or resynchronizes from the current snapshot.

The second most important rule is:

> Never trade source fidelity for feature completion. Unedited raw source, including mixed line endings, must remain exact.

The third most important rule is:

> Never create a private history for committed Markdown edits. Draft editors may have local history, but every committed user action belongs to the shared core history.
