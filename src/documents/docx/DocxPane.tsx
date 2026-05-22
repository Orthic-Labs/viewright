import { useEffect, useRef, useState } from "react";
import { DocxEditor, type DocxEditorRef } from "@eigenpal/docx-editor-react";
import "@eigenpal/docx-editor-react/styles.css";

// Map the editor's --doc-* tokens onto the app theme so its chrome follows light/dark.
const themeVars = {
  "--doc-bg": "var(--panel)",
  "--doc-bg-hover": "var(--panel-2)",
  "--doc-bg-subtle": "var(--panel-2)",
  "--doc-bg-input": "var(--ink)",
  "--doc-border": "var(--line)",
  "--doc-border-light": "var(--line)",
  "--doc-border-dark": "var(--line)",
  "--doc-border-input": "var(--line)",
  "--doc-text": "var(--paper)",
  "--doc-text-muted": "var(--muted)",
  "--doc-text-subtle": "var(--muted-2)",
  "--doc-text-placeholder": "var(--muted-2)",
  "--doc-primary": "var(--copper)",
  "--doc-primary-hover": "var(--copper-hi)",
  "--doc-primary-light": "color-mix(in srgb, var(--copper) 18%, transparent)",
  "--doc-link": "var(--copper-hi)",
} as React.CSSProperties;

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
    <div className="h-full w-full overflow-auto" style={themeVars}>
      <DocxEditor ref={ref} documentBuffer={buffer} onSave={onSave} onChange={() => onChange()} />
    </div>
  );
}
