# ViewRight update routing

ViewRight follows the locked Right Suite contract in `docs/RIGHT-SUITE-UPDATE-TIER-ROUTING.md` and the studio runbook at `D:/Claude/docs/RIGHT-SUITE-RELEASE-PIPELINE.md`.

The Tauri updater reads the unified RightApps manifest endpoint configured in `src-tauri/tauri.conf.json`:

```text
https://api.orthiclabs.com/v1/apps/viewright/releases/latest.json?platform={{target}}
```

`@rightkit/app-update` classifies the exact signed manifest returned by Tauri:

- `patch`: public/free repair; artifact download needs no license credential.
- `update`: Pro-gated feature release; artifact installation requires a current signed Pro entitlement.

Publication is owned only by exact installed `@rightkit/release` package. `right-release.config.mjs` must declare `distribution.provider: "r2-rightapps"`, making GitHub upload fail closed. Build with `release:build:<os>`, then publish through configured `right-release publish-update` target with explicit `RIGHT_RELEASE_TIER=patch|update`. Never use `right-release upload`: that command targets GitHub Releases and is not a ViewRight publisher. Never infer destination from Git origin, call Wrangler/RightApps directly, use any legacy direct-R2 publish script, or call sibling RightKit source.

Before mutation, run `publish-update --dry-run`; it must show stable R2 `current` keys plus correct RightApps endpoint. Hash configured installer/updater paths and require exact match with requested seal. After mutation, re-download stable R2 objects and verify SHA-256 plus live RightApps version, tier, platforms, URLs, and updater signatures. Filename or path existence is insufficient.

The R2 current-object limit is maximum-one, not mandatory-one. Installer-only is valid. A patch updater payload is optional; when present it remains public and free. A paid update does not move the public installer.
