import { useEffect, useState } from "react";
import { openExternal } from "../../state/tauriBridge";
import {
  UPDATE_LICENSE_URL,
  type UpdateTier,
  activateUpdateLicense,
  cachedUpdateLicense,
  checkForUpdate,
  deviceId,
  deviceIdReadyOrTimeout,
  installPendingUpdate,
  lastUpdateCheckedAt,
  loadUpdateLicense,
  openPendingExternalUpdate,
  relativeTimeFrom,
  saveUpdateLicense,
  type StoredUpdateLicense,
  type UpdateState,
} from "../../state/updateLicense";
import { useSettings } from "../settings";
import { Section, Segmented } from "../SettingsPanelControls";

export function UpdatesSection() {
  const { settings, update } = useSettings();
  const [license, setLicense] = useState<StoredUpdateLicense | null>(() => cachedUpdateLicense());
  const [draftKey, setDraftKey] = useState(() => cachedUpdateLicense()?.key ?? "");
  const [licenseBusy, setLicenseBusy] = useState(false);
  // Gates the Activate button until the OS-keyring device-id reconcile settles (or times out) —
  // a fast paste-and-click must not activate against a throwaway sync UUID that's about to be
  // replaced by the durable keyring value (V-A).
  const [deviceIdSettled, setDeviceIdSettled] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>("idle");
  const [latestVersion, setLatestVersion] = useState("");
  const [latestTier, setLatestTier] = useState<UpdateTier | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadUpdateLicense().then((next) => {
      if (cancelled) return;
      setLicense(next);
      setDraftKey((current) => current || next?.key || "");
    });
    // 3s timeout mirrors deviceIdReadyOrTimeout()'s own bound — a keyring-unavailable browser/QA
    // build must not brick the button forever.
    void deviceIdReadyOrTimeout(3000).then(() => {
      if (!cancelled) setDeviceIdSettled(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activate = async () => {
    if (!draftKey.trim()) return;
    setLicenseBusy(true);
    try {
      const next = await activateUpdateLicense(draftKey);
      if (next.status === "active") {
        await saveUpdateLicense(next);
      }
      setLicense(next);
    } catch {
      const failed = {
        deviceId: deviceId(),
        key: draftKey.trim(),
        message: "Could not reach the activation server.",
        status: "failed" as const,
      };
      setLicense(failed);
    } finally {
      setLicenseBusy(false);
    }
  };

  const clearLicense = async () => {
    await saveUpdateLicense(null);
    setLicense(null);
    setDraftKey("");
  };

  const activeLicense = license?.status === "active";

  return (
    <div className="space-y-5 text-sm text-muted">
      <Section title="Update license">
        <div className="rounded border border-line bg-panel/50 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-sans text-sm font-semibold text-paper">
                {license?.status === "active"
                  ? "Lifetime updates active on this device"
                  : "Free public build"}
              </p>
              <p className="mt-1 text-xs text-muted">
                {license?.status === "active"
                  ? `License is bound to this device${license.updatesUntil ? ` through ${license.updatesUntil}` : " for lifetime updates"}.`
                  : "An update license unlocks signed in-app updates (your plan's device limit applies). The app itself keeps working without one."}
              </p>
            </div>
            {activeLicense ? null : (
              <button
                type="button"
                onClick={() => void openExternal(UPDATE_LICENSE_URL)}
                className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 font-mono text-xs text-copper-hi hover:bg-copper/30"
              >
                Buy update license
              </button>
            )}
          </div>
          {license?.message && (
            <p
              className={
                license.status === "active"
                  ? "mb-2 font-mono text-xs text-copper-hi"
                  : "mb-2 font-mono text-xs text-red-300"
              }
            >
              {license.message}
            </p>
          )}
          {activeLicense ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-paper">Plan</span>
                <span className="rounded bg-ink px-2 py-1 font-mono text-xs text-paper">
                  Lifetime updates — active
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-paper">Manage</span>
                <button
                  type="button"
                  onClick={() => void clearLicense()}
                  className="vr-press vr-focus rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-red-500/60 hover:text-paper"
                >
                  Remove license
                </button>
              </div>
            </div>
          ) : (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <input
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void activate()}
                aria-label="Update license key"
                placeholder="VR-XXXX-XXXX-XXXX"
                className="min-w-0 flex-1 rounded border border-line bg-ink px-2 py-1.5 font-mono text-xs text-paper outline-none focus:border-copper"
              />
              <button
                type="button"
                onClick={() => void activate()}
                disabled={!draftKey.trim() || licenseBusy || !deviceIdSettled}
                className="vr-press vr-focus rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi disabled:cursor-not-allowed disabled:opacity-50"
              >
                {licenseBusy ? "Activating..." : deviceIdSettled ? "Activate" : "Preparing..."}
              </button>
            </div>
          )}
        </div>
      </Section>

      <Section title="Update checks">
        <div className="mb-3">
          <Segmented
            options={[
              { id: "on", label: "on", ariaLabel: "Automatic update checks on" },
              { id: "off", label: "off", ariaLabel: "Automatic update checks off" },
            ]}
            value={settings.autoCheckUpdates ? "on" : "off"}
            onChange={(v) => update({ autoCheckUpdates: v === "on" })}
          />
          <p className="mt-2 max-w-prose text-xs text-muted-2">
            Automatic checks look for updates while ViewRight is running. Install/relaunch remains
            your choice.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <button
            type="button"
            onClick={() =>
              void checkForUpdate(license, setLatestVersion, setUpdateState, setLatestTier)
            }
            disabled={updateState === "checking" || updateState === "installing"}
            className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-copper hover:text-copper-hi disabled:cursor-wait disabled:opacity-60"
          >
            {updateState === "checking"
              ? "Checking..."
              : updateState === "installing"
                ? "Installing..."
                : "Check for updates"}
          </button>
          {updateState === "current" && (
            <span className="text-copper-hi">
              No newer release found.
              {lastUpdateCheckedAt() != null
                ? ` Last checked ${relativeTimeFrom(lastUpdateCheckedAt() as number)}.`
                : ""}
            </span>
          )}
          {updateState === "available" && (
            <>
              <span className="text-copper-hi">
                ViewRight {latestTier === "patch" ? "patch" : "update"} {latestVersion} is ready.
              </span>
              <button
                type="button"
                onClick={() => void installPendingUpdate(license, setUpdateState)}
                className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-copper hover:text-copper-hi"
              >
                Install &amp; relaunch
              </button>
            </>
          )}
          {updateState === "available-external" && (
            <>
              <span className="text-copper-hi">
                ViewRight {latestVersion} is available as a manual download.
              </span>
              <button
                type="button"
                onClick={() => void openPendingExternalUpdate()}
                className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-copper hover:text-copper-hi"
              >
                Download public installer
              </button>
            </>
          )}
          {updateState === "installing" && (
            <span className="text-copper-hi">Installing {latestVersion}...</span>
          )}
          {updateState === "license-required" && (
            <span className="text-red-300">An update license is required for this channel.</span>
          )}
          {updateState === "failed" && (
            <span className="text-red-300">Couldn't check releases.</span>
          )}
        </div>
      </Section>
    </div>
  );
}
