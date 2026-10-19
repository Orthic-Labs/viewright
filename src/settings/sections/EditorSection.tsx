import { useSettings } from "../settings";
import { Section, Segmented } from "../SettingsPanelControls";

export function EditorSection() {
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

      <Section title="Motion" hint="System follows your OS reduced-motion setting.">
        <Segmented
          options={[
            { id: "system", label: "system", ariaLabel: "Motion follows system" },
            { id: "reduce", label: "reduced", ariaLabel: "Reduce motion" },
            { id: "full", label: "full", ariaLabel: "Full motion" },
          ]}
          value={settings.motion}
          onChange={(v) => update({ motion: v as "system" | "reduce" | "full" })}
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

      <Section
        title="Safe Markdown HTML"
        hint="Render only sanitized local HTML. Source remains unchanged."
      >
        <Segmented
          options={[
            { id: "on", label: "on", ariaLabel: "Safe Markdown HTML on" },
            { id: "off", label: "off", ariaLabel: "Safe Markdown HTML off" },
          ]}
          value={settings.markdownSafeHtml ? "on" : "off"}
          onChange={(v) => update({ markdownSafeHtml: v === "on" })}
        />
      </Section>

      <Section
        title="Auto save"
        hint="Save file-backed edits after you pause. Untitled drafts wait for their first Save."
      >
        <Segmented
          options={[
            { id: "on", label: "on", ariaLabel: "Auto save on" },
            { id: "off", label: "off", ariaLabel: "Auto save off" },
          ]}
          value={settings.autoSave ? "on" : "off"}
          onChange={(v) => update({ autoSave: v === "on" })}
        />
      </Section>

      <button
        type="button"
        onClick={reset}
        className="vr-press vr-focus rounded px-2 py-1.5 font-sans text-xs text-muted-2 hover:bg-panel-2 hover:text-paper"
      >
        Reset to defaults
      </button>
    </>
  );
}
