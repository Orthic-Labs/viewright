# ViewRight — Licensing, Tiers & User Management

*Created 2026-06-10. Adapted from the MailRight licensing doc (`D:\Claude\mailright\docs\fable\LICENSING.md`) — that document is the Right Suite licensing standard; this one changes ONLY the per-app sections (tiers, prices, gating points, free-tier shape). Nothing here exists in ViewRight code yet — there is no entitlement layer anywhere in `src-tauri/`.*

Companion: [STRATEGY-MOAT-POSITIONING.md](STRATEGY-MOAT-POSITIONING.md) §8.4 (free-tier decision), [APP-AUDIT-2026-06-10.md](APP-AUDIT-2026-06-10.md).

---

## 1. Tier ladder — RECOMMENDED (Adrian locks; numbers are proposals, not decisions)

| Tier | Yearly | Decade license | Contents |
|---|---|---|---|
| **Free** | $0 | — | The full *viewer*: open/view pdf, images, md/mdx/txt/html/docx (read), tabs + keep-alive, in-document find, recent files, themes. Permanently free — it's the funnel, and it competes with free incumbents (Sumatra, Acrobat Reader) anyway |
| **Plus** | **$29.99/yr** (RECOMMENDED) | **$149** (RECOMMENDED) | Everything editable: save/edit md/mdx/txt/html/docx, session restore, cross-document find (when shipped), image edit round-trip, HTML multi-page sessions, unlimited pins, view-state persistence |
| **Pro** | — deferred | — | Reserved for a future BYOK AI layer (summarize/ask-document), consistent with the suite BYOK rule. Do NOT announce; create only when the feature exists |

Rationale for the ladder (vs MailRight's $39.99/$59.99): ViewRight's nearest paid anchors are Typora $14.99-once and PDF-XChange $62-once; MailRight's are $50–240/yr subscriptions. $29.99/yr with a $149 decade keeps the suite's "pay for five, use for ten" math (≈5× yearly), undercuts Foxit's $210 single-device perpetual with a 3-seat decade, and stays defensible against the one-time-purchase crowd. **Never propose pay-once/lifetime — retired suite-wide.** Pricing stays RECOMMENDED until Adrian locks.

Decisions inherited from the suite standard (not re-decided here):
- Decade license = 10 years of updates from purchase, then keep-what-you-have. No remote kill.
- Expiry drops to Free — **never locks user data.** For ViewRight this is unusually clean: Free *is* the full viewer, so a lapsed user keeps reading everything; only saving edits gates.
- Team/seat licensing out of scope for v1.

## 2. Payments — Merchant of Record

Identical to suite standard: **ONE MoR account (Paddle recommended, Lemon Squeezy fallback) shared across the suite** — one product per app/tier. Checkout on the ViewRight site (Cloudflare Pages, direct-upload — see deploy memory) → MoR webhook → the shared license Worker issues the key. Refunds 14 days via MoR; revocation via webhook.

## 3. License format — offline-first signed blobs (suite standard, verbatim)

Ed25519-signed JSON blob, verifiable offline against a public key compiled into the binary. Same schema as MailRight with the **`"app"` claim set to `"viewright"`**:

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

## 5. In-app enforcement — ViewRight gating points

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

**Gating points (Rust is the enforcement layer; UI badges are cosmetic).** All write/edit paths funnel through `src-tauri/src/documents.rs` — `documents::write` and `write_binary_with_backup` ([documents.rs:171-213](../../src-tauri/src/documents.rs)) — which makes gating unusually centralized:

| Gate | Where | Requires |
|---|---|---|
| Saving any document (md/mdx/txt/html/docx) | the Tauri save command(s) wrapping `documents::write` / `write_binary_with_backup` — **confirm exact `#[tauri::command]` names in `commands/` at implementation time** | Plus |
| Session restore of file-backed tabs | the restore path in `useDocumentRuntimeEffects` + its backend grant replay (feature ships post-audit §5.3) | Plus |
| Image edit round-trip | `edit_image_external` ([external.rs:387-391](../../src-tauri/src/commands/external.rs)) + the re-save path | Plus |
| Everything else — open, view, find, tabs, recents (`list_recent`, [library.rs:7-9](../../src-tauri/src/commands/library.rs)), clipboard open, print | ungated | Free |

Deliberately NOT gated: printing, clipboard-open, recents, view-state *reading* — gating read-side features in a viewer poisons the free funnel and the "never locks your data" story.

Frontend mirror: a `license` field in the existing state bridge ([bridge.ts](../../src/state/bridge.ts)) for locked badges/upgrade prompts on the save/edit affordances (`DocActionBar`, save shortcuts) — cosmetic only.

## 6. User lifecycle flows

Identical to MailRight LICENSING §6 (purchase → key email; activate in Settings; MoR renewal/dunning → 30-day grace → drop to Free with "your files are untouched" notice; Sub→Decade swap; self-service lost key; manage-devices for the 3 seats). The only ViewRight-specific copy rule: the downgrade notice must say **"ViewRight keeps viewing everything — saving edits needs an active license."**

## 7. Build order

1. Consume/extract `rightkit-license` (verification, device UUID, clock guard, refresh client) — coordinate with whichever suite app implements first; do not build a ViewRight-only variant.
2. Add `viewright:` products + KV prefix to the existing suite Worker; sandbox Paddle product.
3. `license.rs` + gating at the save command boundary, behind a feature flag, testable with a dev-signed key.
4. Settings UI: license entry, status, manage devices (Settings panel already has the section architecture — [SettingsPanel.tsx](../../src/settings/SettingsPanel.tsx)).
5. Site pricing page (decade framing; STRATEGY §5.3) — only after Adrian locks the numbers in §1.
6. Gate flip for beta builds; beta testers get dev-key Plus.

## 8. Open items (Adrian)

- **Lock the ladder:** $29.99/yr / $149 decade as recommended, or align flat with MailRight Plus ($39.99/$199) for one-suite-one-price simplicity? Recommendation stands at $29.99/$149 — category anchors are materially cheaper than email clients.
- Free-tier edge: should **plain `.txt`/`.md` saving** be free (goodwill, Notepad parity) with Plus gating only docx/html/mdx + sessions? Recommendation: **no** for v1 — one clean line ("viewing free, editing paid") beats a fuzzy one; revisit if conversion data argues.
- Whether ViewRight launches with licensing at all, or ships a free beta first and adds the gate at 1.0 (recommendation: free beta first — distribution trust, signing, SmartScreen all precede revenue; see STRATEGY §7 gates).
- Same suite-level opens as MailRight: MoR final pick + selling entity.
