# ViewRight update routing

ViewRight follows the locked Right Suite contract in `docs/RIGHT-SUITE-UPDATE-TIER-ROUTING.md` and the studio runbook at `D:/Claude/docs/RIGHT-SUITE-RELEASE-PIPELINE.md`.

The Tauri updater reads the unified RightApps manifest endpoint configured in `src-tauri/tauri.conf.json`:

```text
https://api.spoares.com/v1/apps/viewright/releases/latest.json?platform={{target}}
```

`@rightkit/updates` classifies the exact signed manifest returned by Tauri:

- `patch`: public/free repair; artifact download needs no license credential.
- `update`: Pro-gated feature release; artifact installation requires a current signed Pro entitlement.

Publication is owned only by the exact installed `@rightkit/release` package. Build with `release:build:<os>` and upload the sealed result with `release:upload:patch|update:<os>`; never call Wrangler, RightApps registration, a legacy `publish-r2` script, or a sibling source file directly.

The R2 current-object limit is maximum-one, not mandatory-one. Installer-only is valid. A patch updater payload is optional; when present it remains public and free. A paid update does not move the public installer.
