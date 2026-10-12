> Historical (2026-07-17). Current state: docs/FEATURES.md.

# macOS updater install recovery

**Goal:** Make a customer-initiated macOS update either install and relaunch successfully or give the customer an accurate, recoverable path without confusing update checks with installation failures.

**Architecture:** Keep RightKit/Tauri as the signed download and verification authority. Declare ViewRight's self-update policy in the signed app bundle, retain a distinct install-failure state in the renderer, and make retry re-check before re-installing because RightKit consumes the pending update handle on an install attempt. Existing binaries cannot acquire new bundle metadata, so a signed DMG remains the one-time recovery path for legacy installs.

**Visual Plan:** Customer update sequence

```mermaid
flowchart LR
  A["Check signed manifest"] --> B["Update ready"]
  B --> C["Install & relaunch"]
  C --> D{"Bundle replacement succeeds?"}
  D -->|yes| E["Relaunch new version"]
  D -->|no| F["Accurate install failure"]
  F --> G["Try again: re-check + install"]
  F --> H["Open signed DMG"]
```

**Tech Stack:** Tauri 2.10.1 updater, `@rightkit/updates` 0.2.3, React/TypeScript, macOS Developer ID/notarization, Vitest, Node regression guards.

## ADR

- **Product outcome:** ViewRight customers can update without understanding macOS permissions. Success is a signed old-to-new installed-artifact update; non-goals are cross-app management and replacing the RightApps/R2 release contract.
- **Context / forced trade-offs:** Apple allows same-Team-ID processes to modify a signed app bundle. Tauri 2.10.1 nevertheless has open macOS replacement failures and consumes the in-memory pending update after an install attempt. An already-shipped binary cannot gain new `Info.plist` policy or new recovery UI.
- **Decision:** Explicitly authorize `app.viewright` signed by Team `6KLGD3LLKF` to update ViewRight, retain Tauri's signed installer, distinguish check and install failures, and provide automatic retry plus a signed-DMG fallback.
- **Alternatives considered:** Request App Management (rejected: same-team self-updates are exempt and ViewRight does not manage other apps); immediately migrate to Sparkle (deferred: mature but would replace the existing signed manifest, paid-header, and RightKit publication contracts); vendor/fork Tauri updater (deferred: highest maintenance and security burden before proving the explicit Apple policy is insufficient).
- **Riskiest assumption:** Explicit self-authorization plus Tauri's current administrator fallback works on the signed installed artifact. Smallest test: signed/notarized old-to-new update on a clean macOS permission state.
- **Blast radius:** Update UI/state, signed macOS bundle metadata, release guard, and tests. Blueprint graph generation `sha256:7d7358da207d4375639ee81488a97f267f7f4c33385364202f25dd9f087ef444`; plist behavior is graph-opaque, so callers were verified manually with `rg` across `src`, `src-tauri`, and `scripts`.
- **Reversibility / rollback:** UI and plist changes are additive and revertible. R2 remains replace-in-place; publication is withheld until installed-artifact validation.
- **Hidden coupling:** RightKit's failed install no longer owns a retryable update handle, and old clients cannot learn new recovery behavior from the manifest.

## Prior-art decision matrix

| Mechanism | Current evidence | External approach | Advantage | Limitation / risk | Decision | Validation gate |
|---|---|---|---|---|---|---|
| macOS bundle policy | Same Developer ID on 0.1.13 and 0.1.14; install still fails | Apple's `NSUpdateSecurityPolicy` with exact Team ID + signing ID | Native least-privilege self-update authorization | Source app must already contain policy | adopt | Inspect final signed plist, then old-to-new installed update |
| replacement engine | Tauri 2.10.1 verifies/downloads correctly; replacement fails | Sparkle 2 | Mature helper architecture and recovery | New feed, signatures, headers, build and release integration | defer | Reconsider only if explicit policy + current Tauri still fail |
| failure recovery | Renderer maps install failure to check failure | Tauri community pattern: manual signed installer fallback | Works for legacy and restricted machines | One-time manual step | adapt | UI test and live signed-DMG open |

## File map

- `src-tauri/Info.plist` — signed self-update and administration purpose metadata.
- `scripts/check-filetype-icons.mjs` — release-time assertion that updater metadata survives.
- `src/state/updateLicense.ts` — distinct install failure, preserved message, retryable return states, and manual installer recovery.
- `src/state/updateLicense.test.ts` — update-state and recovery contract tests.
- `src/settings/sections/UpdatesSection.tsx` — customer retry/download UI and consistent license truth.
- `src/settings/SettingsPanel.test.tsx` — rendered recovery and license-state regressions.

## Tasks

1. **Characterize the failure contract.** Add failing Vitest assertions that an installer error produces `install-failed`, returns the error text, and makes the public installer available. Run `pnpm vitest run src/state/updateLicense.test.ts`; expect the new assertions to fail before implementation.
2. **Implement recoverable update state.** Return the resulting state from check/install functions, retain the installer error separately from check errors, restore the public DMG URL after a patch install failure, and let the UI's retry handler perform check → install in one customer action. Re-run the focused state tests; expect green.
3. **Repair customer-facing truth.** Add failing settings tests for the install-failure actions and for an active stored license with an unverified native lifecycle. Render neither “Couldn't check releases” nor a false “Lifetime updates — active”; provide Verify, Try again, and Download signed installer actions as applicable. Re-run `pnpm vitest run src/settings/SettingsPanel.test.tsx`; expect green after the minimal component change.
4. **Declare the signed macOS update policy.** Add `NSUpdateSecurityPolicy.AllowProcesses.6KLGD3LLKF = [app.viewright]` and the system-administration purpose string. Extend the existing plist guard, first proving it fails when either declaration is removed, then run `pnpm run check:filetype-icons`; expect pass.
5. **Verify and release-gate.** Run focused tests, `plutil -lint src-tauri/Info.plist`, `pnpm verify`, and the canonical signed/notarized macOS build. Inspect the built bundle plist and signatures. Do not publish until a real installed old-to-new update succeeds; if it fails, execute the deferred Sparkle/fork decision rather than claiming completion.

## Self-review

- Requirements map to install, retry, fallback, license truth, bundle policy, and installed-artifact validation.
- No App Management request is added because it is outside the actual same-team self-update permission model.
- The plan does not claim legacy binaries can be repaired in place.

### Critical Files for Implementation

- `src/state/updateLicense.ts`
- `src/settings/sections/UpdatesSection.tsx`
- `src-tauri/Info.plist`
- `src/state/updateLicense.test.ts`
- `scripts/check-filetype-icons.mjs`
