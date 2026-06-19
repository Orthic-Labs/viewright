# RightApps backend integration (findings + decision needed)

*Investigated on the Hetzner box `~/sites/rightapps` (2026-06-19). RightApps = the deployed fork of the
SellRight commerce product; `rightapps-api` runs under pm2 on :3301 behind nginx.*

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

## The duplication

ViewRight ships its OWN parallel implementation in `functions/` (Cloudflare Pages Functions + KV `LICENSES`):
`api/licenses/{activate,deactivate,issue}`, `releases/latest.json`, `api/checkout/intent` (proxies to
`SELLRIGHT_INTENT_URL`). This duplicates the RightApps authority above — two license stores, two release
manifests, two activation paths for the same product.

This is why audit findings **ra-005** (CF error-envelope inconsistency) and **ra-006** (`plan`/`tier`) are
on hold: if ViewRight consolidates onto RightApps, the CF license server is retired/rewritten and those
findings are mooted; if not, they get fixed in place.

## Decision needed (affects the LIVE license + payment path — not safe to pick blind)

- **A — Direct:** the ViewRight app talks to RightApps endpoints directly (`/v1/apps/viewright/...`),
  retire the CF license server. Single source of truth; needs CORS/auth + the app's `updateLicense.ts`
  repointed; ViewRight loses its viewright.cc-hosted license URLs.
- **B — CF proxy (recommended):** keep ViewRight's `viewright.cc/api/*` URLs but make the CF Functions thin
  proxies to RightApps (no KV authority). App code/URLs stay stable; RightApps becomes the single truth;
  CF handles edge/CORS. The checkout path is the bigger lift (RightApps is cart→order→intent, not a flat
  `{plan,email}`→intent, so the proxy must create a cart/order first).
- **C — Keep separate, just align:** leave both, fix ra-005/006 in the CF server, accept the duplication.
  Lowest effort, permanent drift risk (two license stores for one product).

**Recommendation: B.** Once chosen, I implement on the laptop repos (ViewRight + `D:\Claude\rightapps`),
push, `git pull` + build + `pm2 restart rightapps-api` on the box, and smoke-test activate → issue →
update-check → deactivate end to end.
