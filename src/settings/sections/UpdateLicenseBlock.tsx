import { useEffect, useState } from "react";
import { Badge, Button, Input } from "@rightkit/react-shell/react";
import { SettingRow, SettingsGroup } from "@rightkit/settings-ui";
import {
  LicenseClientError,
  isLicensed,
  isPro,
  licenseMessage,
  lifecycleNeedsOnlineRefresh,
  type LicenseView,
} from "@rightkit/license";
import { openExternal } from "../../state/tauriBridge";
import { UPDATE_LICENSE_URL, getLicenseClient } from "../../state/updateLicense";

const errorText = (error: unknown, fallback: string) =>
  error instanceof LicenseClientError && error.message ? error.message : fallback;

const formatDate = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString() : null);

/**
 * ViewRight's update-license activation over the shell's native licence commands. It stays
 * app-owned because the published `licenseSection()` (`@rightkit/settings-ui` 0.6.1) renders status
 * from a renderer-held record and has no LicenseView input or verify action. The webview holds no
 * key or token: the key is a transient command input and the view is the only state.
 * Record: docs/rightkit-exceptions/M12.md#m12-update-license-block.
 */
export function UpdateLicenseBlock() {
  const [view, setView] = useState<LicenseView | null>(null);
  const [draftKey, setDraftKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
    void (async () => {
      try {
        const client = await getLicenseClient();
        let next = await client.status();
        // A legacy record without a signed token needs one online step; do it once, silently.
        if (next.lifecycle === "migration_required") {
          try {
            next = (await client.refresh()).view;
          } catch {
            // Keep the native verdict; "Verify purchase" offers a retry.
          }
        }
        if (cancelled) return;
        setView(next);
        const release = await client.onChange(
          (changed) => !cancelled && setView(changed),
          () => undefined,
        );
        if (cancelled) release();
        else stop = release;
      } catch (error) {
        if (!cancelled) setNotice(errorText(error, licenseMessage("unknown")));
      }
    })();
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  const activate = async () => {
    const key = draftKey.trim();
    if (!key) return;
    setBusy(true);
    setNotice(null);
    try {
      setView(await (await getLicenseClient()).activate(key));
      setDraftKey("");
    } catch (error) {
      setNotice(errorText(error, "Could not activate this license."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setNotice(null);
    try {
      setView(await (await getLicenseClient()).deactivate());
      setDraftKey("");
    } catch (error) {
      setNotice(errorText(error, "Could not remove this license."));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const { view: next, outcome } = await (await getLicenseClient()).refresh();
      setView(next);
      if (outcome === "stale") setNotice(licenseMessage("networkUnavailable"));
      else if (outcome === "clockRefused") setNotice(licenseMessage("clockRollback"));
    } catch (error) {
      // A failed verification (offline, server) keeps the previous verdict and only surfaces the message.
      setNotice(errorText(error, licenseMessage("verifyFailed")));
    } finally {
      setBusy(false);
    }
  };

  const disabled = view?.mode === "disabled";
  const lifecycle = view?.lifecycle ?? "unlicensed";
  const hasRecord = !!view && !disabled && lifecycle !== "unlicensed";
  const licensed = isLicensed(view);
  const pro = isPro(view);
  const active = licensed && pro;
  const notEligible = licensed && !pro;
  const isTrial = lifecycle === "trial" || (active && view?.kind === "trial");
  const isLifetime =
    !isTrial &&
    (lifecycle === "lifetime" || lifecycle === "lifetime_provisional" || view?.kind === "lifetime");
  const isExpiredTrial = lifecycle === "expired_trial";
  const needsVerification = hasRecord && (lifecycleNeedsOnlineRefresh(lifecycle) || lifecycle === "grace");
  const viewMessage = view ? licenseMessage(view.message) : "";
  const message = notice || viewMessage || null;
  const due = formatDate(view?.confirmationDueAt ?? null);
  const until = formatDate(view?.validUntil ?? null);

  const headline = active ? (
    isTrial ? (
      "Trial updates active"
    ) : isLifetime ? (
      <>
        <span className="sr-only">Lifetime updates active on this device</span>
        <span aria-hidden="true">Lifetime updates active</span>
      </>
    ) : (
      "Updates active"
    )
  ) : notEligible ? (
    "License active, updates not included"
  ) : needsVerification ? (
    "Update license needs verification"
  ) : isExpiredTrial ? (
    "Update trial expired"
  ) : lifecycle === "expired" ? (
    "Update license expired"
  ) : lifecycle === "revoked" ? (
    "Update license revoked"
  ) : hasRecord ? (
    "Update license not valid"
  ) : (
    "Free public build"
  );
  const detail =
    lifecycle === "lifetime_provisional"
      ? `Lifetime updates are active offline. Connect once${due ? ` after ${due}` : " when prompted"} to finalize the purchase.`
      : lifecycle === "grace"
        ? "Updates are active offline. Connect once to refresh this license."
        : needsVerification
          ? "Connect once to verify this purchase."
          : notEligible
            ? "This license does not include signed paid updates. Public patches stay available."
            : active
              ? until
                ? `Updates through ${until}.`
                : "Bound to this device."
              : isExpiredTrial
                ? "The update trial has expired."
                : hasRecord
                  ? "Remove this license to enter a different key."
                  : disabled
                    ? "Licensing is not available in this build."
                    : "Activate a key for signed in-app updates.";
  const plan = needsVerification
    ? "Update license — verification required"
    : isTrial
      ? "Trial updates — active"
      : isExpiredTrial
        ? "Trial updates — expired"
        : notEligible
          ? "License — no paid updates"
          : isLifetime
            ? "Lifetime updates — active"
            : active
              ? "Term updates — active"
              : "Update license — inactive";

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
              <Button size="sm" variant="ghost" disabled={busy || view?.busy} onClick={() => void verify()}>
                {busy ? "Verifying..." : "Verify purchase"}
              </Button>
            )}
            {hasRecord && (
              <>
                <span className="sr-only">Plan</span>
                <Badge tone="neutral">{plan}</Badge>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove()}>
                  Remove license
                </Button>
              </>
            )}
          </div>
        </SettingRow>
        {!hasRecord && !disabled && (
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
                disabled={!draftKey.trim() || busy || view?.busy}
                onClick={() => void activate()}
              >
                {busy ? "Activating..." : "Activate"}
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
