import { useState } from "react";
import { useSettings } from "./settings";
import { THEMES, themeById } from "./themes";
import { BUNDLED_FONTS, FONT_SIZES } from "./fonts";
import { clearTelemetry, telemetryText } from "../state/telemetry";

type SectionId = "appearance" | "privacy" | "about";

const SECTION_TITLES: Record<SectionId, string> = { appearance: "Appearance", privacy: "Privacy", about: "About" };

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState<SectionId>("appearance");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="flex h-[80vh] max-h-[640px] w-[760px] overflow-hidden rounded-xl border border-line bg-panel-2 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left nav */}
        <nav className="flex w-48 shrink-0 flex-col gap-1 border-r border-line bg-panel p-3">
          <div className="mb-2 px-2 font-serif text-lg font-semibold text-paper">Settings</div>
          <NavItem active={section === "appearance"} onClick={() => setSection("appearance")}>
            Appearance
          </NavItem>
          <NavItem active={section === "privacy"} onClick={() => setSection("privacy")}>
            Privacy
          </NavItem>
          <NavItem active={section === "about"} onClick={() => setSection("about")}>
            About
          </NavItem>
        </nav>

        {/* Section body */}
        <div className="min-w-0 flex-1 overflow-auto p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-paper">{SECTION_TITLES[section]}</h2>
            <button onClick={onClose} className="rounded p-1 font-mono text-sm text-muted hover:text-paper">
              &#x2715;
            </button>
          </div>
          {section === "appearance" && <AppearanceSection />}
          {section === "privacy" && <PrivacySection />}
          {section === "about" && <AboutSection />}
        </div>
      </div>
    </div>
  );
}

function NavItem({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded px-2 py-1.5 text-left font-sans text-sm ${
        active ? "bg-ink/50 text-copper-hi" : "text-paper/80 hover:bg-ink/30"
      }`}
    >
      {children}
    </button>
  );
}

function AppearanceSection() {
  const { settings, update, reset } = useSettings();
  const isSystemFont = !BUNDLED_FONTS.some((f) => f.id === settings.fontFamily);
  const [systemDraft, setSystemDraft] = useState(isSystemFont ? settings.fontFamily : "");

  return (
    <>
      <Section title="Theme">
        <div className="grid grid-cols-3 gap-2">
          <ThemeSwatch active={settings.themeId === "auto"} onClick={() => update({ themeId: "auto" })} auto />
          {THEMES.map((t) => (
            <ThemeSwatch key={t.id} active={settings.themeId === t.id} onClick={() => update({ themeId: t.id })} themeId={t.id} />
          ))}
        </div>
      </Section>

      <Section title="Accent colors">
        <div className="flex gap-6">
          <ColorField
            label="Primary"
            value={settings.customPrimary ?? activePrimary(settings.themeId)}
            onChange={(v) => update({ customPrimary: v })}
            onReset={settings.customPrimary ? () => update({ customPrimary: null }) : undefined}
          />
          <ColorField
            label="Secondary"
            value={settings.customSecondary ?? activeSecondary(settings.themeId)}
            onChange={(v) => update({ customSecondary: v })}
            onReset={settings.customSecondary ? () => update({ customSecondary: null }) : undefined}
          />
        </div>
      </Section>

      <Section title="Reading font">
        <div className="flex flex-wrap gap-2">
          {BUNDLED_FONTS.map((f) => (
            <Chip key={f.id} active={settings.fontFamily === f.id} onClick={() => update({ fontFamily: f.id })}>
              <span style={{ fontFamily: f.stack }}>{f.name}</span>
            </Chip>
          ))}
          <Chip active={isSystemFont} onClick={() => systemDraft && update({ fontFamily: systemDraft })}>
            System…
          </Chip>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            value={systemDraft}
            onChange={(e) => setSystemDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && systemDraft && update({ fontFamily: systemDraft })}
            placeholder="Type any installed font (e.g. Cascadia Code, Georgia)…"
            className="flex-1 rounded border border-line bg-ink px-2 py-1 font-mono text-xs text-paper outline-none focus:border-copper"
          />
          <button
            onClick={() => systemDraft && update({ fontFamily: systemDraft })}
            className="rounded border border-line px-2 py-1 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
          >
            Apply
          </button>
        </div>
      </Section>

      <Section title="Size">
        <Segmented
          options={FONT_SIZES.map((s) => ({ id: String(s.px), label: s.label }))}
          value={String(settings.fontSizePx)}
          onChange={(v) => update({ fontSizePx: Number(v) })}
        />
      </Section>

      <Section title="Line height">
        <input
          type="range"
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
            { id: "normal", label: "normal" },
            { id: "high", label: "high" },
          ]}
          value={settings.contrast}
          onChange={(v) => update({ contrast: v as "normal" | "high" })}
        />
      </Section>

      <Section title="Spell check">
        <Segmented
          options={[
            { id: "on", label: "on" },
            { id: "off", label: "off" },
          ]}
          value={settings.spellcheck ? "on" : "off"}
          onChange={(v) => update({ spellcheck: v === "on" })}
        />
      </Section>

      <Section title="Word wrap">
        <Segmented
          options={[
            { id: "on", label: "on" },
            { id: "off", label: "off" },
          ]}
          value={settings.wordWrap ? "on" : "off"}
          onChange={(v) => update({ wordWrap: v === "on" })}
        />
      </Section>

      <button onClick={reset} className="font-mono text-xs text-muted-2 hover:text-paper">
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
      <Section title="Diagnostic log">
        <p className="mb-3 max-w-prose text-sm text-muted">
          ViewRight keeps a small local log of loads, document timings, and errors to help diagnose a crash or stuck launch. It
          is stored only on this device and is never sent anywhere. You can turn it off, copy it, or clear what’s stored now.
        </p>
        <Segmented
          options={[
            { id: "on", label: "on" },
            { id: "off", label: "off" },
          ]}
          value={settings.diagnostics ? "on" : "off"}
          onChange={(v) => update({ diagnostics: v === "on" })}
        />
      </Section>
      <Section title="Stored data">
        <button
          onClick={() => {
            void navigator.clipboard?.writeText(telemetryText()).then(() => setCopied(true)).catch(() => {});
          }}
          className="mr-2 rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          Copy diagnostic log
        </button>
        <button
          onClick={() => {
            clearTelemetry();
            setCleared(true);
          }}
          className="rounded border border-line px-3 py-1.5 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          Clear diagnostic log
        </button>
        {copied && <span className="ml-3 font-mono text-xs text-copper-hi">copied</span>}
        {cleared && <span className="ml-3 font-mono text-xs text-copper-hi">cleared</span>}
      </Section>
    </>
  );
}

function AboutSection() {
  return (
    <div className="space-y-3 text-sm text-muted">
      <p className="font-serif text-2xl text-paper">
        View<span className="text-accent2">.</span>Right
      </p>
      <p>A local-first document and image workstation for reading, editing, and inspecting files on your own machine.</p>
      <div className="space-y-1 font-mono text-xs text-muted-2">
        <p>Version 0.1.0 · Tauri 2 · fully offline</p>
        <p>License: Proprietary Evaluation License</p>
        <p>
          Support:{" "}
          <a className="text-copper-hi underline-offset-4 hover:underline" href="mailto:hello@viewright.cc">
            hello@viewright.cc
          </a>
        </p>
        <p>
          Website:{" "}
          <a className="text-copper-hi underline-offset-4 hover:underline" href="https://viewright.cc">
            viewright.cc
          </a>
        </p>
      </div>
    </div>
  );
}

function activePrimary(themeId: string): string {
  return themeId === "auto" ? themeById("viewright-paper").tokens.primary : themeById(themeId).tokens.primary;
}
function activeSecondary(themeId: string): string {
  return themeId === "auto" ? themeById("viewright-paper").tokens.secondary : themeById(themeId).tokens.secondary;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">{title}</div>
      {children}
    </div>
  );
}

function Segmented({ options, value, onChange }: { options: Array<{ id: string; label: string }>; value: string; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex items-center rounded-md border border-line p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`rounded px-3 py-1 font-mono text-xs ${
            value === o.id ? "bg-panel-2 text-paper ring-1 ring-copper/60" : "text-muted hover:text-paper"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ThemeSwatch({ themeId, auto, active, onClick }: { themeId?: string; auto?: boolean; active: boolean; onClick: () => void }) {
  const t = themeId ? themeById(themeId).tokens : null;
  return (
    <button
      onClick={onClick}
      className={`flex flex-col gap-1.5 rounded-lg border p-2 text-left transition-colors ${active ? "border-copper" : "border-line hover:border-muted-2"}`}
    >
      <div className="flex h-10 items-center gap-1 rounded px-2" style={{ background: auto ? "linear-gradient(90deg,#121417 50%,#F7F4EE 50%)" : t!.ink }}>
        {!auto && (
          <>
            <span className="h-3 w-3 rounded-full" style={{ background: t!.primary }} />
            <span className="h-3 w-3 rounded-full" style={{ background: t!.secondary }} />
            <span className="ml-auto h-2 w-6 rounded" style={{ background: t!.line }} />
          </>
        )}
      </div>
      <span className={`font-mono text-[10px] ${active ? "text-paper" : "text-muted"}`}>{auto ? "Auto (system)" : themeById(themeId!).name}</span>
    </button>
  );
}

function ColorField({ label, value, onChange, onReset }: { label: string; value: string; onChange: (v: string) => void; onReset?: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-7 cursor-pointer rounded border border-line bg-transparent" />
      <div className="flex flex-col">
        <span className="font-mono text-xs text-paper">{label}</span>
        <span className="font-mono text-[10px] text-muted-2">
          {value}
          {onReset && (
            <button onClick={onReset} className="ml-2 underline hover:text-paper">
              reset
            </button>
          )}
        </span>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs transition-colors ${active ? "border-copper text-paper" : "border-line text-muted hover:border-muted-2 hover:text-paper"}`}
    >
      {children}
    </button>
  );
}
