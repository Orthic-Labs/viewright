import { useMemo, type ReactNode } from "react";
import {
  SettingRow,
  SettingsGroup,
  licenseSection,
  useLicenseBootstrap,
  type LicenseLabels,
} from "@rightkit/settings-ui";
import { isLicensed, isPro, licenseMessage } from "@rightkit/license";
import { openExternal } from "@rightkit/document-core/state/tauriBridge";
import { UPDATE_LICENSE_URL, getLicenseClient } from "../../state/updateLicense";
import { PublishedLicense } from "../publishedSections";

/** Kind badges stay neutral; the "updates" claims below depend on the view's entitlement. */
const KIND = { trial: "Trial", term: "Term", lifetime: "Lifetime" } as const;

function licenseLabels(pro: boolean): LicenseLabels {
  return {
    sectionLabel: "Update license",
    statusLabel: "Update license",
    activeStatusLabel: "Update license",
    searchStatus: "Update license status",
    searchActivate: "Activate update license key",
    free: "Free public build",
    freeDetail: "Activate a key for signed in-app updates.",
    attention: "Update license — needs attention",
    expired: "Expired",
    trial: KIND.trial,
    subscription: KIND.term,
    lifetime: KIND.lifetime,
    activeDetail: (kind, until) => {
      if (!pro) return `${kind} license active on this device.`;
      if (kind === KIND.lifetime) return "Lifetime updates active on this device.";
      if (kind === KIND.trial) return `Trial updates active${until ? ` through ${until}` : ""}.`;
      return `Updates active${until ? ` through ${until}` : ""}.`;
    },
    expiredDetail: (kind, until) =>
      kind === KIND.trial
        ? "Update trial expired."
        : `Update license expired${until ? ` on ${until}` : ""}.`,
    deactivateTitle: "Remove this license",
    deactivateHint: "Frees this device so you can enter a different key.",
    deactivate: "Remove license",
    keyTitle: "License key",
    keyHint: "Paste the key from your purchase email.",
    keyAria: "Update license key",
    keyPlaceholder: "VR-XXXX-XXXX-XXXX",
    activate: "Activate",
    activating: "Activating...",
    purchaseTitle: "Need an update license?",
    purchase: "Buy update license",
    verifyTitle: "Update license check",
    verifyHint: "Connect once to verify this purchase.",
    verify: "Verify purchase",
  };
}

/**
 * ViewRight's update-license block: the published `licenseSection()` (`@rightkit/settings-ui` 0.7.2)
 * over the native licence client (the package trims the key, reads the status behind its own loading gate and
 * follows the client's change events). App-owned remainder, each piece with its reason:
 * the Disabled-build notice, the first read that gates the section (nothing renders until the view
 * is known), the non-Pro notice and the Pro-dependent active wording (label maps cannot see the
 * tier), and the label map. The webview holds no key or token: the key is a transient command input and
 * the view is the only state. Record: docs/rightkit-exceptions/README.md#update-and-licence-block.
 */
export function UpdateLicenseBlock() {
  // The bootstrap resolves the native client, reads the first view and follows its changes until unmount.
  const { client, view, setView, failure } = useLicenseBootstrap(getLicenseClient);

  const licensed = isLicensed(view);
  const pro = isPro(view);
  const section = useMemo(
    () =>
      client &&
      licenseSection({
        client,
        confirmDeactivate: false,
        purchaseUrl: UPDATE_LICENSE_URL,
        openExternal,
        tierLabels: { pro: "Pro" },
        onChange: setView,
        labels: licenseLabels(pro),
        planSlot:
          licensed && !pro ? (
            <SettingsGroup>
              <SettingRow
                label="License active, updates not included"
                description="This license does not include signed paid updates. Public patches stay available."
              />
            </SettingsGroup>
          ) : undefined,
      }),
    [client, licensed, pro, setView],
  );

  let body: ReactNode = null;
  if (failure) {
    body = (
      <SettingsGroup title="Update license">
        <SettingRow label="Update license" description={<span role="alert">{failure}</span>} />
      </SettingsGroup>
    );
  } else if (view?.mode === "disabled") {
    body = (
      <SettingsGroup title="Update license">
        <SettingRow label="Update license" description={licenseMessage("unconfigured")} />
      </SettingsGroup>
    );
  } else if (view && section) {
    body = <PublishedLicense section={section} />;
  }

  return (
    <div data-update-license aria-busy={!view && !failure ? true : undefined}>
      {body}
    </div>
  );
}
