# ViewRight — Licensing, Tiers & User Management

*Created 2026-06-10. Adapted from the MailRight licensing doc (`D:\Claude\mailright\docs\fable\LICENSING.md`) — that document is the Right Suite licensing standard; this one changes ONLY the per-app sections (tiers, prices, gating points, free-tier shape). Nothing here exists in ViewRight code yet — there is no entitlement layer anywhere in `src-tauri/`.*

Companion: [STRATEGY-MOAT-POSITIONING.md](STRATEGY-MOAT-POSITIONING.md) §8.4 (free-tier decision), [APP-AUDIT-2026-06-10.md](APP-AUDIT-2026-06-10.md).

---

## 1. Launch monetization — free app, paid updates

**Decision update 2026-06-12:** do not split ViewRight features into Free/Plus/Pro for launch. The public
app includes all built features. The paid product is update access, not feature unlocks.

| Offer | Price | Contents |
|---|---:|---|
| **Free public build** | $0 | Current GitHub/site build. All features included, no feature gating, no data lock-in. |
| **Update pass** | TBD small fee | Direct in-app access to future signed updates for a defined period. Existing installed versions keep working. |
| **Pro / AI** | Deferred | Do not announce. Only revisit if a concrete BYOK workflow exists (summarize/ask across open docs, extract tables, compare documents, etc.). |

This matches the launch intent: one generous free version on GitHub, paid updates later for people who want
the maintained stream. Avoid claiming a Pro tier, Plus tier, or feature gating unless/until the app and
server actually enforce it.

## 2. Payments — Merchant of Record

Use the shared suite MoR when paid updates launch. Checkout on the ViewRight site (Cloudflare Pages,
direct-upload) → MoR webhook → shared Worker issues an update-access key. Refunds and revocation can
follow the suite standard, but there is no feature entitlement at launch.

## 3. License format — offline-first signed blobs (suite standard, verbatim)

Future paid-update access can still use an Ed25519-signed JSON blob, verifiable offline against a public
key compiled into the binary. Same schema as MailRight with the **`"app"` claim set to `"viewright"`**:

```json
{
  "v": 1,
  "app": "viewright",
  "id": "lic_…",
  "email": "user@example.com",
  "tier": "plus",
  "kind": "sub" | "decade",
  "issued": 1781136000,
  "expires": 1812672000,
  "seats": 3,
  "device_id": "<uuid, inside the signed payload>",
  "sig": "<Ed25519 over canonical JSON>"
}
```

- ViewRight **rejects blobs whose `app` claim ≠ `"viewright"`** — one suite signing key, per-app claim (the portability rule from the MailRight doc §8).
- Subscriptions: `expires` = period end + **30-day grace**. Decade: issued + 10 years, **60-day offline allowance** past last successful refresh, nag-banner-not-lockout after that, downgrade ONLY on an authenticated "revoked" response. **Failure ≠ revocation.**
- Crypto + clock-rollback guard + threat model: identical to MailRight LICENSING §3/§5.1/§5.2. **Binary patching is the accepted residual** — Rust-side enforcement, no DRM escalation, price + decade option are the anti-piracy strategy.

## 4. License server — shared suite Worker (no new infra)

**The SAME Cloudflare Worker + KV namespace + Paddle account as MailRight** — endpoints `/webhook/paddle`, `/activate`, `/refresh`, records keyed `app:` prefix (`viewright:lic_…`). 3 seats per license, device UUID in Credential Manager (Windows) / Keychain (macOS) — never hardware fingerprinting. Self-service lost-key lookup by email spans the suite.

Build note: the MailRight doc's own extraction rule says build `rightkit-license` against two consumers. ViewRight is a natural second consumer — when ViewRight licensing is implemented, consume the shared `rightkit-license` crate; do not fork a local copy.

## 5. In-app enforcement — update access, not feature gates

```rust
// src-tauri/src/license.rs (new) — thin wrapper over the shared rightkit-license crate
pub enum Tier { Free, Plus }          // Pro reserved, not in the enum until it exists

pub struct Entitlements { pub tier: Tier, pub expires: i64, pub kind: LicenseKind }

pub fn current_entitlements(state: &AppState) -> Entitlements {
    // 1. read signed blob from Credential Manager ("ViewRight/License")
    // 2. rightkit_license::verify(blob, PUBKEY, App::ViewRight)  // checks sig + app claim + device_id
    // 3. expired (incl. grace/offline window) -> Tier::Free
    // 4. cache in managed state; re-evaluate on refresh + launch
}
```

Do not gate save/edit/session/image features. For paid updates, enforcement belongs at the update manifest
or artifact endpoint:

| Gate | Where | Requires |
|---|---|---|
| Update manifest | `https://viewright.cc/releases/latest.json` or Worker equivalent | Valid update-access key / paid status |
| Update artifact download | Signed installer/NSIS artifact URL | Same access check or short-lived signed URL |
| Installed app features | Local app code | Ungated |

App-side updater plumbing exists as of 2026-06-12: Tauri updater/process plugins are wired, About checks
for signed updates, downloads/installs them, and relaunches. Server-side paid entitlement and manifest
generation are still TODO.

## 6. User lifecycle flows

Purchase → update key email → enter key in Settings/About (future) → app sends it to the update Worker
when checking/downloading updates. If the key expires, the installed app keeps working; it simply does not
receive paid update manifests.

## 7. Build order

1. Keep app features ungated for the free public build.
2. Implement the update Worker: validate update-access key, return Tauri updater manifest for paid users,
   and issue short-lived signed artifact URLs.
3. Add Settings/About update-key storage and pass it as updater request headers.
4. Publish free GitHub/site releases separately from the paid update stream.
5. Add pricing copy only after the update period/fee is locked.

## 8. Open items (Adrian)

- Lock the update-pass price and duration.
- Decide whether paid updates are private artifacts only or a delayed public GitHub release cadence.
- Build the update Worker + key storage when monetization is real.
- Same suite-level opens as MailRight: MoR final pick + selling entity.
