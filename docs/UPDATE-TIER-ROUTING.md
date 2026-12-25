# ViewRight updates

ViewRight is free: every release is for everyone and no update request needs a key (25 December 2026).

## What the server must answer

Installed older versions (Windows 0.1.48, macOS 0.1.123) ask `api.spoares.com`; newer builds ask `api.orthiclabs.com`. Both already answer without `Authorization` (read on 25 December 2026). Nothing on the server changes before the release. For the first free version, and every one after it:

- `GET /v1/apps/viewright/releases/latest.json?platform=<target>` without `Authorization`: 200, the manifest of the newest version, `"tier": "patch"`, with an artifact URL that downloads without a credential and a signature by the updater key the installed versions pin (unchanged since 0.1.48).
- The same request with an `Authorization` header from an older install: the same manifest. Its licence does not matter.
- `GET /v1/apps/viewright/releases/status.json?platform=<os>`: `patchVersion` is the newest version and `updateVersion` is null.
- The public installer is moved to that version (older installs fall back to it when the in-app update fails).

That is what publishing as a `patch` does. Never publish ViewRight as `update`: an older install without a key would see "license required" and never get the version.

Not covered: an install that still asks `viewright.cc/releases/latest.json` (builds from June and July 2026) gets 204 when it sends no `Authorization` (`functions/releases/latest.json.ts`, rules in `@rightkit/waitlist-worker/update-feed`). It has to download the new installer itself, or that route has to answer such a request before the release.

Intel Macs get `darwin-x86_64` from the same feed, so a macOS release needs an Intel build as well as the Apple silicon one.

## Publication route

Adrian asks for each release by name. The app is then built, packaged and published on the Mac or the Dell.

```text
pnpm exec right-release doctor --platform win
pnpm package          # right-release package --platform win
pnpm package:mac      # right-release package --platform mac

macOS:
RIGHT_RELEASE_TIER=patch pnpm exec right-release publish-update --config right-release.config.mjs --platform mac
Windows PowerShell:
$env:RIGHT_RELEASE_TIER='patch'
pnpm exec right-release publish-update --config right-release.config.mjs --platform win
```

- `distribution.provider` is `"r2-rightapps"` (`right-release.config.mjs`), which makes GitHub upload fail closed.
- Before mutation, run `publish-update --dry-run`. Its output must name the stable R2 `current` objects and the correct RightApps endpoint.
- Before real publication, hash the configured installer and updater paths and require an exact match with the requested seal.
- After publication, re-download the stable R2 objects and verify SHA-256, plus the live version, tier, platforms, URLs and updater signatures.
- macOS artifacts are Developer-ID signed, notarized and stapled. Windows artifacts are Authenticode signed. Local test artifacts never upload.
- Forbidden: `right-release upload`, GitHub Releases, Git-origin inference, direct-R2 publish scripts and app-local upload scripts.
