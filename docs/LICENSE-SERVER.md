# ViewRight License And Update Authority

Updated: 2026-12-23

Production licensing is owned by RightApps, deployed on the Hetzner box. ViewRight keeps the desktop app
free with all features; a paid key unlocks lifetime access to the signed update stream.

Public feed (read 23 December 2026): customers have macOS 0.1.123 and Windows 0.1.48. Source is 0.1.167 (`package.json`) and is not published.

## Production Authority

| Surface | Authority |
|---|---|
| Checkout | `https://store.viewright.cc/checkout?sku=...` |
| License activation | `https://viewright.cc/v1/licenses/activate` |
| App updater manifest | `https://api.orthiclabs.com/v1/apps/viewright/releases/latest.json?platform={{target}}` (the feed is built by the shell from the Right Suite API contract; `tauri.conf.json` carries only the updater public key); `https://viewright.cc/releases/latest.json` is the legacy proxy |
| Release status | `https://api.orthiclabs.com/v1/apps/viewright/releases/status.json?platform=...` read by the shell update host (`rightkit_update_release_status`; the host and path come from the Right Suite API contract) |
| Commerce/admin API | `https://api.orthiclabs.com` |
| Public installers | R2 bucket `rightapps-downloads` |
| Private updater artifacts | R2 bucket `rightapps-updates` |

Marketing site hosting: Qwik SSR in the RightSites repo (`rightsites/viewright`), served by PM2 (`viewright-site`, port 4212).
Cloudflare provides DNS/proxy/CDN in front of Hetzner — NOT Cloudflare Pages site hosting (removed).
Licensing: unified RightApps API on Hetzner, plus the shared license-gate Worker in the rightapps repo.

The `functions/` directory contains standalone Cloudflare Worker functions (not Pages site hosting).
The per-app license Workers (`functions/api/licenses/`) have been removed from this repo — licensing
authority is now fully unified on the RightApps API on Hetzner.

Remaining Workers (legacy; decommission candidates after old installs age out):
- `functions/releases/latest.json.ts` — thin proxy called by the Tauri updater at `viewright.cc/releases/latest.json`
- `functions/api/checkout/intent.ts` — RETIRED; 303 redirect to `https://store.viewright.cc/checkout` (no payment intents); remove once legacy traffic is zero
- `functions/_lib/` — shared CORS helper for the above

Do not add new license authority to `functions/`.

## License Model

A `VR-...` purchase key is exchanged for an activation token. The app stores that token in the OS
keyring and sends it as `Authorization: Bearer <token>` when checking the paid update manifest.

The installed app keeps working without a token. The token only gates the maintained update channel.

Current locked pricing:

| Tier | Standard | Founder | Devices |
|---|---:|---:|---:|
| Personal | $39 one-time | $29 | 3 |
| Household | $59 one-time | $39 | 5 |

## Manual License Minting

The helper is `packages/license/scripts/mint-license.mjs` in RightKit (`@rightkit/license`, awaiting
publication). It calls the RightApps admin API. Its required flags are `--product` (use `viewright`),
`--server` (the API origin) and `--tiers` (the tier JSON). `--store` sets the store slug and defaults to
`rightapps`. The admin token is read from `RIGHTAPPS_ADMIN_TOKEN` and is never printed. `--dry-run` prints the
payload without writing. The script posts to `POST /v1/admin/licenses`. Omit update duration flags for
lifetime update access. The script header lists the remaining flags.

## R2 Artifact Lanes

| Lane | Bucket | Use | URL shape |
|---|---|---|---|
| Public installers | `rightapps-downloads` | Site-linked Windows/Mac installers | `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/<path>` |
| Private updates | `rightapps-updates` | Tauri updater bundles only | RightApps-gated download URLs |

ViewRight release paths:

| Artifact | Bucket | Path |
|---|---|---|
| Mac installer | `rightapps-downloads` | `viewright/installers/mac/current/<installer>` |
| Windows installer | `rightapps-downloads` | `viewright/installers/windows/current/<installer>` |
| Mac Pro updater bundle | `rightapps-updates` | `viewright/updates/mac/current/<bundle>` |
| Windows Pro updater bundle | `rightapps-updates` | `viewright/updates/windows/current/<bundle>` |

Build and publish only through the exact pinned `@rightkit/release` package (`package.json`). Publication
follows `docs/UPDATE-TIER-ROUTING.md` (Adrian asks for each release by name):

```powershell
pnpm exec right-release doctor --platform win
pnpm package
$env:RIGHT_RELEASE_TIER='patch'
pnpm exec right-release publish-update --config right-release.config.mjs --platform win
```

Use `RIGHT_RELEASE_TIER=update` for a Pro-gated feature release. On macOS, set the same variable for
`--platform mac`. `patch` is the public/free repair lane: it replaces the
current public installer and may register one free public in-app patch payload. `update` is the
Pro feature lane: it replaces only the private current updater payload and never moves the public
installer. Each app/OS has at most one installer object and one updater payload; replace only.

Wrangler uses `CLOUDFLARE_API_TOKEN`; manifest registration uses the durable
`RIGHTAPPS_RELEASE_TOKEN` resolved by Right Release. Never use direct S3 credentials,
`RIGHTAPPS_ADMIN_TOKEN`, direct Wrangler calls, versioned R2 folders, or standalone `.sig` uploads
for release publication. Mac R2 artifacts must be Developer-ID signed, notarized, and stapled.

## Publishing A Paid Release

1. Run `pnpm exec right-release doctor --platform <win|mac>`.
2. Build/sign/harden/seal without upload through `pnpm package` (win) or `pnpm package:mac`.
3. Set `RIGHT_RELEASE_TIER=update`, verify configured inputs match seal, then run configured
   `right-release publish-update` command for R2 replacement and RightApps registration.
4. Smoke the updater manifest at `https://api.orthiclabs.com/v1/apps/viewright/releases/latest.json?platform=<target>` (and the legacy `https://viewright.cc/releases/latest.json`):
   - no auth should return `204` or the public/free behavior expected for that release
   - an invalid bearer should return `401`
   - a valid paid activation token should return the signed manifest when a paid release exists

Do not put private R2 object URLs directly in public copy. Use RightApps-gated URLs for updater delivery.

## Checkout Flow

```text
viewright.cc/pricing/
  -> store.viewright.cc/checkout?sku=VR-PERSONAL or VR-HOUSEHOLD
  -> RightApps order/payment intent
  -> Stripe payment
  -> RightApps webhook
  -> license key issued and emailed
  -> buyer enters key in ViewRight Settings > Updates
```

The `/checkout/` route on `viewright.cc` exists only as a redirect-preserving compatibility URL.
