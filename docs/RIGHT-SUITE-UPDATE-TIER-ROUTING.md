# Right Suite release-tier routing

The studio source of truth is `D:/Claude/docs/RIGHT-SUITE-RELEASE-PIPELINE.md`. This tracked copy is a short app-local guard, not an alternative design.

## Locked contract

- `patch` is a free repair release through the public installer lane. It replaces the current public installer for new downloads and may publish a signed public in-app payload for existing Free and Pro installs. It registers through `/v1/admin/apps/patches` and never uses the private `updates/` namespace.
- `update` alone means a Pro-gated feature/material release. It publishes only the private signed updater payload, registers through `/v1/admin/apps/releases`, leaves the public installer unchanged, and shows Free users a Pro upgrade nudge.
- In-app delivery does not turn a patch into an `update`.
- Per app there are at most four current R2 objects: zero or one installer and zero or one updater payload per OS. Stable keys replace in place; versioned accumulation and separate `.sig` uploads are forbidden.
- macOS R2 artifacts are Developer-ID signed, notarized, and stapled. Windows R2 artifacts are Authenticode signed. Local test artifacts never upload.

## Only supported publication route

```text
pnpm release:doctor
pnpm release:build:win
pnpm release:build:mac

macOS:
RIGHT_RELEASE_TIER=patch pnpm exec right-release publish-update --config right-release.config.mjs --platform mac
RIGHT_RELEASE_TIER=update pnpm exec right-release publish-update --config right-release.config.mjs --platform mac

Windows PowerShell:
$env:RIGHT_RELEASE_TIER='patch' # use 'update' for a Pro-gated feature release
pnpm exec right-release publish-update --config right-release.config.mjs --platform win
```

Config must declare `distribution.provider: "r2-rightapps"`, making GitHub upload fail closed. Commands resolve exact published `@rightkit/release` dependency. `right-release upload`, GitHub Releases, Git-origin inference, direct-R2 publish scripts, app-local upload scripts, sibling RightKit paths, tierless release commands, hosted CI, direct S3 credentials, and `RIGHTAPPS_ADMIN_TOKEN` are forbidden.

Dry-run output must name stable R2 `current` objects and RightApps patch/release endpoint. Before real publication, configured file hashes must match requested seal. After publication, live R2 bytes and RightApps manifest must match version/tier; otherwise nothing shipped.

Wrangler uses `CLOUDFLARE_API_TOKEN`. RightApps registration uses the durable `RIGHTAPPS_RELEASE_TOKEN` loaded by RightKit from secure machine storage.
