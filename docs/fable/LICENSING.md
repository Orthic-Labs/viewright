# ViewRight — Licensing, Tiers & User Management

*Created 2026-06-10. Updated 2026-06-13 — rewrote to match shipped app-side code; previous version described a planned offline-Ed25519 design that does not exist. Companion: [STRATEGY-MOAT-POSITIONING.md](STRATEGY-MOAT-POSITIONING.md) §8.4 (free-tier decision), [APP-AUDIT-2026-06-10.md](APP-AUDIT-2026-06-10.md).*

---

## 1. Launch monetization — free app, lifetime updates

**Decision (Adrian, 2026-06-13):** the app is free forever with all features. The paid product is **lifetime update access** — not feature unlocks. "Lifetime" is the correct and deliberate word for ViewRight: local-first, zero per-user marginal cost; if development stops, buyers keep a fully working binary indefinitely.

| Offer | Price | Contents |
|---|---:|---|
| **Free public build** | $0 | GitHub/site build. All features, no feature gating, no data lock-in, no account required. |
| **Personal — Lifetime Updates** | ~$24–29 one-time (founders ~$15) | Future signed updates streamed in-app; 2 devices. |
| **Household — Lifetime Updates** | ~$49–59 one-time (founders ~$39) | Same update stream; 5 devices. |
| **Pro / AI** | Deferred | Only revisit if a concrete BYOK workflow ships (summarize/ask across docs, compare, extract). Do not announce. |

Pricing anchor: above Typora ($14.99/3-device) on breadth-per-dollar. Marketing angle: "pay once vs $240/yr subscriptions." The app UI already renders "lifetime updates" (`SettingsPanel.tsx:593`).

## 2. Payments — Merchant of Record

Checkout on the ViewRight site → MoR webhook → server issues a `VR-XXXX` update-access key. Refunds and revocation follow the server's device-seat logic. **Open decision:** whether to use the shared MailRight Cloudflare Worker + KV or a standalone ViewRight Worker. Whichever Worker is chosen, the app-side flow is identical; only the endpoint host differs. Decide before building the checkout flow.

## 3. License format — online server activation (what actually exists)

The shipped app uses an **online token-exchange model**, not an offline Ed25519 signed-blob. The purchase flow:

1. Buyer completes checkout → server emails a `VR-XXXX` key.
2. User enters the key in Settings → About (license key input, `SettingsPanel.tsx`).
3. App POSTs to `https://viewright.cc/api/licenses/activate` with the key + `deviceId`.
4. Server validates key, enforces device-seat count, and returns `{ activationToken, updatesUntil, ... }`.
5. App stores the result via keyring (see §5). Subsequent update checks send `Authorization: Bearer <activationToken>`.

The stored type is `StoredUpdateLicense` — not a Tier/Entitlements enum:

```ts
// src/state/updateLicense.ts (actual shape)
interface StoredUpdateLicense {
  status: "active" | "inactive" | ...;
  activationToken: string;
  updatesUntil: string;        // ISO date
  deviceId: string;
  // ...
}
```

There is **no `rightkit-license` crate**, no Ed25519 signed-blob schema, no `Tier` enum, and no `app` claim. The offline-blob design described in earlier versions of this doc does not exist.

## 4. License server — viewright.cc endpoints

**App-side is wired. Server side is the remaining TODO.**

| Endpoint | Status | Purpose |
|---|---|---|
| `https://viewright.cc/api/licenses/activate` | **TODO — server** | Validate key, enforce seat count, return `activationToken + updatesUntil` |
| `https://viewright.cc/releases/latest.json` | **TODO — server** | Signed Tauri updater manifest; must be minisign-signed to match the pubkey compiled into the binary |
| Checkout / MoR flow | **TODO** | Buy → key email → enter in app |

The minisign public key is already in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`); the corresponding private key lives at `%APPDATA%\ViewRight\updater.key` (outside the repo). Release builds need it via `TAURI_SIGNING_PRIVATE_KEY_PATH`.

**Open decision:** shared MailRight Worker vs standalone ViewRight Worker. The app does not care which hostname serves `/activate` and `/releases/latest.json` as long as the URL in `tauri.conf.json` matches.

## 5. In-app enforcement — keyring storage and update bearer token (shipped)

```rust
// src-tauri/src/commands/license.rs (actual)
// Wraps keyring-core + Windows Credential Manager / macOS Keychain / libsecret
pub fn secure_update_license_get(app: AppHandle) -> Result<Option<String>, String>
pub fn secure_update_license_set(app: AppHandle, license: String) -> Result<(), String>
pub fn secure_update_license_delete(app: AppHandle) -> Result<(), String>
```

```ts
// src/state/updateLicense.ts (actual)
// deviceId generated on first run, stored in keyring
// activationToken stored alongside deviceId after a successful /activate call
// runUpdaterCheck: sends Bearer activationToken header; falls back to public GitHub releases
export async function activateLicense(key: string): Promise<void>
export async function runUpdaterCheck(): Promise<void>
```

Feature gating does **not** exist. All in-app features are free. Only the update-manifest endpoint is behind the Bearer token. An expired or missing token means the user does not receive paid update manifests; the installed app keeps working.

| Gate | Where | Requires |
|---|---|---|
| Update manifest | `https://viewright.cc/releases/latest.json` | Valid Bearer activationToken |
| Update artifact download | Signed installer URL in the manifest | Same server-side check |
| Installed app features | Local app code | **Ungated — all free** |

## 6. User lifecycle flows

Purchase → key email → enter `VR-XXXX` in Settings/About → app POSTs to `/activate` → server returns `activationToken` → token stored in keyring → sent as `Bearer` on future update checks. If the key's seat is revoked or the license expires, update checks fall back to the GitHub public release (the app keeps working; it just loses the paid update stream).

Lost key: user contacts support with their email. Server-side self-service lookup is a future convenience, not a requirement for launch.

## 7. Build order — what is left

App-side is complete. The remaining work is server-side and commercial:

1. **Implement the `/activate` endpoint** — validate `VR-XXXX` key, enforce device seats (track `deviceId`), return `{ activationToken, updatesUntil }`.
2. **Implement the `/releases/latest.json` manifest endpoint** — minisign-signed Tauri updater JSON; return the manifest only for valid Bearer tokens (or return a public GitHub-release fallback for free users).
3. **Wire checkout + MoR** — pick the platform, generate a `VR-XXXX` key on successful payment, email it to the buyer.
4. **Lock pricing** and publish the pricing page (only after checkout is live).
5. **Decide shared Worker vs standalone** — affects infra setup but not app code.

## 8. Open items (Adrian)

- Confirm final Personal / Household prices and founders window timing.
- Decide: shared MailRight Worker vs standalone ViewRight Worker for the license server.
- Decide: paid updates as private signed artifacts only, or delayed public GitHub cadence.
- Pick MoR platform (Paddle, Lemon Squeezy, etc.) and selling entity.
