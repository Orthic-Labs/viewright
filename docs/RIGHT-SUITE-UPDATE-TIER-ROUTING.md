# Right Suite release-tier routing

The studio source of truth is `D:/Claude/docs/RIGHT-SUITE-RELEASE-PIPELINE.md`. This tracked copy is a short app-local guard, not an alternative design.

## Locked contract

- `patch` is a free repair release through the public installer lane. It replaces the current public installer for new downloads and may publish a signed public in-app payload for existing Free and Pro installs. It registers through `/v1/admin/apps/patches` and never uses the private `updates/` namespace.
- `update` alone means a Pro-gated feature/material release. It publishes only the private signed updater payload, registers through `/v1/admin/apps/releases`, leaves the public installer unchanged, and shows Free users a Pro upgrade nudge.
- In-app delivery does not turn a patch into an `update`.
- Per app there are at most four current R2 objects: zero or one installer and zero or one updater payload per OS. Stable keys replace in place; versioned accumulation and separate `.sig` uploads are forbidden.
- macOS R2 artifacts are Developer-ID signed, notarized, and stapled. Windows R2 artifacts are Authenticode signed. Local test artifacts never upload.

## Only supported commands

```text
pnpm release:doctor
pnpm release:patch:win
pnpm publish:patch:win
pnpm release:update:win
pnpm publish:update:win
pnpm release:patch:mac
pnpm publish:patch:mac
pnpm release:update:mac
pnpm publish:update:mac
```

All commands resolve the exact published `@rightkit/release` dependency. Direct `publish:r2`, app-local upload scripts, sibling RightKit paths, tierless release commands, hosted CI, direct S3 credentials, and `RIGHTAPPS_ADMIN_TOKEN` are forbidden.

Wrangler uses `CLOUDFLARE_API_TOKEN`. RightApps registration uses the durable `RIGHTAPPS_RELEASE_TOKEN` loaded by RightKit from secure machine storage.
