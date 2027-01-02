# Brief for the binding step (still blind)

The contracts are frozen (`contracts-frozen.sha256`). Do not change `work/product`, `work/contracts` or `work/tools`. The
isolation rules of `AUTHOR.md` still hold, with these added to what you may read: `D:/scratch/vr-blind/interface` (the
app's windowless answering program, `viewright-dev --engine`: read `src-tauri/viewright-dev/src/engine/*.rs`),
`D:/scratch/vr-blind/work/tools/BINDINGS.md` & `D:/scratch/vr-blind/work/contracts`.

Write one file per subsystem you authored, `D:/scratch/vr-blind/work/bindings/<subsystem>.json`, in the format of
`BINDINGS.md`. The real interfaces are:

- `engine`: `viewright-dev --engine`. It runs the app's own code without a window. Its `harness_codes` are the codes it
  gives for a wrong request (read `mod.rs`).
- `cli`: `viewright-cli` (`input/src-tauri/cli`), the shipped command-line program.
- `http`: the handlers in `input/functions` & `input/workers`.

Rules:
- Bind every action of `current` & `pending` cases that one of these can really do, with every observed field you can.
  The binding says where the answer is, never what it should be. If the product's answer seems to differ from the
  contract, bind it all the same: the test must show the difference.
- Set up what a case needs by ordinary product calls (grants, for example), as a person's action would.
- Otherwise write a `constraint` with the exact technical reason & the missing call or field. For anything that needs the
  app's window use this prefix: `window: ` & what must be seen. Driving the window is on hold by the owner (2 January
  2027, RightKit #4058), so do not look for a way round it.
- Where an action works for some cases only, give the others a `constraint` of their own in `cases`.
- Where a case names a file that is only described (a scanned PDF, say) & you can make it with `given` alone, you cannot
  add it: write a `constraint` that names the missing sample file.
- Look twice at each path: a wrong place can pass `exists` = `false`, & a call that does nothing can pass `unchanged`.
- A Windows path answer may be written differently from the path sent. Use the shape transforms, never an expected value.

Generators or checks in Python may be refused by a hook; then write the JSON with the Write tool & leave the checking to
the lead. Answer with: cases bound & constrained per file, the distinct constraint reasons, & anything a lead must
check. Under 250 words.
