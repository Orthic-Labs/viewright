import { useState } from "react";
import { clearAllDiagnostics, collectDiagnosticsText } from "../../state/diagnostics";
import { useSettings } from "../settings";
import { Section, Segmented } from "../SettingsPanelControls";

export function PrivacySection() {
  const { settings, update } = useSettings();
  const [cleared, setCleared] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Section title="Session restore">
        <p className="mb-3 max-w-prose text-sm text-muted">
          Reopen file-backed tabs from the previous desktop session. Untitled scratch notes are
          still saved locally as drafts.
        </p>
        <Segmented
          options={[
            { id: "on", label: "on", ariaLabel: "Session restore on" },
            { id: "off", label: "off", ariaLabel: "Session restore off" },
          ]}
          value={settings.restoreSession ? "on" : "off"}
          onChange={(v) => update({ restoreSession: v === "on" })}
        />
      </Section>
      <Section title="Diagnostic log">
        <p className="mb-3 max-w-prose text-sm text-muted">
          ViewRight keeps a small local log of loads, document timings, and errors to help diagnose
          a crash or stuck launch. It is stored only on this device and is never sent anywhere. You
          can turn it off, copy it, or clear what’s stored now.
        </p>
        <Segmented
          options={[
            { id: "on", label: "on", ariaLabel: "Diagnostics on" },
            { id: "off", label: "off", ariaLabel: "Diagnostics off" },
          ]}
          value={settings.diagnostics ? "on" : "off"}
          onChange={(v) => update({ diagnostics: v === "on" })}
        />
      </Section>
      <Section title="Stored data">
        <button
          type="button"
          onClick={() => {
            void collectDiagnosticsText()
              .then((text) => navigator.clipboard?.writeText(text))
              .then(() => setCopied(true))
              .catch(() => {
                // Clipboard access is permission-gated; leaving the log on screen is sufficient.
              });
          }}
          className="vr-press vr-focus mr-2 rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          Copy diagnostic log
        </button>
        <button
          type="button"
          onClick={() => {
            void clearAllDiagnostics().then(() => setCleared(true));
          }}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          Clear diagnostic log
        </button>
        {copied && <span className="ml-3 font-mono text-xs text-copper-hi">copied</span>}
        {cleared && <span className="ml-3 font-mono text-xs text-copper-hi">cleared</span>}
      </Section>
    </>
  );
}
