# RightKit ownership source import

> Now in use: the crate moved to `src-tauri/document-workspace` and ViewRight builds from it. The text below is the record of the import (#417).

This draft preserves the exact current source of 1 reviewed ViewRight crates (60 tracked files) from [`bogusyogi/rightkit@68454ca1e3ec`](https://github.com/bogusyogi/rightkit/tree/68454ca1e3ec2355a1d68340f8d9daab83cb8d5a). All source, tests, assets, manifests and existing license notices match the source Git blobs. No source history is transplanted.

## Imported packages

- `rightkit-document-workspace` version `0.5.3` from `crates/rightkit-document-workspace`.

## Integration hold

The source is intentionally not registered in product workspaces or wired into consumers. Do not merge, install, release, publish, run migration, execute the imported services, or remove existing RightKit packages from this draft. Stage 0 Gate/CI completion and exact product compatibility, independent review, and qualification are required before integration. Existing published packages and current runtime behavior must remain available until replacement parity and rollback are established.

External source-relative crate references remain unchanged in the snapshot. Resolve them through the approved owner boundary and exact published artifacts, retain feature/target constraints, and regenerate product lock files only during authorized integration. No conditional package was imported.

## Existing external path dependency source versions

These versions describe the frozen RightKit workspace, not verification that corresponding registry artifacts are published or compatible with the eventual product integration.

- `rightkit-agent-tools` — `0.5.5`
- `rightkit-app-settings` — `0.4.9`
- `rightkit-child-process` — `0.5.26`
- `rightkit-crypto` — `0.1.4`
- `rightkit-daemon` — `0.9.19`
- `rightkit-db` — `0.5.16`
- `rightkit-docs` — `0.1.13`
- `rightkit-file-watch` — `0.4.8`
- `rightkit-fs` — `0.5.10`
- `rightkit-http` — `0.4.5`
- `rightkit-logs` — `0.4.12`
- `rightkit-ocr` — `0.3.2`
- `rightkit-pdf` — `0.5.0`
- `rightkit-roots` — `0.3.7`
- `rightkit-tauri-shell` — `0.10.14`

Qualification status: **not run**. Exact source preservation is not compile, native, runtime, or performance evidence. CI is intentionally not initiated while Stage 0 work is held; required checks are not waived.
