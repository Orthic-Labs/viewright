# ViewRight License And Update Authority

Updated: 2026-06-28

Production licensing is owned by RightApps, deployed on the Hetzner box. ViewRight keeps the desktop app
free with all features; a paid key unlocks lifetime access to the signed update stream.

## Production Authority

| Surface | Authority |
|---|---|
| Checkout | `https://store.viewright.cc/checkout?sku=...` |
| License activation | `https://viewright.cc/v1/licenses/activate` |
| App updater manifest | `https://viewright.cc/releases/latest.json` |
| Commerce/admin API | `https://api.spoares.com` |
| Public installers | R2 bucket `rightapps-downloads` |
| Private updater artifacts | R2 bucket `rightapps-updates` |

Marketing site hosting: Qwik SSR deployed to Hetzner (`~/sites/viewright/qwik`), served by PM2.
Cloudflare provides DNS/proxy/CDN in front of Hetzner — NOT Cloudflare Pages site hosting (removed).
Licensing: unified RightApps API on Hetzner, plus the shared license-gate Worker in the rightapps repo.

The `functions/` directory contains standalone Cloudflare Worker functions (not Pages site hosting).
The per-app license Workers (`functions/api/licenses/`) have been removed from this repo — licensing
authority is now fully unified on the RightApps API on Hetzner.

Remaining Workers (legacy; decommission candidates after old installs age out):
- `functions/releases/latest.json.ts` — thin proxy called by the Tauri updater at `viewright.cc/releases/latest.json`
- `functions/api/checkout/intent.ts` — pre-RightApps checkout-intent proxy (superseded; keep until zero traffic)
- `functions/_lib/` — shared CORS/rate-limit helpers for the above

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

Use the RightApps admin API through the local helper:

```powershell
$env:RIGHTAPPS_ADMIN_TOKEN = [Environment]::GetEnvironmentVariable("RIGHTAPPS_ADMIN_TOKEN", "User")
node scripts/mint-license.mjs --tier personal --email buyer@example.com
node scripts/mint-license.mjs --tier household --email buyer@example.com
node scripts/mint-license.mjs --tier personal --key VR-ABCD-EF12-3456
node scripts/mint-license.mjs --tier personal --dry-run
```

The helper posts to `POST /v1/admin/licenses` with `appKey: "viewright"`, the correct device count and
optional email/custom key. Omit update duration fields for lifetime update access.

## R2 Artifact Lanes

| Lane | Bucket | Use | URL shape |
|---|---|---|---|
| Public installers | `rightapps-downloads` | Site-linked Windows/Mac installers | `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/<path>` |
| Private updates | `rightapps-updates` | Tauri updater bundles only | RightApps-gated download URLs |

ViewRight release paths:

| Artifact | Bucket | Path |
|---|---|---|
| Mac installer | `rightapps-downloads` | `viewright/installers/mac/<version>/ViewRight_<version>_universal.dmg` |
| Windows installer | `rightapps-downloads` | `viewright/installers/windows/<version>/ViewRight_<version>_x64-setup.exe` |
| Mac updater bundle | `rightapps-updates` | `viewright/updates/mac/<version>/<bundle>` |
| Windows updater bundle | `rightapps-updates` | `viewright/updates/windows/<version>/<bundle>` |

Upload with direct S3-compatible R2 credentials:

```powershell
$env:R2_ACCESS_KEY_ID = [Environment]::GetEnvironmentVariable("R2_ACCESS_KEY_ID", "User")
$env:R2_SECRET_ACCESS_KEY = [Environment]::GetEnvironmentVariable("R2_SECRET_ACCESS_KEY", "User")
pnpm publish:r2:dry
pnpm publish:r2
```

Optional env overrides:

```bash
VR_MAC_DMG=src-tauri/target/release/bundle/dmg/ViewRight_<version>_universal.dmg
VR_WINDOWS_EXE=ViewRight_<version>_x64-setup.exe
VR_UPDATE_MAC=/path/to/mac-update-bundle
VR_UPDATE_MAC_SIG=/path/to/mac-update-bundle.sig
VR_UPDATE_WINDOWS=/path/to/windows-update-bundle
VR_UPDATE_WINDOWS_SIG=/path/to/windows-update-bundle.sig
RIGHTAPPS_ADMIN_TOKEN=... pnpm publish:r2 -- --register
```

Mac public installer uploads must still be signed, notarized and stapled. `pnpm publish:r2` validates the
DMG with `xcrun stapler`, mounts it, runs `spctl`, and checks the universal binary before upload.

## Publishing A Paid Release

1. Build signed updater artifacts and `.sig` files.
2. Upload public installers and private updater bundles with `pnpm publish:r2`.
3. Register the release in RightApps with `pnpm publish:r2 -- --register`.
4. Smoke `https://viewright.cc/releases/latest.json`:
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
