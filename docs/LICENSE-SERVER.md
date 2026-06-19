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

## Publishing a paid release (future)

When a signed paid build exists, write its Tauri updater manifest to KV under `release:latest`:

```jsonc
{ "version": "0.2.0", "notes": "…", "pub_date": "2026-…Z",
  "platforms": { "windows-x86_64": { "signature": "<minisign .sig contents>", "url": "<signed installer URL>" } } }
```

`tauri build` produces the `.sig` against the private key matching the `pubkey` in `tauri.conf.json`.
The endpoint never signs — it only gates delivery on a valid token.

## Deploy

The server deploys **with the site** via the config-driven command (reads `wrangler.toml`, which carries
the KV binding):

```bash
node site/preflight.mjs
npx wrangler@4 pages deploy --branch main
```

CI ([.github/workflows/site-deploy.yml](../.github/workflows/site-deploy.yml)) runs the same command on
push to `main`. The `CLOUDFLARE_API_TOKEN` secret must have **Pages:Edit** and **Workers KV Storage:Read**
on the account, or the KV binding will not attach.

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
