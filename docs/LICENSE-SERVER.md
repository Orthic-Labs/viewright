# ViewRight — License / Update-Access Server

Live as of 2026-06-13. The update-access server is **Cloudflare Pages Functions** co-located with the
marketing site, so it serves the exact URLs the app already calls — no app rebuild needed.

- Activation:  `POST https://viewright.cc/api/licenses/activate`   → [functions/api/licenses/activate.ts](../functions/api/licenses/activate.ts)
- Deactivate:  `POST https://viewright.cc/api/licenses/deactivate` → [functions/api/licenses/deactivate.ts](../functions/api/licenses/deactivate.ts)
- Issue (RightApps→server):  `POST https://viewright.cc/api/licenses/issue` → [functions/api/licenses/issue.ts](../functions/api/licenses/issue.ts)
- Manifest:    `GET  https://viewright.cc/releases/latest.json`    → [functions/releases/latest.json.ts](../functions/releases/latest.json.ts) (also the Tauri updater endpoint in `src-tauri/tauri.conf.json`)

Client side: [src/state/updateLicense.ts](../src/state/updateLicense.ts) + Settings ▸ Updates.

## Model — online activation (not offline blobs)

A license **key** (`VR-XXXX-XXXX-XXXX`) is exchanged at `/activate` for an opaque **activation token**
(`vrt_…`). The app stores the token in the OS keyring and sends it as `Authorization: Bearer <token>` on
update checks. The installed app keeps working forever without a token — the token only unlocks the
**paid update stream**. Enforcement lives entirely server-side; there is no client-side feature gating.

## KV schema (namespace binding `LICENSES`, id `a5e9caf0b946436e9713f4f416226f82`)

| Key | Value |
|---|---|
| `key:<LICENSE_KEY>` | `{ licenseId, tier, seats, updatesUntil, email?, createdAt, revoked, devices[] }` — `updatesUntil: null` = lifetime |
| `token:<TOKEN>` | `{ key, licenseId, deviceId }` — reverse lookup for fast Bearer validation |
| `release:latest` | the signed Tauri updater manifest JSON (set by the release pipeline; absent = no paid release yet → 204) |

`devices[]` entries: `{ deviceId, activationToken, activatedAt, lastVersion }`. Seat limit = `seats`
(personal 2, household 5). Re-activating the same `deviceId` is idempotent (returns the existing token).

## Endpoint behaviour

**`/activate`** always returns HTTP 200 unless the body is malformed (a 404 would be misread by the client
as "server not live"). `status: "active"` is the only success; unknown key / revoked / seat-limit all
return `status: "invalid"` with a human message.

**`/releases/latest.json`** gates the paid stream:
- no `Authorization` → **204** (free build; client falls back to the public GitHub release check)
- Bearer unknown / revoked → **401** (client shows "license required")
- Bearer valid but `updatesUntil` passed → **403** (client shows "license required")
- Bearer valid, no `release:latest` yet → **204**; once a release is published → **200** + manifest

## Minting keys (support / manual sales)

```bash
node scripts/mint-license.mjs --tier personal  --email buyer@x.com                    # 2 devices, lifetime
node scripts/mint-license.mjs --tier household --email buyer@x.com                    # 5 devices, lifetime
node scripts/mint-license.mjs --tier personal  --email buyer@x.com --updates-until 2028-06-13   # capped window
node scripts/mint-license.mjs --tier personal  --dry-run                              # preview only
```

Prints the key to give the buyer. They enter it in Settings ▸ Updates. This remains useful for support,
founder backfills, and manual recovery even when RightApps is the normal purchase path.

## Revoke / inspect

```bash
ACC=03ae77ccd7a07bcbb2dcfde47fa7ba3a NS=a5e9caf0b946436e9713f4f416226f82
# inspect
CLOUDFLARE_ACCOUNT_ID=$ACC npx wrangler@4 kv key get   "key:VR-XXXX-XXXX-XXXX" --namespace-id $NS --remote
# revoke (set revoked:true) — edit the JSON then put it back, or just delete the key:
CLOUDFLARE_ACCOUNT_ID=$ACC npx wrangler@4 kv key delete "key:VR-XXXX-XXXX-XXXX" --namespace-id $NS --remote
```

## R2 artifact lanes

Live buckets:

| Lane | Bucket | Use | URL shape |
|---|---|---|---|
| Public installers | `rightapps-downloads` | Site-linked Windows/Mac installers and public assets such as the Whisper model | `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/<path>` |
| Private updates | `rightapps-updates` | Tauri updater bundles only; never link these from the site | gated by RightApps / updater manifest |

ViewRight uses four release artifacts per shipped version:

| Artifact | R2 lane | Path |
|---|---|---|
| Mac installer | public | `viewright/installers/mac/<version>/ViewRight_<version>_universal.dmg` |
| Windows installer | public | `viewright/installers/windows/<version>/ViewRight_<version>_x64-setup.exe` |
| Mac updater bundle | private | `viewright/updates/mac/<version>/<bundle>` |
| Windows updater bundle | private | `viewright/updates/windows/<version>/<bundle>` |

Publish with this. The script uploads whichever default artifacts exist locally, so Windows-only handoff
after `pnpm build:exe` is fine:

```powershell
$env:CLOUDFLARE_API_TOKEN = [Environment]::GetEnvironmentVariable("CLOUDFLARE_API_TOKEN", "User")
$env:CLOUDFLARE_ACCOUNT_ID = "03ae77ccd7a07bcbb2dcfde47fa7ba3a"
pnpm publish:r2:dry
pnpm publish:r2
```

Useful env overrides:

```bash
VR_MAC_DMG=src-tauri/target/release/bundle/dmg/ViewRight_0.1.3_universal.dmg
VR_WINDOWS_EXE=ViewRight_0.1.0_x64-setup.exe
VR_UPDATE_MAC=/path/to/mac-update-bundle
VR_UPDATE_MAC_SIG=/path/to/mac-update-bundle.sig
VR_UPDATE_WINDOWS=/path/to/windows-update-bundle
VR_UPDATE_WINDOWS_SIG=/path/to/windows-update-bundle.sig
RIGHTAPPS_ADMIN_TOKEN=... pnpm publish:r2 -- --register
```

`CLOUDFLARE_API_TOKEN` here is the **R2 upload token**. It must be able to list/write R2 buckets in account
`03ae77ccd7a07bcbb2dcfde47fa7ba3a`; smoke it before publishing with:

```powershell
$env:CLOUDFLARE_API_TOKEN = [Environment]::GetEnvironmentVariable("CLOUDFLARE_API_TOKEN", "User")
$env:CLOUDFLARE_ACCOUNT_ID = "03ae77ccd7a07bcbb2dcfde47fa7ba3a"
npx wrangler@4 r2 bucket list
```

Expected buckets: `rightapps-downloads` and `rightapps-updates`. If R2 works but `wrangler pages ...`
returns Cloudflare auth errors, that is a different token problem: the current token is R2-only, not a
Pages deploy token. The S3 Access Key ID + Secret belong in the RightApps box env as `R2_ACCESS_KEY_ID` /
`R2_SECRET_ACCESS_KEY` when `/v1/apps/{appKey}/downloads/{artifactKey}` starts returning presigned URLs
for private update objects.

## Publishing a paid release

When signed paid update bundles exist, register the Tauri updater manifest in RightApps:

```jsonc
{ "version": "0.2.0", "notes": "…", "pub_date": "2026-…Z",
  "platforms": { "windows-x86_64": { "signature": "<minisign .sig contents>", "url": "<signed installer URL>" } } }
```

`tauri build` produces the `.sig` against the private key matching the `pubkey` in `tauri.conf.json`.
The endpoint never signs — it only gates delivery on a valid token.

Today, ViewRight proxies `https://viewright.cc/releases/latest.json` to RightApps. Register the release with
`pnpm publish:r2 -- --register` after the update bundles and `.sig` files exist. Do not publish private R2 object
URLs directly in the manifest; use RightApps-gated URLs/presigned URLs.

## Deploy

The server deploys **with the site** via the config-driven command (reads `wrangler.toml`, which carries
the KV binding):

```powershell
$env:CLOUDFLARE_API_TOKEN = [Environment]::GetEnvironmentVariable("CLOUDFLARE_PAGES_API_TOKEN", "User")
$env:CLOUDFLARE_ACCOUNT_ID = "03ae77ccd7a07bcbb2dcfde47fa7ba3a"
node site/preflight.mjs
npx wrangler@4 pages deploy --branch main --commit-dirty=true
```

Use a Pages-capable token here, not the R2-only upload token. A quick smoke is:

```powershell
npx wrangler@4 pages deployment list --project-name viewright
```

If that fails with `Authentication error [code: 10000]`, the token cannot deploy/list Pages. Also verify
`https://viewright.cc/releases/latest.json` after deploy: no auth should return `204`, and an invalid bearer
should return `401`. A `404` means the Pages Function is not deployed on the live site yet.

## RightApps integration (the checkout / Merchant-of-Record)

ViewRight uses **RightApps** (Adrian's own commerce backend, deployed on Hetzner, built on the SellRight product) as the checkout, not Paddle/Lemon Squeezy.
Flow: buyer pays in RightApps → RightApps calls `POST /api/licenses/issue` (server-to-server) → a key
is minted into KV → RightApps emails the key → buyer enters it in Settings ▸ Updates.

```text
RightApps checkout (pay)
  └─ POST https://viewright.cc/api/licenses/issue
       Authorization: Bearer <LICENSE_ISSUE_SECRET>
       { "tier": "personal", "email": "buyer@x.com", "orderId": "sr_123" }
  └─ 200 { ok:true, key:"VR-XXXX-XXXX-XXXX", licenseId, tier, seats, updatesUntil }
  └─ RightApps emails the key to the buyer
```

**Pricing (LOCKED 2026-06-13):** Personal **$29** one-time (founders **$15**) / 2 devices ·
Household **$59** one-time (founders **$39**) / 5 devices. Free app, all features, forever; the paid
product is lifetime update access.

**Founders presale:** sell `tier=personal|household` at the founders price now; the key is valid
immediately (activation works), and `/releases/latest.json` simply returns 204 until the first paid
release is published — so presale buyers lose nothing.

**Shared secret rotation (both sides):**

```bash
# Cloudflare Pages:
CLOUDFLARE_ACCOUNT_ID=03ae77ccd7a07bcbb2dcfde47fa7ba3a npx wrangler@4 pages secret put LICENSE_ISSUE_SECRET --project-name viewright
# then configure the SAME value in SellRight as the ViewRight issue secret.
```

The `issue` endpoint refuses to clobber an existing key (409) and mints lifetime by default
(`updatesUntil: null`). Pass an ISO `updatesUntil` to cap the window.

### Checkout — Stripe via RightApps ("through RightApps" model)

The checkout PAGE is on viewright.cc (`/checkout/`, `/pricing/` → it); RightApps (the Hetzner deployment) owns the Stripe
account and the PaymentIntent (the same shape Vendure uses for Rotten Hand). viewright.cc only proxies
and renders the Stripe Payment Element.

```text
/pricing/  →  /checkout/?plan=personal|household   (matched 2-column page, Stripe Payment Element)
   page → POST /api/checkout/intent {plan,email,name}
        → functions/api/checkout/intent.ts proxies to RightApps backend:
             POST <SELLRIGHT_INTENT_URL>  Authorization: Bearer <SELLRIGHT_API_KEY>
             { app:"viewright", plan, email, name, seats, amount, currency:"USD", founder:true }
          ← { clientSecret, publishableKey, paymentIntentId }   (RightApps backend creates the Stripe PaymentIntent)
   page mounts Stripe Payment Element (publishableKey + clientSecret), confirmPayment()
   Stripe → RightApps webhook (payment success) → RightApps POSTs /api/licenses/issue (Bearer LICENSE_ISSUE_SECRET) → key minted + emailed
```

**RightApps contract** (the two server-side pieces owned outside this repo, deployed on Hetzner):
1. A **create-intent endpoint** matching the contract above (returns `clientSecret` + `publishableKey`; server owns the amount — do not trust a client amount).
2. A **Stripe webhook** (verify signature) that, on `payment_intent.succeeded`, calls `/api/licenses/issue` with `{ tier: plan, email, orderId }`.

**Pages env / secret rotation** (`/api/checkout/intent` still fails CLOSED to a reservation if these are absent or unusable — no fake payment):
```bash
CLOUDFLARE_ACCOUNT_ID=03ae77ccd7a07bcbb2dcfde47fa7ba3a npx wrangler@4 pages secret put SELLRIGHT_INTENT_URL --project-name viewright
CLOUDFLARE_ACCOUNT_ID=03ae77ccd7a07bcbb2dcfde47fa7ba3a npx wrangler@4 pages secret put SELLRIGHT_API_KEY   --project-name viewright
```
The checkout page loads `js.stripe.com` (required for PCI-safe card entry) only on `/checkout/`; card
data never touches viewright.cc or SellRight directly — Stripe handles it.

## Still TODO (release path)

1. Smoke-test the deployed SellRight/RightApps create-intent and webhook path end-to-end before broad launch.
2. **Publish the first signed paid release** (sets `release:latest`) — see §"Publishing a paid release".
3. Decide whether free users get a separate public manifest or only the GitHub fallback (today: GitHub fallback).
