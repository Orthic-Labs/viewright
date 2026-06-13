# ViewRight — License / Update-Access Server

Live as of 2026-06-13. The update-access server is **Cloudflare Pages Functions** co-located with the
marketing site, so it serves the exact URLs the app already calls — no app rebuild needed.

- Activation:  `POST https://viewright.cc/api/licenses/activate`   → [functions/api/licenses/activate.ts](../functions/api/licenses/activate.ts)
- Deactivate:  `POST https://viewright.cc/api/licenses/deactivate` → [functions/api/licenses/deactivate.ts](../functions/api/licenses/deactivate.ts)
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

## Minting keys (founders / manual sales until checkout is wired)

```bash
node scripts/mint-license.mjs --tier personal  --email buyer@x.com                    # 2 devices, lifetime
node scripts/mint-license.mjs --tier household --email buyer@x.com                    # 5 devices, lifetime
node scripts/mint-license.mjs --tier personal  --email buyer@x.com --updates-until 2028-06-13   # capped window
node scripts/mint-license.mjs --tier personal  --dry-run                              # preview only
```

Prints the key to give the buyer. They enter it in Settings ▸ Updates.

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

## Still TODO (revenue path)

1. **Checkout / Merchant-of-Record** → webhook that calls the mint logic automatically and emails the key.
2. **Publish the first signed paid release** (sets `release:latest`).
3. Decide whether free users get a separate public manifest or only the GitHub fallback (today: GitHub fallback).
