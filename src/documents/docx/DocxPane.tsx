import { useEffect, useMemo, useRef, useState } from "react";
import { DocxEditor, type DocxEditorRef, type DocxHostToolbarContext } from "@eigenpal/docx-editor-react";
import "@eigenpal/docx-editor-react/styles.css";
import { resolveTheme, useSettings } from "../../settings/settings";
import { buildEpThemeCss } from "./eptheme";
import { ReadRightDocxToolbar } from "./ReadRightDocxToolbar";
import type { DocxMenuApi } from "./menuApi";

interface Props {
  /** Asset-protocol URL for the .docx; bytes are fetched from disk, not passed as base64. */
  url?: string;
  /** Fires when the user saves inside the editor (File→Save / Ctrl+S) → write to disk. */
  onSave: (buffer: ArrayBuffer) => void;
  /** Fires on edits so the app can track unsaved state (close warning). */
  onChange: () => void;
  /** Registers a programmatic save() so the close dialog's "Save" works for docx. */
  registerSave: (fn: (() => Promise<ArrayBuffer | null>) | null) => void;
  /** Lifts the docx command surface up so the app's File/Format/Insert/Help menus can drive it. */
  registerMenu?: (api: DocxMenuApi | null) => void;
}

/** Editable DOCX pane (round-trip via Eigenpal's Apache-2.0 engine, client-side).
 *  ReadRight owns the visible toolbar; Eigenpal owns the DOCX engine/canvas. */
export function DocxPane({ url, onSave, onChange, registerSave, registerMenu }: Props) {
  const ref = useRef<DocxEditorRef>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const { settings } = useSettings();
  // Outline panel: vendor-rendered (headings nav + scroll-to-heading), but driven by OUR toolbar
  // toggle and with the vendor's floating button hidden — so it's docked like the PDF outline, not
  // a floating icon overlapping the page. `showOutline` is a live-controlled vendor prop.
  const [outlineOpen, setOutlineOpen] = useState(false);

  // Latest bridge context, captured each time the editor renders its toolbar slot.
  const ctxRef = useRef<DocxHostToolbarContext | null>(null);
  // Stable menu API (created once) — lazily reads the live context at click time, so the
  // app-level File/Format/Insert/Help menus never hold a stale handler or re-render the app.
  const menuApi = useMemo<DocxMenuApi>(
    () => ({
      // In-place save via the editor's imperative ref (handleSave → onSave → write to disk).
      // NOT ctx.save: the host-toolbar ctx.save maps to the vendor's "download document" flow, which
      // also drops a redundant .docx into the browser Downloads folder on every Ctrl+S.
      save: () => void ref.current?.save(),
      print: () => ctxRef.current?.print(),
      pageSetup: () => ctxRef.current?.pageSetup(),
      format: (a) => ctxRef.current?.format(a),
      insertTable: (r, c) => ctxRef.current?.insertTable(r, c),
      insertImage: () => ctxRef.current?.insertImage(),
      insertPageBreak: () => ctxRef.current?.insertPageBreak(),
      insertTOC: () => ctxRef.current?.insertTOC(),
    }),
    [],
  );
  useEffect(() => {
    registerMenu?.(menuApi);
    return () => registerMenu?.(null);
  }, [registerMenu, menuApi]);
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
      // Slice to the view's own range — a pooled/sub-view Uint8Array's .buffer can be larger than
      // the document bytes, which would otherwise write garbage past the end of the file.
      if (out instanceof Uint8Array) return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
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
      <DocxEditor
        ref={ref}
        documentBuffer={buffer}
        onSave={onSave}
        onChange={() => onChange()}
        showOutline={outlineOpen}
        showOutlineButton={false}
        renderToolbar={(context) => {
          ctxRef.current = context;
          return <ReadRightDocxToolbar context={context} outlineOpen={outlineOpen} onToggleOutline={() => setOutlineOpen((o) => !o)} />;
        }}
      />
    </div>
  );
}
