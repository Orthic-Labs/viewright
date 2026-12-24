import {
  SettingRow,
  SettingsGroup,
  licenseSection,
  type LicenseLabels,
} from "@rightkit/settings-ui";
import { openExternal } from "@rightkit/document-core/state/tauriBridge";
import { UPDATE_LICENSE_URL, getLicenseClient } from "../../state/updateLicense";

/** Kind badges stay neutral; the "updates" claims below depend on the view's entitlement. */
const KIND = { trial: "Trial", term: "Term", lifetime: "Lifetime" } as const;

const LABELS: LicenseLabels = {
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
  activeDetail: (kind, until, pro) => {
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

/**
 * ViewRight's update-license block: the published `licenseSection()` (`@rightkit/settings-ui`) over the native
 * licence client, held back until the first read. The package chooses between the failure notice, the disabled-build
 * notice and the licence rows; ViewRight supplies the wording, the non-Pro notice and the wrapper markup. The webview
 * holds no key or token: the key is a transient command input and the view is the only state.
 */
const SECTION = licenseSection({
  client: getLicenseClient,
  firstRead: {
    frame: ({ state, body }) => (
      <div data-update-license aria-busy={state === "loading" ? true : undefined}>
        {state === "ready" ? <div className="vr-rk">{body}</div> : body}
      </div>
    ),
  },
  confirmDeactivate: false,
  purchaseUrl: UPDATE_LICENSE_URL,
  openExternal,
  tierLabels: { pro: "Pro" },
  labels: LABELS,
  plan: ({ licensed, pro }) =>
    licensed && !pro ? (
      <SettingsGroup>
        <SettingRow
          label="License active, updates not included"
          description="This license does not include signed paid updates. Public patches stay available."
        />
      </SettingsGroup>
    ) : undefined,
});

export function UpdateLicenseBlock() {
  return <>{SECTION.render()}</>;
}
