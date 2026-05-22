import { useEffect, useMemo, useRef, useState } from "react";
import { DocxEditor, type DocxEditorRef } from "@eigenpal/docx-editor-react";
import "@eigenpal/docx-editor-react/styles.css";
import { resolveTheme, useSettings } from "../../settings/settings";
import type { ThemeTokens } from "../../settings/themes";

// The @eigenpal editor reads TWO variable sets: raw `--doc-*` colors AND shadcn-style vars consumed
// as `hsl(var(--background))` for its toolbar/menus/chrome. The chrome ones need HSL TRIPLETS, not
// hex — feeding hex left the bar falling back to the white `:root` default. We compute both from
// the active app theme so the whole editor (bar included) follows light/dark.
function hexToHslTriplet(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "0 0% 0%";
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return `${(h * 360).toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`;
}

// The editor scopes its vars on its own `.ep-root` element, which overrides a wrapper's vars for
// its subtree — so we must re-declare `.ep-root`'s vars. Injected at runtime via a <style>, this
// wins by source order over the bundled stylesheet and themes the toolbar/menus AND the page.
function buildEpThemeCss(t: ThemeTokens, primary: string, mode: "light" | "dark"): string {
  const H = hexToHslTriplet;
  const decls = [
    // shadcn chrome vars — HSL triplets, consumed as hsl(var(--x)) by the toolbar/menus/dialogs.
    `--background:${H(t.panel)}`, `--foreground:${H(t.paper)}`,
    `--card:${H(t.panel)}`, `--card-foreground:${H(t.paper)}`,
    `--popover:${H(t.panel2)}`, `--popover-foreground:${H(t.paper)}`,
    `--border:${H(t.line)}`, `--input:${H(t.line)}`,
    `--muted:${H(t.panel2)}`, `--muted-foreground:${H(t.muted)}`,
    `--secondary:${H(t.panel2)}`, `--secondary-foreground:${H(t.paper)}`,
    `--accent:${H(t.panel2)}`, `--accent-foreground:${H(t.paper)}`,
    `--primary:${H(primary)}`, `--primary-foreground:${H(mode === "dark" ? t.ink : t.paper)}`,
    `--ring:${H(primary)}`,
    // raw `--doc-*` colors — the document surface + inline editor bits.
    `--doc-bg:${t.panel}`, `--doc-bg-subtle:${t.panel2}`, `--doc-bg-input:${t.ink}`,
    `--doc-border:${t.line}`, `--doc-border-input:${t.line}`,
    `--doc-text:${t.paper}`, `--doc-text-muted:${t.muted}`, `--doc-text-subtle:${t.muted2}`,
    `--doc-primary:${primary}`, `--doc-primary-hover:${primary}`, `--doc-link:${primary}`,
  ];
  // The toolbar paints white via the Tailwind `.bg-white` utility (hardcoded rgb(255 255 255)),
  // which a var override can't reach — so we redirect `.bg-white` inside the editor to the themed
  // --background. Scoped to .rr-docx so it can't touch the app's own white surfaces (e.g. Mermaid).
  // (Diagnosed by Gemini escalation 2026-05-22.)
  return `:root,.ep-root{${decls.join(";")}}.rr-docx .bg-white{background-color:hsl(var(--background))!important}`;
}

interface Props {
  /** Asset-protocol URL for the .docx; bytes are fetched from disk, not passed as base64. */
  url?: string;
  /** Fires when the user saves inside the editor (File→Save / Ctrl+S) → write to disk. */
  onSave: (buffer: ArrayBuffer) => void;
  /** Fires on edits so the app can track unsaved state (close warning). */
  onChange: () => void;
  /** Registers a programmatic save() so the close dialog's "Save" works for docx. */
  registerSave: (fn: (() => Promise<ArrayBuffer | null>) | null) => void;
}

/** Editable DOCX pane (round-trip via @eigenpal/docx-editor-react, Apache-2.0, client-side).
 *  The editor's File menu owns save/export/print; chrome follows the app theme. */
export function DocxPane({ url, onSave, onChange, registerSave }: Props) {
  const ref = useRef<DocxEditorRef>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const { settings } = useSettings();
  const epThemeCss = useMemo(() => {
    const theme = resolveTheme(settings);
    return buildEpThemeCss(theme.tokens, settings.customPrimary ?? theme.tokens.primary, theme.mode);
  }, [settings]);

  // Stream the .docx bytes from the asset URL (broker-scoped) instead of decoding base64 IPC.
  useEffect(() => {
    if (!url) {
      setBuffer(null);
      return;
    }
    let cancelled = false;
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => !cancelled && setBuffer(b))
      .catch(() => !cancelled && setBuffer(null));
    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    registerSave(async () => {
      const out = (await ref.current?.save()) as unknown;
      if (!out) return null;
      if (out instanceof Blob) return await out.arrayBuffer();
      if (out instanceof ArrayBuffer) return out;
      if (out instanceof Uint8Array) return out.buffer as ArrayBuffer;
      return null;
    });
    return () => registerSave(null);
  }, [registerSave]);

  if (!url) {
    return <div className="flex h-full items-center justify-center font-mono text-sm text-muted-2">Open via the desktop app.</div>;
  }
  if (!buffer) {
    return <div className="flex h-full items-center justify-center font-mono text-sm text-muted-2">Loading…</div>;
  }

  return (
    <div className="rr-docx h-full w-full overflow-auto">
      <style>{epThemeCss}</style>
      <DocxEditor ref={ref} documentBuffer={buffer} onSave={onSave} onChange={() => onChange()} />
    </div>
  );
}
