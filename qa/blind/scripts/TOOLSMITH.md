# Brief for the toolsmith (blind)

The isolation rules of `AUTHOR.md` bind you. `FORMAT.md` is the input format; do not change it. Other authors are writing
`work/product/*.md` now; do not edit their files. Build against made-up product files in `work/tmp`.

The owner's words: "Compile the structured architecture into machine-readable contracts using a deterministic script.
Generate twice and compare hashes. ... Generate pending contracts separately from current ones." & "Deterministically
generate executable Go tests that observe the actual product through its real interfaces. Positive, negative and boundary
cases must trace to their specific contract IDs and independent expected outcomes. Do not reimplement production logic in
the tests, create artificial production APIs merely to expose internals, or change the expected outcome to match current
code. If a real interface cannot express a check, give the exact technical constraint and affected contract. Do not
manufacture a pass. Generate twice and hash the suite." The central rule: the contract defines the test; executing the
test judges the code.

Write in `D:/scratch/vr-blind/work/tools/`, Python 3 standard library only:

1. `compile.py PRODUCT_DIR OUT_DIR`: reads all subsystem files; validates the format strictly (all errors at once, with
   file & id); `current` needs a non-code source; a source path & line must exist in `D:/scratch/vr-blind/input`; no
   duplicate ids. Writes `current.json`, `pending.json`, `unresolved.json` (disputed & unknown, with the question),
   `actions.json` in OUT_DIR, & the index `PRODUCT.md` beside PRODUCT_DIR (each subsystem, requirement id, title, state,
   with links). Stable order, LF, no times, no machine paths.
2. `generate.py CONTRACTS BINDINGS OUT_DIR`: writes the Go package. A binding file (one JSON per subsystem, written in a
   later step, once the real interface is shown) maps a product action to real calls & product fields to places in the
   answer. It can never hold an expected value: refuse one that tries. Design the format & document it in `BINDINGS.md`.
   It must handle: a program that reads one JSON request a line on stdin, `{"call":"name","args":{}}`, prints one JSON
   reply a line, `{"ok":...}` or `{"err":{"code","message"}}`, & stays alive across the steps of a case; a command-line
   program (argv, exit code, stdout, stderr, stdout as JSON); a JavaScript or TypeScript HTTP handler run with node.
   Several calls for one action, results of earlier calls or steps, transforms of shape only (base64, hex, JSON pointer,
   a path joined to the case's folder, count, exists), file state on disk. The binding of an action or of one case may
   say `constraint` instead: the exact technical reason. A case whose action or observed field is unbound is listed in
   `OUT_DIR/unbound.json` with its contract id: never a pass, never a silent skip.
3. The Go output: one package, standard library only, one test function per contract id with a subtest per case, so the
   contract & case ids read from the name; one runtime file (case folder from `t.TempDir`, process start & stop, time
   limits, comparisons). A failure prints contract id, source path:line, expected & observed. Programs come from
   `BLIND_ENGINE`, `BLIND_CLI`, `BLIND_NODE`, `BLIND_INPUT` (product source root for the HTTP handler); a missing one is a
   failure, not a skip. Each case writes one JSON line `{contract, case, kind, expected, observed, result}` to the file
   `BLIND_EVIDENCE` names. A case for another platform is `not-run` there. On Windows a process must end before its
   folder is removed. Output is gofmt-clean (`gofmt -l` is fine; no `go build`, no `go test`).
4. `check.py`: runs compile & generate twice into separate folders & compares the SHA-256 of every output.

Test the scripts on the made-up product, with negative inputs: bad op, duplicate id, missing source, a binding with an
expected value, `current` with only a code source. Do not look for the real interface. Answer with what exists, how to
run it, the binding format in brief & what you checked. Under 300 words.
