import { useEffect, useState } from "react";
import { Badge, Button, Input } from "@rightkit/react-shell/react";
import { SettingRow, SettingsGroup } from "@rightkit/settings-ui";
import { openExternal, parseViewRightError } from "../../state/tauriBridge";
import {
  UPDATE_LICENSE_URL,
  activateUpdateLicense,
  cachedUpdateLicense,
  deviceId,
  deviceIdReadyOrTimeout,
  loadUpdateLicense,
  loadUpdateLicenseLifecycle,
  saveUpdateLicense,
  verifyUpdateLicensePurchase,
  type LicenseLifecycleSnapshot,
  type StoredUpdateLicense,
} from "../../state/updateLicense";

/**
 * ViewRight's update-license activation. It stays app-owned because the published
 * `licenseSection()` (`@rightkit/settings-ui` 0.6.1) renders status from the renderer-held record
 * and has no native lifecycle input or verify action. Four-point record:
 * docs/rightkit-exceptions/M12.md#m12-update-license-block.
 */
export function UpdateLicenseBlock() {
  const [license, setLicense] = useState<StoredUpdateLicense | null>(() => cachedUpdateLicense());
  const [lifecycle, setLifecycle] = useState<LicenseLifecycleSnapshot>({ kind: "free", isPro: false });
  const [draftKey, setDraftKey] = useState(() => cachedUpdateLicense()?.key ?? "");
  const [busy, setBusy] = useState(false);
  // Holds Activate until the keyring device-id reconcile settles (or times out), so a fast
  // paste-and-click cannot activate against a throwaway sync UUID.
  const [deviceIdSettled, setDeviceIdSettled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadUpdateLicense(), loadUpdateLicenseLifecycle()])
      .then(async ([next, nextLifecycle]) => {
        if (cancelled) return;
        let resolvedLicense = next;
        let resolvedLifecycle = nextLifecycle;
        if (
          next?.status === "active" &&
          next.licenseKind !== "trial" &&
          !nextLifecycle.isPro &&
          (nextLifecycle.kind === "free" || nextLifecycle.kind === "invalid")
        ) {
          try {
            resolvedLifecycle = await verifyUpdateLicensePurchase();
            resolvedLicense = await loadUpdateLicense();
          } catch {
            // Keep the signed native verdict; "Verify purchase" offers a retry.
          }
        }
        if (cancelled) return;
        setLicense(resolvedLicense);
        setLifecycle(resolvedLifecycle);
        setDraftKey((current) => current || resolvedLicense?.key || "");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLicense(null);
        setLifecycle({ kind: "storage_error", isPro: false, message: parseViewRightError(error).message });
      });
    // 3s bound mirrors deviceIdReadyOrTimeout(): a keyring-less browser/QA build must not brick Activate.
    void deviceIdReadyOrTimeout(3000)
      .then(() => !cancelled && setDeviceIdSettled(true))
      .catch(() => !cancelled && setDeviceIdSettled(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const activate = async () => {
    if (!draftKey.trim()) return;
    setBusy(true);
    try {
      const next = await activateUpdateLicense(draftKey);
      if (next.status === "active") await saveUpdateLicense(next);
      setLicense(next);
      setLifecycle(await loadUpdateLicenseLifecycle());
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not activate this license.";
      setLicense({ deviceId: deviceId(), key: draftKey.trim(), message, status: "failed" });
      setLifecycle({ kind: "storage_error", isPro: false, message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    await saveUpdateLicense(null);
    setLicense(null);
    setLifecycle({ kind: "free", isPro: false });
    setDraftKey("");
  };

  const verify = async () => {
    setBusy(true);
    try {
      setLifecycle(await verifyUpdateLicensePurchase());
      setLicense(await loadUpdateLicense());
    } catch (error) {
      // A failed verification (offline, server) keeps the previous verdict and only surfaces the message.
      const message = parseViewRightError(error).message;
      setLifecycle((previous) => ({ ...previous, message }));
    } finally {
      setBusy(false);
    }
  };

  const hasRecord = license?.status === "active";
  const active = hasRecord && lifecycle.isPro;
  const isTrial = lifecycle.kind === "active_trial";
  const isExpiredTrial = lifecycle.kind === "expired_trial";
  const needsVerification =
    (hasRecord && !lifecycle.isPro && !isExpiredTrial && license?.licenseKind !== "trial") ||
    lifecycle.kind === "verification_required" ||
    lifecycle.kind === "clock_repair_required";
  const message = lifecycle.message || (!hasRecord ? license?.message : undefined);
  const due = lifecycle.confirmationDueAtUnix
    ? new Date(lifecycle.confirmationDueAtUnix * 1000).toLocaleDateString()
    : null;

  const headline = active ? (
    isTrial ? (
      "Trial updates active"
    ) : (
      <>
        <span className="sr-only">Lifetime updates active on this device</span>
        <span aria-hidden="true">Lifetime updates active</span>
      </>
    )
  ) : needsVerification ? (
    "Update license needs verification"
  ) : isExpiredTrial ? (
    "Update trial expired"
  ) : (
    "Free public build"
  );
  const detail =
    lifecycle.kind === "active_lifetime_provisional"
      ? `Lifetime updates are active offline. Connect once${due ? ` after ${due}` : " when prompted"} to finalize the purchase.`
      : needsVerification
        ? "Connect once to verify this purchase."
        : active
          ? license.updatesUntil
            ? `Updates through ${license.updatesUntil}.`
            : "Bound to this device."
          : isExpiredTrial
            ? "The update trial has expired."
            : "Activate a key for signed in-app updates.";
  const plan = needsVerification
    ? "Lifetime updates — verification required"
    : isTrial
      ? "Trial updates — active"
      : isExpiredTrial
        ? "Trial updates — expired"
        : "Lifetime updates — active";

  return (
    <div data-update-license>
      <SettingsGroup title="Update license">
        <SettingRow
          label={headline}
          description={
            <>
              {detail}
              {message && (
                <span className="block" style={{ color: active ? "var(--rk-accent)" : "var(--rk-bad)" }}>
                  {message}
                </span>
              )}
            </>
          }
        >
          <div className="rk-sr__buttons">
            {needsVerification && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void verify()}>
                {busy ? "Verifying..." : "Verify purchase"}
              </Button>
            )}
            {hasRecord && (
              <>
                <span className="sr-only">Plan</span>
                <Badge tone="neutral">{plan}</Badge>
                <Button size="sm" variant="ghost" onClick={() => void remove()}>
                  Remove license
                </Button>
              </>
            )}
          </div>
        </SettingRow>
        {!hasRecord && (
          <SettingRow label="License key" description="Paste the key from your purchase email." stacked>
            <div className="rk-sr__inline">
              <Input
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void activate()}
                aria-label="Update license key"
                placeholder="VR-XXXX-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={!draftKey.trim() || busy || !deviceIdSettled}
                onClick={() => void activate()}
              >
                {busy ? "Activating..." : deviceIdSettled ? "Activate" : "Preparing..."}
              </Button>
              <Button size="sm" variant="primary" onClick={() => void openExternal(UPDATE_LICENSE_URL)}>
                Buy update license
              </Button>
            </div>
          </SettingRow>
        )}
      </SettingsGroup>
    </div>
  );
}
