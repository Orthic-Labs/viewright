import { useEffect, useRef, useState } from "react";
import { useSettings } from "./settings";
import { THEMES, themeById } from "./themes";
import { BUNDLED_FONTS, FONT_SIZES } from "./fonts";
import { clearTelemetry, getTelemetry, telemetryText } from "../state/telemetry";
import { openExternal } from "../state/bridge";

type SectionId =
  | "theme"
  | "typography"
  | "editor"
  | "privacy"
  | "updates"
  | "diagnostics"
  | "about";

const SECTION_TITLES: Record<SectionId, string> = {
  theme: "Theme",
  typography: "Typography",
  editor: "Editor",
  privacy: "Privacy",
  updates: "Updates",
  diagnostics: "Diagnostics",
  about: "About",
};

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState<SectionId>("theme");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          onClose();
          return;
        }
        if (e.key !== "Tab") return;

        const focusables = dialogRef.current
          ? Array.from(
              dialogRef.current.querySelectorAll<HTMLElement>(
                'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
              ),
            ).filter(
              (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
            )
          : [];
        if (!focusables.length) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="flex h-[80vh] max-h-[640px] w-[760px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-panel-2 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left nav */}
        <nav className="flex w-48 shrink-0 flex-col gap-1 border-r border-line bg-panel p-3">
          <div
            id="settings-title"
            className="mb-2 px-2 font-serif text-lg font-semibold text-paper"
          >
            Settings
          </div>
          <NavItem active={section === "theme"} onClick={() => setSection("theme")}>
            Theme
          </NavItem>
          <NavItem active={section === "typography"} onClick={() => setSection("typography")}>
            Typography
          </NavItem>
          <NavItem active={section === "editor"} onClick={() => setSection("editor")}>
            Editor
          </NavItem>
          <NavItem active={section === "privacy"} onClick={() => setSection("privacy")}>
            Privacy
          </NavItem>
          <NavItem active={section === "updates"} onClick={() => setSection("updates")}>
            Updates
          </NavItem>
          <NavItem active={section === "diagnostics"} onClick={() => setSection("diagnostics")}>
            Diagnostics
          </NavItem>
          <NavItem active={section === "about"} onClick={() => setSection("about")}>
            About
          </NavItem>
        </nav>

        {/* Section body */}
        <div className="min-w-0 flex-1 overflow-auto p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-paper">
              {SECTION_TITLES[section]}
            </h2>
            <button
              onClick={onClose}
              aria-label="Close settings"
              title="Close settings"
              className="vr-press vr-focus inline-flex h-8 w-8 items-center justify-center rounded font-mono text-sm text-muted hover:bg-panel-2 hover:text-paper"
            >
              &#x2715;
            </button>
          </div>
          {section === "theme" && <ThemeSection />}
          {section === "typography" && <TypographySection />}
          {section === "editor" && <EditorSection />}
          {section === "privacy" && <PrivacySection />}
          {section === "updates" && <UpdatesSection />}
          {section === "diagnostics" && <DiagnosticsSection />}
          {section === "about" && <AboutSection />}
        </div>
      </div>
    </div>
  );
}

function NavItem({
  active,
  onClick,
  children,
}: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`vr-press vr-focus rounded-md border px-2 py-1.5 text-left font-sans text-sm transition-colors ${
        active
          ? "border-line bg-panel-2 text-copper-hi"
          : "border-transparent text-paper/80 hover:border-line hover:bg-panel-2 hover:text-paper"
      }`}
    >
      {children}
    </button>
  );
}

function ThemeSection() {
  const { settings, update, reset } = useSettings();

  return (
    <>
      <Section title="Theme presets">
        <div className="grid grid-cols-3 gap-2">
          <ThemeSwatch
            active={settings.themeId === "auto"}
            onClick={() => update({ themeId: "auto" })}
            auto
          />
          {THEMES.map((t) => (
            <ThemeSwatch
              key={t.id}
              active={settings.themeId === t.id}
              onClick={() => update({ themeId: t.id })}
              themeId={t.id}
            />
          ))}
        </div>
      </Section>

      <Section title="Accent colors">
        <p className="mb-3 max-w-prose text-sm text-muted">
          Accent colors tune active states, highlights, and links while the theme keeps the app
          surfaces readable.
        </p>
        <div className="flex gap-6">
          <ColorField
            label="Primary accent"
            value={settings.customPrimary ?? activePrimary(settings.themeId)}
            onChange={(v) => update({ customPrimary: v })}
            onReset={settings.customPrimary ? () => update({ customPrimary: null }) : undefined}
          />
          <ColorField
            label="Secondary accent"
            value={settings.customSecondary ?? activeSecondary(settings.themeId)}
            onChange={(v) => update({ customSecondary: v })}
            onReset={settings.customSecondary ? () => update({ customSecondary: null }) : undefined}
          />
        </div>
      </Section>

      <button
        onClick={reset}
        className="vr-press vr-focus rounded px-2 py-1.5 font-mono text-xs text-muted-2 hover:bg-panel-2 hover:text-paper"
      >
        Reset to defaults
      </button>
    </>
  );
}

function TypographySection() {
  const { settings, update, reset } = useSettings();
  const isSystemFont = !BUNDLED_FONTS.some((f) => f.id === settings.fontFamily);
  const [systemDraft, setSystemDraft] = useState(isSystemFont ? settings.fontFamily : "");

  return (
    <>
      <Section title="App font">
        <p className="mb-3 max-w-prose text-sm text-muted">
          Applies to ViewRight's interface. Rendered documents keep their own typography.
        </p>
        <div className="flex flex-wrap gap-2">
          {BUNDLED_FONTS.map((f) => (
            <Chip
              key={f.id}
              active={settings.fontFamily === f.id}
              onClick={() => update({ fontFamily: f.id })}
            >
              <span style={{ fontFamily: f.stack }}>{f.name}</span>
            </Chip>
          ))}
          <Chip
            active={isSystemFont}
            onClick={() => systemDraft && update({ fontFamily: systemDraft })}
          >
            System…
          </Chip>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            value={systemDraft}
            onChange={(e) => setSystemDraft(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" && systemDraft && update({ fontFamily: systemDraft })
            }
            aria-label="System font family"
            placeholder="Type any installed font (e.g. Cascadia Code, Georgia)…"
            className="flex-1 rounded border border-line bg-ink px-2 py-1 font-mono text-xs text-paper outline-none focus:border-copper"
          />
          <button
            onClick={() => systemDraft && update({ fontFamily: systemDraft })}
            className="vr-press vr-focus rounded border border-line px-2 py-1 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
          >
            Apply
          </button>
        </div>
      </Section>

      <Section title="Size">
        <Segmented
          options={FONT_SIZES.map((s) => ({
            id: String(s.px),
            label: s.label,
            ariaLabel: `${s.label} reading size (${s.px}px)`,
          }))}
          value={String(settings.fontSizePx)}
          onChange={(v) => update({ fontSizePx: Number(v) })}
        />
      </Section>

      <Section title="Line height">
        <input
          type="range"
          aria-label="Reading line height"
          min={1.3}
          max={2.1}
          step={0.05}
          value={settings.lineHeight}
          onChange={(e) => update({ lineHeight: Number(e.target.value) })}
          className="w-full accent-[var(--copper)]"
        />
        <div className="mt-1 font-mono text-xs text-muted-2">{settings.lineHeight.toFixed(2)}</div>
      </Section>

      <Section title="Contrast">
        <Segmented
          options={[
            { id: "normal", label: "normal", ariaLabel: "Normal reading contrast" },
            { id: "high", label: "high", ariaLabel: "High reading contrast" },
          ]}
          value={settings.contrast}
          onChange={(v) => update({ contrast: v as "normal" | "high" })}
        />
      </Section>

      <button
        onClick={reset}
        className="vr-press vr-focus rounded px-2 py-1.5 font-mono text-xs text-muted-2 hover:bg-panel-2 hover:text-paper"
      >
        Reset to defaults
      </button>
    </>
  );
}

function EditorSection() {
  const { settings, update, reset } = useSettings();

  return (
    <>
      <Section title="Source size">
        <Segmented
          options={[
            { id: "11", label: "small", ariaLabel: "Small source editor size (11px)" },
            { id: "12", label: "normal", ariaLabel: "Normal source editor size (12px)" },
            { id: "14", label: "large", ariaLabel: "Large source editor size (14px)" },
            { id: "16", label: "x-large", ariaLabel: "Extra large source editor size (16px)" },
          ]}
          value={String(settings.sourceFontSizePx)}
          onChange={(v) => update({ sourceFontSizePx: Number(v) })}
        />
      </Section>

      <Section title="Spell check">
        <Segmented
          options={[
            { id: "on", label: "on", ariaLabel: "Spell check on" },
            { id: "off", label: "off", ariaLabel: "Spell check off" },
          ]}
          value={settings.spellcheck ? "on" : "off"}
          onChange={(v) => update({ spellcheck: v === "on" })}
        />
      </Section>

      <Section title="Word wrap">
        <Segmented
          options={[
            { id: "on", label: "on", ariaLabel: "Word wrap on" },
            { id: "off", label: "off", ariaLabel: "Word wrap off" },
          ]}
          value={settings.wordWrap ? "on" : "off"}
          onChange={(v) => update({ wordWrap: v === "on" })}
        />
      </Section>

      <Section title="Format on save" hint="Reindent Markdown & HTML source when you save.">
        <Segmented
          options={[
            { id: "on", label: "on", ariaLabel: "Format on save on" },
            { id: "off", label: "off", ariaLabel: "Format on save off" },
          ]}
          value={settings.formatOnSave ? "on" : "off"}
          onChange={(v) => update({ formatOnSave: v === "on" })}
        />
      </Section>

      <button
        onClick={reset}
        className="vr-press vr-focus rounded px-2 py-1.5 font-mono text-xs text-muted-2 hover:bg-panel-2 hover:text-paper"
      >
        Reset to defaults
      </button>
    </>
  );
}

function PrivacySection() {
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
          onClick={() => {
            void navigator.clipboard
              ?.writeText(telemetryText())
              .then(() => setCopied(true))
              .catch(() => {});
          }}
          className="vr-press vr-focus mr-2 rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          Copy diagnostic log
        </button>
        <button
          onClick={() => {
            clearTelemetry();
            setCleared(true);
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

function DiagnosticsSection() {
  const { settings } = useSettings();
  const [log, setLog] = useState(() => getTelemetry());
  const [copied, setCopied] = useState<"" | "copied" | "failed">("");

  const refresh = () => setLog(getTelemetry());
  const copyLog = async () => {
    try {
      await navigator.clipboard.writeText(telemetryText());
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(""), 1800);
  };
  // mailto bodies are length-limited and can't attach, so copy the log to the clipboard AND open a
  // prefilled email; the user pastes + sends from their own client. Nothing leaves the app itself.
  const emailLog = async () => {
    await copyLog();
    const subject = encodeURIComponent(
      `ViewRight diagnostics — ${typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev"}`,
    );
    const body = encodeURIComponent(
      "The diagnostics log has been copied to your clipboard — please paste it below this line, then send.\n\n----\n",
    );
    window.location.href = `mailto:hell@viewright.cc?subject=${subject}&body=${body}`;
  };
  const clear = () => {
    clearTelemetry();
    refresh();
  };

  if (settings.diagnostics === false) {
    return (
      <div className="space-y-3 text-sm text-muted">
        <p>
          Diagnostics logging is currently off (Privacy → diagnostics). Turn it on to capture loads,
          document timings, and errors here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-sm text-muted">
      <p>
        A local log of loads, document timings, and errors — stays on your machine. Use it to report
        a problem: it never sends on its own; “Email to support” copies the log and opens a
        prefilled message you send yourself.
      </p>
      <div className="flex flex-wrap gap-2 font-mono text-xs">
        <button
          onClick={emailLog}
          className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30"
        >
          Email to support
        </button>
        <button
          onClick={copyLog}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-copper hover:text-copper-hi"
        >
          {copied === "copied" ? "Copied ✓" : copied === "failed" ? "Copy failed" : "Copy log"}
        </button>
        <button
          onClick={refresh}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-copper hover:text-copper-hi"
        >
          Refresh
        </button>
        <button
          onClick={clear}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-red-500/60 hover:text-paper"
        >
          Clear log
        </button>
      </div>
      <div className="max-h-72 overflow-auto rounded border border-line bg-ink/40 p-2 font-mono text-[11px] leading-relaxed text-muted-2 select-text">
        {log.length === 0 ? (
          <p className="text-muted-2">No diagnostics recorded yet.</p>
        ) : (
          [...log].reverse().map((e, i) => (
            <p key={`${e.t}-${i}`} className="whitespace-pre-wrap break-words">
              <span className="text-muted">{e.t.slice(11, 19)}</span>{" "}
              <span className="text-copper-hi">{e.kind}</span> {e.msg}
              {e.detail ? ` — ${e.detail}` : ""}
            </p>
          ))
        )}
      </div>
    </div>
  );
}

type UpdateState =
  | "idle"
  | "checking"
  | "current"
  | "available"
  | "installing"
  | "failed"
  | "license-required";
type LicenseStatus = "none" | "active" | "invalid" | "failed";
type StoredUpdateLicense = {
  activatedAt?: string;
  deviceId: string;
  key: string;
  licenseId?: string;
  message?: string;
  status: LicenseStatus;
  updatesUntil?: string | null;
};

const LICENSE_STORE_KEY = "vr.updateLicense.v1";
const DEVICE_STORE_KEY = "vr.deviceId.v1";
const LICENSE_ACTIVATE_URL = "https://viewright.cc/api/licenses/activate";
const UPDATE_LICENSE_URL = "https://viewright.cc/updates";

function deviceId(): string {
  try {
    const stored = localStorage.getItem(DEVICE_STORE_KEY);
    if (stored) return stored;
    const generated =
      crypto.randomUUID?.() ?? `device-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    localStorage.setItem(DEVICE_STORE_KEY, generated);
    return generated;
  } catch {
    return "device-unavailable";
  }
}

function loadUpdateLicense(): StoredUpdateLicense | null {
  try {
    const raw = localStorage.getItem(LICENSE_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredUpdateLicense>;
    if (!parsed.key) return null;
    return {
      deviceId: parsed.deviceId || deviceId(),
      key: parsed.key,
      status: parsed.status ?? "none",
      activatedAt: parsed.activatedAt,
      licenseId: parsed.licenseId,
      message: parsed.message,
      updatesUntil: parsed.updatesUntil,
    };
  } catch {
    return null;
  }
}

function saveUpdateLicense(license: StoredUpdateLicense | null) {
  try {
    if (license) localStorage.setItem(LICENSE_STORE_KEY, JSON.stringify(license));
    else localStorage.removeItem(LICENSE_STORE_KEY);
  } catch {
    /* ignore */
  }
}

function licenseHeaders(license: StoredUpdateLicense | null): HeadersInit | undefined {
  if (!license?.key || license.status !== "active") return undefined;
  return {
    Authorization: `Bearer ${license.key}`,
    "X-ViewRight-App": "viewright",
    "X-ViewRight-Device": license.deviceId,
    "X-ViewRight-License": license.key,
  };
}

async function runUpdaterCheck(
  license: StoredUpdateLicense | null,
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
) {
  setUpdateState("checking");
  try {
    const [{ check }, { relaunch }] = await Promise.all([
      import("@tauri-apps/plugin-updater"),
      import("@tauri-apps/plugin-process"),
    ]);
    const headers = licenseHeaders(license);
    const update = await check(headers ? { headers } : undefined);
    if (update) {
      setLatestVersion(update.version);
      setUpdateState("installing");
      await update.downloadAndInstall(undefined, headers ? { headers } : undefined);
      await relaunch();
      return;
    }
    setUpdateState("current");
  } catch {
    try {
      await checkGithubReleaseFallback(setLatestVersion, setUpdateState);
    } catch {
      setUpdateState("failed");
    }
  }
}

async function activateUpdateLicense(key: string): Promise<StoredUpdateLicense> {
  const trimmed = key.trim();
  const id = deviceId();
  const response = await fetch(LICENSE_ACTIVATE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      app: "viewright",
      deviceId: id,
      licenseKey: trimmed,
      version: APP_VERSION,
    }),
  });
  if (!response.ok) {
    return {
      deviceId: id,
      key: trimmed,
      message:
        response.status === 404
          ? "Activation server is not live yet."
          : `Activation failed (${response.status}).`,
      status: "failed",
    };
  }
  const body = (await response.json()) as {
    licenseId?: string;
    message?: string;
    ok?: boolean;
    status?: string;
    updatesUntil?: string | null;
  };
  if (!body.ok && body.status !== "active") {
    return {
      deviceId: id,
      key: trimmed,
      message: body.message || "License key was not accepted.",
      status: "invalid",
    };
  }
  return {
    activatedAt: new Date().toISOString(),
    deviceId: id,
    key: trimmed,
    licenseId: body.licenseId,
    message: body.message,
    status: "active",
    updatesUntil: body.updatesUntil ?? null,
  };
}

function UpdatesSection() {
  const { settings, update } = useSettings();
  const [license, setLicense] = useState<StoredUpdateLicense | null>(() => loadUpdateLicense());
  const [draftKey, setDraftKey] = useState(() => loadUpdateLicense()?.key ?? "");
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>("idle");
  const [latestVersion, setLatestVersion] = useState("");

  const activate = async () => {
    if (!draftKey.trim()) return;
    setLicenseBusy(true);
    try {
      const next = await activateUpdateLicense(draftKey);
      saveUpdateLicense(next);
      setLicense(next);
    } catch {
      const failed = {
        deviceId: deviceId(),
        key: draftKey.trim(),
        message: "Could not reach the activation server.",
        status: "failed" as const,
      };
      saveUpdateLicense(failed);
      setLicense(failed);
    } finally {
      setLicenseBusy(false);
    }
  };

  const clearLicense = () => {
    saveUpdateLicense(null);
    setLicense(null);
    setDraftKey("");
  };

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
                  : "A one-device update license unlocks direct signed app updates. The app itself keeps working without one."}
              </p>
            </div>
            <button
              onClick={() => void openExternal(UPDATE_LICENSE_URL)}
              className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 font-mono text-xs text-copper-hi hover:bg-copper/30"
            >
              Buy update license
            </button>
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
              onClick={() => void activate()}
              disabled={!draftKey.trim() || licenseBusy}
              className="vr-press vr-focus rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi disabled:cursor-not-allowed disabled:opacity-50"
            >
              {licenseBusy ? "Activating..." : "Activate"}
            </button>
            {license && (
              <button
                onClick={clearLicense}
                className="vr-press vr-focus rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-red-500/60 hover:text-paper"
              >
                Remove
              </button>
            )}
          </div>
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
            onClick={() => void runUpdaterCheck(license, setLatestVersion, setUpdateState)}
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
            <span className="text-copper-hi">No newer release found.</span>
          )}
          {updateState === "available" && (
            <span className="text-copper-hi">Update {latestVersion} opened in your browser.</span>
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

function AboutSection() {
  return (
    <div className="space-y-3 text-sm text-muted">
      <p className="font-serif text-2xl text-paper">
        View<span className="text-copper">Right</span>
      </p>
      <p>
        A local-first document and image workstation for reading, editing, and inspecting files on
        your own machine.
      </p>
      <div className="space-y-1 font-mono text-xs text-muted-2">
        <p>Version {APP_VERSION} · Tauri 2 · fully offline</p>
        {/* Per-build stamp (git SHA + build time) so you can confirm exactly which build is installed. */}
        <p className="select-text">
          Build {typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev"}
        </p>
        <p>License: Proprietary Evaluation License</p>
        <p>
          Support:{" "}
          <a
            className="text-copper-hi underline-offset-4 hover:underline"
            href="mailto:hello@viewright.cc"
          >
            hello@viewright.cc
          </a>
        </p>
        <p>
          Website:{" "}
          <a
            className="text-copper-hi underline-offset-4 hover:underline"
            href="https://viewright.cc"
          >
            viewright.cc
          </a>
        </p>
      </div>
    </div>
  );
}

async function checkGithubReleaseFallback(
  setLatestVersion: (version: string) => void,
  setUpdateState: (state: UpdateState) => void,
) {
  const response = await fetch("https://api.github.com/repos/adrdsouza/viewright/releases/latest", {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (response.status === 404) {
    setUpdateState("current");
    return;
  }
  if (!response.ok) throw new Error(`release check failed: ${response.status}`);
  const latest = (await response.json()) as { tag_name?: string; html_url?: string };
  const tag = latest.tag_name ?? "";
  setLatestVersion(tag);
  if (isNewerVersion(tag, APP_VERSION)) {
    setUpdateState("available");
    if (latest.html_url) await openExternal(latest.html_url);
  } else {
    setUpdateState("current");
  }
}

const APP_VERSION = "0.1.0";

function isNewerVersion(candidate: string, current: string): boolean {
  const parse = (value: string) =>
    value
      .trim()
      .replace(/^v/i, "")
      .split(/[.-]/)
      .slice(0, 3)
      .map((part) => Number(part.replace(/\D.*$/, "")) || 0);
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) > (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return false;
  }
  return false;
}

function activePrimary(themeId: string): string {
  return themeId === "auto"
    ? themeById("viewright-paper").tokens.primary
    : themeById(themeId).tokens.primary;
}
function activeSecondary(themeId: string): string {
  return themeId === "auto"
    ? themeById("viewright-paper").tokens.secondary
    : themeById(themeId).tokens.secondary;
}

function Section({
  title,
  hint,
  children,
}: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">
        {title}
      </div>
      {hint && <div className="mb-2 -mt-1 text-xs text-muted-2">{hint}</div>}
      {children}
    </div>
  );
}

function Segmented({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: string; label: string; ariaLabel?: string }>;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-md border border-line p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          aria-label={o.ariaLabel}
          onClick={() => onChange(o.id)}
          className={`vr-press vr-focus min-h-7 rounded px-3 py-1 font-mono text-xs ${
            value === o.id
              ? "bg-panel-2 text-paper ring-1 ring-copper/60"
              : "text-muted hover:text-paper"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ThemeSwatch({
  themeId,
  auto,
  active,
  onClick,
}: { themeId?: string; auto?: boolean; active: boolean; onClick: () => void }) {
  const t = themeId ? themeById(themeId).tokens : null;
  const label = auto ? "Auto (system)" : themeById(themeId!).name;
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`flex flex-col gap-1.5 rounded-lg border p-2 text-left transition-colors ${active ? "border-copper" : "border-line hover:border-muted-2"}`}
    >
      <div
        className="flex h-10 items-center gap-1 rounded px-2"
        style={{ background: auto ? "linear-gradient(90deg,#121417 50%,#F7F4EE 50%)" : t!.ink }}
      >
        {!auto && (
          <>
            <span className="h-3 w-3 rounded-full" style={{ background: t!.primary }} />
            <span className="h-3 w-3 rounded-full" style={{ background: t!.secondary }} />
            <span className="ml-auto h-2 w-6 rounded" style={{ background: t!.line }} />
          </>
        )}
      </div>
      <span className={`font-mono text-[10px] ${active ? "text-paper" : "text-muted"}`}>
        {label}
      </span>
    </button>
  );
}

function ColorField({
  label,
  value,
  onChange,
  onReset,
}: { label: string; value: string; onChange: (v: string) => void; onReset?: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${label} color`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-7 cursor-pointer rounded border border-line bg-transparent"
      />
      <div className="flex flex-col">
        <span className="font-mono text-xs text-paper">{label}</span>
        <span className="font-mono text-[10px] text-muted-2">
          {value}
          {onReset && (
            <button
              onClick={onReset}
              aria-label={`Reset ${label}`}
              className="vr-focus ml-2 rounded px-1 underline hover:text-paper"
            >
              reset
            </button>
          )}
        </span>
      </div>
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={typeof children === "string" ? children : undefined}
      className={`rounded-full border px-3 py-1 text-xs transition-colors ${active ? "border-copper text-paper" : "border-line text-muted hover:border-muted-2 hover:text-paper"}`}
    >
      {children}
    </button>
  );
}
