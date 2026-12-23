# RightApps Backend Integration

Updated: 2026-12-23

RightApps is the production commerce, license and release authority for ViewRight. It runs on the
Hetzner box from the RightSites repo (`~/sites/rightsites/packages/api`); the PM2 process is `rightsites-api` on `:3301` behind nginx (`packages/api/scripts-deploy/nginx-rightsites.conf:4`). Server-side paths are in the RightSites repo and are not checked from this repository.

## What the backend already owns (multi-tenant, keyed by `appKey`, e.g. `viewright`)

RightApps is a full commerce + licensing + release platform. ViewRight is one tenant (`app: "viewright"`,
`x-viewright-app` header / host). Relevant public endpoints (`packages/api/src/routes/apps.ts`, `pay.ts`,
`checkout.ts`, `payment-webhooks.ts`):

- `POST /v1/apps/{appKey}/licenses/activate` — body `{ app, deviceId, licenseKey, version }` (matches
  ViewRight's activate contract). Activation tokens + per-device seats live here (`licensing/activations`).
- `GET /v1/apps/{appKey}/updates/latest` — update manifest, gated by `canReceiveUpdate` entitlement.
- `GET /releases/latest.json` and `GET /v1/apps/{appKey}/downloads/{artifactKey}` — release manifest +
  entitlement-gated artifact download. Releases are created via `POST /v1/admin/apps/releases`.
- `POST /v1/shop/checkout` → `POST /v1/shop/orders/{code}/payment-intent` → Stripe; `payment-webhooks`
  handles `payment_intent.succeeded`. RightApps owns the Stripe account (MoR).
- `adminAffiliate` — affiliate program + public self-serve dashboard (so launch affiliate tracking exists).

## Current Decision

RightApps is the single source of truth. ViewRight keeps stable public URLs where the desktop app already
expects them, but the backend authority is RightApps:

- `viewright.cc/v1/licenses/activate` exchanges purchase keys for activation tokens.
- The updater feed is `https://api.orthiclabs.com/v1/apps/viewright/releases/latest.json?platform={{target}}`, built from `RIGHT_SUITE_API_ORIGIN` and `RIGHT_SUITE_UPDATER_MANIFEST_PATH` (`rightkit/packages/app-update/src/suite-api.generated.ts:4-7`). `src-tauri/tauri.conf.json` holds only the updater `pubkey`. `viewright.cc/releases/latest.json` is the legacy proxy kept for old installs (`functions/releases/latest.json.ts`).
- `store.viewright.cc/checkout` owns cart, payment and delivery.
- Manual support keys are minted with RightKit `packages/license/scripts/mint-license.mjs` (`@rightkit/license`, awaiting publication), which uses the RightApps admin API.
- `RIGHT_RELEASE_TIER=patch|update pnpm exec right-release publish-update --config right-release.config.mjs --platform mac|win`
  publishes through the configured `r2-rightapps` provider (`right-release.config.mjs`). Publication follows `docs/UPDATE-TIER-ROUTING.md`. Use exact sealed build, verify configured
  publisher input hashes before publishing, then verify live R2 bytes & RightApps version/tier.
  The legacy direct-upload script is removed, and `package.json` has no `release:upload:*` scripts.

The `functions/` directory contains remaining legacy compatibility Workers (not Pages site hosting).
`functions/api/licenses/` (per-app license Workers) has been removed — all license authority is now on
RightApps API. `functions/api/checkout/intent.ts` is RETIRED: it no longer creates payment intents and only
returns a 303 redirect to `https://store.viewright.cc/checkout`, preserving the query string. Hosting moves
off Cloudflare (RightSites chat owns the Hetzner side). `functions/releases/latest.json.ts` remains a thin-proxy
legacy endpoint; decommission after old installed app versions age out. Do not add new product authority to
`functions/`.
