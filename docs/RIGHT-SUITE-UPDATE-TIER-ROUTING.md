# Right Suite — update tier routing

Shared cross-app handoff doc. Each Right Suite app should mirror this file into its own
`docs/RIGHT-SUITE-UPDATE-TIER-ROUTING.md` so the Mac agent and any other Right Suite repo's
build/release tooling can read it from a tracked path. The studio-level canonical copy is
at `D:/Claude/docs/RIGHT-SUITE-UPDATE-TIER-ROUTING.md`. Application-specific notes
(this app's `tauri.conf.json` keys, webview code paths, endpoint hostnames) live in each
app's `docs/UPDATE-TIER-ROUTING.md`.

## What this is

`tauri-plugin-updater` accepts multiple endpoints. We declare two:

| Endpoint | Manifest file | Auth | What ships here |
|---|---|---|---|
| `/releases/patches.json` | Open (no auth) | Any user can fetch | Security patches, any tier = `patch`. Free users see these. |
| `/releases/latest.json` | License-gated | Free = 401, Pro = 200 | Paid updates, tier = `update`. Existing gated manifest, unchanged contract. |

A single product gets both streams from one Rust updater, one minisign key, one signing pipeline.
The webview polls the open endpoint first, then the gated one, and labels the toast / Settings
panel by `manifest.tier`.

Existing rightapps-api endpoints stay exactly as they are. The only change on the server side is
adding `POST /v1/admin/apps/patches` that mints `patches.json` without auth. See
`D:/Claude/viewright/docs/UPDATE-TIER-ROUTING.md` for the exact payload and operational notes.

## Per-app changes (every Right Suite app)

1. **`tauri.conf.json`** — `plugins.updater.endpoints` becomes:
   ```json
   "endpoints": [
     "https://viewright.cc/releases/patches.json",
     "https://viewright.cc/releases/latest.json"
   ]
   ```
   (Substitute the correct brand host for each app — `mailright.cc/...`, `scraperight.cc/...`,
   `heardright.app/...`, etc.)

2. **`scripts/publish-r2-release.mjs`** — accept `--tier=patch|update` (default `update`).
   For `patch`, skip the existing RightApps release registration. The script in the shared
   `tools/right-release/` is the source of truth — extend it once there, all Right Suite apps
   benefit.

3. **Webview tier label** — extend the existing `checkForBackgroundUpdate` to read tier from
   a parallel manifest fetch (Tauri's Rust ignores unknown fields; the webview does its own
   roundtrip). Toast + Settings → Updates panel show `patch` vs `update` from the manifest's
   `tier` field.

4. **Settings → Updates UI** — append the tier label next to the available version in the
   panel. Existing `install & relaunch` button works as-is since both tiers go through the
   same `tauri-plugin-updater` download path.

5. **`pnpm verify:install:release`** guard — already covers NSIS signature + size + sha256 on
   the artifact. No new assertions needed for tier routing (the manifest endpoint is server-
   side; the client only consumes JSON).

The Rust binary does **not** change for any Right Suite app. Tauri already supports multiple
endpoints in `tauri-plugin-updater`; the change is entirely webview + build-tooling + JSON.

## Mac

The Mac DMG flow (`scripts/build-mac-notarized.sh`) signs the same updater blob. The tier
routing applies uniformly — `tauri.conf.json:endpoints` is platform-agnostic, so the patched
`ViewRight.app/Contents/Info.plist` updater config will poll the same two URLs. When you run
`pnpm build:mac`, the notarized `ViewRight_<version>_universal.dmg` carries the dual-endpoint
config. The same installer → uploaded to R2 → registered via RightApps → same dual-endpoint
auto-update.

For VoiceRight / MailRight Mac / etc., the same logic — `tauri.conf.json` is the only file
that carries platform-specific updater config; all other tier routing is shared code.

## Rollout sequence (per app)

1. **Apply tier routing to the app repo** (steps 1–4 above). Land the change in `main`.
   Build the new binary.
2. **RightApps wires `POST /v1/admin/apps/patches`** — server-side change in `rightapps-api`
   (one endpoint, one route handler, shared key).
3. **First dual-endpoint release** — publish a `tier=update` (gated path) on RightApps.
   Pro users get the auto-update from `latest.json` as before. Free users don't see this one
   yet — that's expected.
4. **First patch-tier test** — publish a `tier=patch` (open path). Free users see a new toast
   in their installed build once the binary with dual-endpoint config reaches them.

For all Right Suite apps at once, the shared `tools/right-release/` change in step 2 is
applied once and shared by every repo.

## Cross-app checklist

| App | tauri.conf.json endpoints | publish-r2 --tier | webview tier label | RightApps POST patches route |
|---|---|---|---|---|
| ViewRight | ✅ 2026-07-12 | ✅ 2026-07-12 | ✅ 2026-07-12 | ⏳ |
| MailRight | ⏳ | ⏳ | ⏳ | ⏳ (shared) |
| ScrapeRight | ⏳ | ⏳ | ⏳ | ⏳ (shared) |
| HeardRight | ⏳ | ⏳ | ⏳ | ⏳ (shared) |
| CodeRight | ⏳ | ⏳ | ⏳ | ⏳ (shared) |

Mark rows ✅ as each app picks up the change. ViewRight is the template / reference
implementation; the others should mirror the file shape (`endpoints` array, `--tier` flag,
tier-label surface) once RightApps patches route is live.

## Risk assessment

**Low.** The change is additive: the new endpoint is optional in the JS client, the new manifest
field is optional (Tauri's Rust ignores unknowns), the gated manifest contract is unchanged. A
rolling deploy from non-tier-aware binaries to tier-aware binaries works because:

- Existing installs keep polling their known endpoint (`latest.json`).
- Updated installs start polling both endpoints.
- The gated endpoint still serves existing Pro releases unchanged.
- A new `tier=patch` entry only appears in the open endpoint, which only newer clients query.

There's no migration step and no breaking change. The Tier field is a hint, not a contract;
fallback ("update") preserves today's behavior when the field is missing.
