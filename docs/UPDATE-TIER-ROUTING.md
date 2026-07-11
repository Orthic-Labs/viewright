# Update tier routing — RightApps integration note

This is the note to hand to whoever maintains `rightapps-api` (Adrian runs it; this is what the
RightApps admin needs to do).

## What changed

ViewRight 0.1.10 introduces a tier field on update manifests so a single product can ship two
co-existing update streams backed by one Rust updater + one minisign key:

- `tier: "patch"` — open manifest at `https://viewright.cc/releases/patches.json`. Free
  users can fetch + install.
- `tier: "update"` — gated manifest at `https://viewright.cc/releases/latest.json`. Existing
  behavior, license-gated via RightApps.

The webview polls both endpoints in declared order; both rounds of `tauri-plugin-updater` go
through the same signed-download / relaunch path so every user gets an in-app update.

## What RightApps needs to add

### New endpoint

```
POST /v1/admin/apps/patches
```

Body shape mirrors the existing `/v1/admin/apps/releases` payload exactly:

```json
{
  "appKey": "viewright",
  "version": "0.1.11",
  "channel": "stable",
  "platform": null,
  "manifest": {
    "version": "0.1.11",
    "tier": "patch",
    "notes": "Security: <short blurb>",
    "pub_date": "2026-07-12T01:27:07Z",
    "platforms": {
      "darwin-aarch64":  { "signature": "<minisign>", "url": "..." },
      "darwin-x86_64":   { "signature": "<minisign>", "url": "..." },
      "linux-x86_64":     { "signature": "<minisign>", "url": "..." },
      "windows-x86_64":  { "signature": "<minisign>", "url": "..." }
    }
  },
  "artifacts": [
    { "artifactKey": "windows-x86_64",  "path": "viewright/updates/windows/0.1.11/<file>",  "sha256": "...", "sizeBytes": 8036992 }
  ]
}
```

The handler mints `viewright.cc/releases/patches.json` on the CDN. **No `Authorization`
header check** — this endpoint is public. Free users and Pro users both fetch the same JSON.

The existing `/v1/admin/apps/releases` stays untouched: same payload, same license check, same
`latest.json` output. The single change is the additional `tier` field on its `manifest`.

### Manifest schema diff (both endpoints)

```diff
  "manifest": {
    "version": "<semver>",
+   "tier": "patch" | "update",
    "notes": "<string>",
    "pub_date": "<RFC3339>",
    "platforms": { ... }
  }
```

`tauri-plugin-updater` (Rust) ignores unknown manifest fields, so the `tier` rides along without
breaking signature verification. The webview reads it (see `src/state/updateLicense.ts:fetchManifestTier`)
to label the toast + Settings panel.

### Auth model

| Endpoint | Manifest | Auth |
|---|---|---|
| `/v1/admin/apps/patches` | `patches.json` | **None** — open to all |
| `/v1/admin/apps/releases` | `latest.json` | `Authorization: Bearer <activationToken>` from webview |

RightApps license tiering is implicit in the existing endpoint split — free users get 401 from
the gated endpoint and 200 from the open one; Pro users get 200 from both. No new auth logic on
the webview side.

### Operational notes

- The webview's `checkForBackgroundUpdate` already handles 401 → "license-required" state. Patch
  tier is intentionally orthogonal — a free user on 0.1.10 who restarts sees a patch toast
  even though their Pro stream is 401.
- Both manifests are served from the same CDN with the same minisign verification. There's no
  key-management difference between the two streams; only the gating at the manifest endpoint.
- If a release is published as both `tier=patch` AND a parallel `tier=update` entry exists at a
  higher version (typically a security patch from a previous minor + the current paid release),
  the webview naturally shows the higher version regardless of tier — semver wins. The tier label
  tells the user whether this is a free fix or a paid upgrade.

## What the app-side shipping looks like

`scripts/publish-r2-release.mjs` already routes `--tier=patch` to skip the existing
`/v1/admin/apps/releases` registration and currently logs a TODO. Once the patches endpoint
exists, swap the `console.warn` line in that script for the real POST (mirror the existing
`registerRelease` body construction).

Per-app wiring is one-line: `endpoints: ['.../releases/patches.json', '.../releases/latest.json']`
in each app's `tauri.conf.json -> plugins.updater` (patches first). All other code paths are
identical across Right Suite apps — see `docs/RIGHT-SUITE-UPDATE-TIER-ROUTING.md` for the
cross-port.

## Test recipe

```bash
# 1. Wire patches endpoint + URL (admin tooling).
# 2. Build a 0.1.11 patch artifact.
pnpm package:win
VR_RELEASE_TIER=patch pnpm publish:r2 --register
# 3. On a fresh install of 0.1.10 (free), launch the app — toast should read
#    "ViewRight 0.1.11 patch is ready. Open Settings > Updates to install."
# 4. Settings → Updates → see tier="patch" next to the available update.
# 5. Click Install & relaunch — Tauri's signed updater downloads and applies.
```

Repeat with `tier=update` and confirm Pro users see the same toast shape with `update`
in the label.

## Cross-app scope

This applies uniformly to ViewRight (Windows + Mac), MailRight, ScrapeRight, HeardRight, and any
future Right Suite app. All apps already share the same `tauri-plugin-updater` plumbing; only
the `endpoints` array and the `pnpm publish:r2` script need per-repo changes. The RightApps
integration is shared (`rightapps-api`), so the patches endpoint is a one-time wire on the
server side.
