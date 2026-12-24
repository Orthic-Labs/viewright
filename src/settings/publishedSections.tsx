import { useMemo } from "react";
import { Toggle } from "@rightkit/react-shell/react";
import {
  ManualDownloadRow,
  SettingRow,
  SettingsGroup,
  UpdatesControls,
  aboutSection,
  legalSection,
  useUpdates,
  type UpdatesLabels,
  type StaticSettingsSection,
} from "@rightkit/settings-ui";
import { APP_VERSION, createViewRightUpdatesAdapter } from "../state/updateLicense";
import { useSettings } from "@rightkit/document-core/settings/settings";

/** Renders a published section body under the ViewRight token map. */
function RkSection({ section }: { section: StaticSettingsSection }) {
  return <div className="vr-rk">{section.render()}</div>;
}

const UPDATE_LABELS: Partial<UpdatesLabels> = {
  version: (v) => `ViewRight ${v}`,
  checkNow: "Check for updates",
  checking: "Checking...",
  installUpdate: "Install & relaunch",
  installing: "Installing...",
  status: (s, fallback) => {
    switch (s.kind) {
      case "idle":
        return "Look for a newer release.";
      case "up_to_date":
        return "You’re up to date.";
      case "available":
        return s.eligible
          ? `ViewRight ${s.tier === "patch" ? "patch" : "update"} ${s.version} is ready.`
          : "An update license is required for this channel.";
      case "deferred":
        return `ViewRight ${s.version} is available as a manual download.`;
      case "ready":
        return "The update is installed. Restart ViewRight to finish.";
      default:
        return fallback;
    }
  },
};

/** Published UpdatesControls over ViewRight's update client: status sentence, no badge (rightkit item 10a). */
export function UpdatesPanel() {
  const { settings, update } = useSettings();
  const client = useMemo(() => createViewRightUpdatesAdapter(), []);
  const updates = useUpdates(client);
  return (
    <div className="vr-rk">
      <SettingsGroup>
        <SettingRow id="updates.status" label={`ViewRight ${APP_VERSION}`}>
          <UpdatesControls
            controller={updates}
            // The app is still open, so the restart after the install did not happen. Installing again
            // only asks for the restart once more.
            onRestart={updates.install}
            labels={UPDATE_LABELS}
            upgradeHint="Activate an update license below."
            showStatus
            showBadge={false}
          />
        </SettingRow>
        <SettingRow
          id="updates.auto"
          label="Automatic update checks"
          description="Look for new releases while ViewRight is running. Installs always wait for you."
        >
          <Toggle
            label="Automatic update checks"
            checked={settings.autoCheckUpdates}
            onChange={(v: boolean) => update({ autoCheckUpdates: v })}
          />
        </SettingRow>
        <ManualDownloadRow
          client={client}
          label="Manual download"
          description="Install the signed public build yourself."
          action="Download installer"
        />
      </SettingsGroup>
    </div>
  );
}

/** Published aboutSection: ViewRight's brand card replaces the default card; panels hold the rest. */
export function AboutFrame({ card, panels }: { card: React.ReactNode; panels: React.ReactNode }) {
  const section = useMemo(
    () => aboutSection({ appName: "ViewRight", version: APP_VERSION, card, panels }),
    [card, panels],
  );
  return <RkSection section={section} />;
}

/** Published legalSection: one row per legal document with the acceptance receipt as its description. */
export function LegalPanel({
  documents,
  acceptedAt,
  acceptedVersion,
  openExternal,
}: {
  documents: ReadonlyArray<{ title: string; url: string }>;
  acceptedAt: string | null;
  acceptedVersion: string | null;
  openExternal: (url: string) => void | Promise<void>;
}) {
  const section = useMemo(
    () => legalSection({ documents, acceptedAt, acceptedVersion, openExternal }),
    [documents, acceptedAt, acceptedVersion, openExternal],
  );
  return <RkSection section={section} />;
}
