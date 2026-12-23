import { useMemo, useReducer } from "react";
import { Button, Toggle } from "@rightkit/react-shell/react";
import {
  SettingRow,
  SettingsGroup,
  UpdatesControls,
  aboutSection,
  legalSection,
  useUpdates,
  type UpdatesLabels,
  type SettingsContext,
  type SettingsSection,
} from "@rightkit/settings-ui";
import {
  APP_VERSION,
  createViewRightUpdatesAdapter,
  hasPendingExternalUpdate,
  openPendingExternalUpdate,
} from "../state/updateLicense";
import { useSettings } from "@rightkit/document-core/settings/settings";

/** ViewRight keeps its own settings store; this exposes the one key the published sections read. */
function useRkContext(): SettingsContext {
  const { settings, update } = useSettings();
  return useMemo(() => {
    const apply = (patch: Record<string, unknown>) => {
      const { "updates.autoInstall": autoInstall, ...unknown } = patch;
      const keys = Object.keys(unknown);
      if (keys.length > 0) throw new Error(`ViewRight does not store these settings: ${keys.join(", ")}`);
      if (autoInstall !== undefined) update({ autoCheckUpdates: autoInstall === true });
    };
    return {
      values: { "updates.autoInstall": settings.autoCheckUpdates },
      set: async (key, value) => apply({ [key]: value }),
      patch: async (patch) => apply(patch),
      saving: false,
      error: null,
      clearError: () => {},
    };
  }, [settings.autoCheckUpdates, update]);
}

/** Renders a published section body under the ViewRight token map. */
function RkSection({ section, ctx, children }: { section: SettingsSection; ctx: SettingsContext; children?: React.ReactNode }) {
  return (
    <div className="vr-rk">
      {section.render(ctx)}
      {children}
    </div>
  );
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
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const client = useMemo(() => createViewRightUpdatesAdapter(refresh), []);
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
        {hasPendingExternalUpdate() && (
          <SettingRow label="Manual download" description="Install the signed public build yourself.">
            <Button size="sm" variant="secondary" onClick={() => void openPendingExternalUpdate()}>
              Download installer
            </Button>
          </SettingRow>
        )}
      </SettingsGroup>
    </div>
  );
}

/** Published aboutSection: ViewRight's brand card replaces the default card; panels hold the rest. */
export function AboutFrame({ card, panels }: { card: React.ReactNode; panels: React.ReactNode }) {
  const ctx = useRkContext();
  const section = useMemo(
    () => aboutSection({ appName: "ViewRight", version: APP_VERSION, card, panels }),
    [card, panels],
  );
  return <RkSection section={section} ctx={ctx} />;
}

/** Renders the published licenseSection body (status, verify, deactivate, activate, purchase rows) under the ViewRight token map. */
export function PublishedLicense({ section }: { section: SettingsSection }) {
  const ctx = useRkContext();
  return <RkSection section={section} ctx={ctx} />;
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
  const ctx = useRkContext();
  const section = useMemo(
    () => legalSection({ documents, acceptedAt, acceptedVersion, openExternal }),
    [documents, acceptedAt, acceptedVersion, openExternal],
  );
  return <RkSection section={section} ctx={ctx} />;
}
