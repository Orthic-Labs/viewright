# ViewRight update routing

How ViewRight updates are published. The studio-wide runbook is `docs/RIGHT-SUITE-RELEASE-PIPELINE.md` in the workspace repository. Where it differs from this page, `AGENTS.md` comes first, then `docs/contracts/build-release-update.md`, then this page.

## Update feed

Public builds today (public update feed, 23 December 2026): macOS 0.1.123 and Windows 0.1.48. Source is 0.1.167 and unpublished.

The Tauri updater reads the Right Suite API manifest. The URL is built from `RIGHT_SUITE_API_ORIGIN` and `RIGHT_SUITE_UPDATER_MANIFEST_PATH` in `rightkit/packages/app-update/src/suite-api.generated.ts:4-7`:

```text
https://api.orthiclabs.com/v1/apps/viewright/releases/latest.json?platform={{target}}
```

`src-tauri/tauri.conf.json` holds only the updater `pubkey` and `installMode` (`:41-45`); it has no endpoint. The native host sets the platform filter (`src-tauri/src/license_host.rs:85-100`).

`@rightkit/app-update` classifies the exact signed manifest returned by Tauri:

- `patch`: public/free repair; artifact download needs no license credential.
- `update`: Pro-gated feature release; artifact installation requires a current signed Pro entitlement.

## Locked contract

- `patch` is a free repair release through the public installer lane. It replaces the current public installer for new downloads and may publish a signed public in-app payload for existing Free and Pro installs. It registers through `/v1/admin/apps/patches` and never uses the private `updates/` namespace.
- `update` alone means a Pro-gated feature/material release. It publishes only the private signed updater payload, registers through `/v1/admin/apps/releases`, leaves the public installer unchanged, and shows Free users a Pro upgrade nudge.
- In-app delivery does not turn a patch into an `update`.
- Per app there are at most four current R2 objects: zero or one installer and zero or one updater payload per OS. Stable `current` keys replace in place, and separate `.sig` uploads are forbidden. C23 (#386, 2026-10-25) supersedes the former ban on versioned accumulation: installer entries carry a `versionedKey` once the generator ships. `right-release.config.mjs` has none yet, so installer keys are the stable `current` keys (`right-release.config.mjs`, `:234-240`).
- macOS R2 artifacts are Developer-ID signed, notarized, and stapled. Windows R2 artifacts are Authenticode signed. Local test artifacts never upload.

Not checked in this repository: the `/v1/admin/apps/patches` endpoint, and whether the updater payload keys under `viewright/updates/` (`right-release.config.mjs`) meet the "private `updates/` namespace" rule for `update` and the public rule for `patch`. Both tiers currently use the same updater key.

## Publication route

Adrian asks for each release by name. The app is then built, packaged and published on the Mac or the Dell. CI runs for an app only when Adrian asks for it (`AGENTS.md`, Builds and release).

Build and check commands, from `package.json` and `AGENTS.md`:

```text
pnpm exec right-release doctor --platform win
pnpm package          # right-release package --platform win
pnpm package:mac      # right-release package --platform mac
```

Publish, only with the tier set explicitly:

```text
macOS:
RIGHT_RELEASE_TIER=patch pnpm exec right-release publish-update --config right-release.config.mjs --platform mac
RIGHT_RELEASE_TIER=update pnpm exec right-release publish-update --config right-release.config.mjs --platform mac

Windows PowerShell:
$env:RIGHT_RELEASE_TIER='patch' # use 'update' for a Pro-gated feature release
pnpm exec right-release publish-update --config right-release.config.mjs --platform win
```

- `distribution.provider` is `"r2-rightapps"` (`right-release.config.mjs`), which makes GitHub upload fail closed.
- Commands resolve the exact pinned `@rightkit/release` devDependency (`package.json`, `0.6.120-rc.32`).
- Before mutation, run `publish-update --dry-run`. Its output must name the stable R2 `current` objects and the correct RightApps endpoint.
- Before real publication, hash the configured installer and updater paths and require an exact match with the requested seal.
- After publication, re-download the stable R2 objects and verify SHA-256, plus the live RightApps version, tier, platforms, URLs and updater signatures. Filename or path existence is insufficient. If the check fails, nothing shipped.
- The R2 current-object limit is maximum-one, not mandatory-one. Installer-only is valid. A patch updater payload is optional; when present it remains public and free. A paid update does not move the public installer.

Forbidden: `right-release upload`, GitHub Releases, Git-origin inference, direct-R2 publish scripts, app-local upload scripts, sibling RightKit paths, tierless release commands, hosted CI, direct S3 credentials, and `RIGHTAPPS_ADMIN_TOKEN`. Wrangler uses `CLOUDFLARE_API_TOKEN`. RightApps registration uses the durable `RIGHTAPPS_RELEASE_TOKEN`, loaded by RightKit from secure machine storage. Neither secret is stored in this repository.
