import { useState } from "react";
import { toast } from "@rightkit/platform-ui/headless";
import { drainSessionSaves } from "../../app/useDocumentRuntimeEffects";
import { ModalShell } from "../../app/ModalShell";
import { purgeUserPaths } from "../../state/tauriBridge";
import { clearAllDiagnostics, collectDiagnosticsText } from "../../state/diagnostics";
import { useSettings } from "../settings";
import { Section, Segmented } from "../SettingsPanelControls";

export function PrivacySection({ onHistoryPurged }: { onHistoryPurged?: () => void } = {}) {
  const { settings, update } = useSettings();
  const [cleared, setCleared] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [purging, setPurging] = useState(false);
  const runPurge = async () => {
    setPurging(true);
    try {
      await drainSessionSaves();
      await purgeUserPaths();
      onHistoryPurged?.();
      toast("History cleared", "success");
    } catch {
      toast("Couldn't clear history", "error");
    } finally {
      setPurging(false);
      setConfirmPurge(false);
    }
  };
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
          className="vr-press vr-focus mr-2 rounded border border-line px-3 py-1.5 font-sans text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          Copy diagnostic log
        </button>
        <button
          type="button"
          onClick={() => {
            void clearAllDiagnostics().then(() => setCleared(true));
          }}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 font-sans text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          Clear diagnostic log
        </button>
        <button
          type="button"
          onClick={() => setConfirmPurge(true)}
          className="vr-press vr-focus ml-2 rounded border border-line px-3 py-1.5 font-sans text-xs text-muted hover:border-danger/60 hover:text-paper"
        >
          Clear all history
        </button>
        {copied && <span className="ml-3 font-mono text-xs text-copper-hi">copied</span>}
        {cleared && <span className="ml-3 font-mono text-xs text-copper-hi">cleared</span>}
      </Section>
      {confirmPurge && (
        <ModalShell label="Clear all history?" onClose={() => setConfirmPurge(false)} role="alertdialog">
          <p className="mb-1 font-serif text-lg font-semibold text-paper">Clear all history?</p>
          <p className="mb-5 text-sm text-muted">
            This removes recent files, the saved open-tab session and pinned files. Your settings are
            not changed.
          </p>
          <div className="flex justify-end gap-2 font-sans text-xs">
            <button
              type="button"
              onClick={() => setConfirmPurge(false)}
              className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={purging}
              onClick={() => void runPurge()}
              className="vr-press vr-focus rounded border border-danger/60 px-3 py-1.5 text-paper"
            >
              Clear history
            </button>
          </div>
        </ModalShell>
      )}
    </>
  );
}
