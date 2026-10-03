// Wave 3 right-hand toolbar capsule: the "Aa" text-appearance popover (text formats) and the Info
// inspector toggle. Sits in the title bar's right pill area next to the per-format mode controls.
// The Aa popover applies the single theme choice through the same `update({ themeId })` the
// Settings → Theme picker uses (which clears accent overrides), and steps the same
// per-surface zoom setting the Ctrl/Cmd+wheel handler in useDocumentZoom drives.
import { memo, useCallback, useLayoutEffect, useRef, useState } from "react";
import { SidebarSimple } from "@phosphor-icons/react/dist/icons/SidebarSimple";
import { TextAa } from "@phosphor-icons/react/dist/icons/TextAa";
import type { LoadedDocument, ViewMode } from "../../documents/types";
import { resolveTheme, useSettings } from "../../settings/settings";
import { THEMES } from "../../settings/themes";
import { useModalDismiss } from "../useModalDismiss";

// Formats whose reading/source text the shell's zoom settings actually size. HTML's interactive
// preview owns its own iframe zoom (Ctrl+wheel in-page), so its popover stepper follows the source
// drawer's zoom setting — see the comment in AppearancePopover.
const AA_FORMATS = new Set<LoadedDocument["format"]>(["md", "mdx", "txt", "html"]);

export const DocumentTools = memo(DocumentToolsImpl);

function DocumentToolsImpl({
  doc,
  view,
  inspectorOpen,
  onToggleInspector,
}: {
  doc: LoadedDocument;
  view: ViewMode;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}) {
  return (
    <div className="vr-capsule ml-2 h-[38px] gap-0.5 px-1">
      {AA_FORMATS.has(doc.format) ? <TextAppearanceButton doc={doc} view={view} /> : null}
      <button
        id="vr-inspector-toggle"
        type="button"
        aria-pressed={inspectorOpen}
        aria-controls="vr-info-inspector"
        aria-label={inspectorOpen ? "Hide document info" : "Show document info"}
        title={inspectorOpen ? "Hide info" : "Show info"}
        onClick={onToggleInspector}
        className={`vr-press vr-focus flex h-8 w-8 items-center justify-center rounded-full ${
          inspectorOpen
            ? "bg-copper/[0.14] text-copper-hi"
            : "text-muted-2 hover:bg-ink/40 hover:text-paper"
        }`}
      >
        {/* Mirrored sidebar glyph — the panel docks on the right. */}
        <SidebarSimple size={17} weight="regular" aria-hidden className="-scale-x-100" />
      </button>
    </div>
  );
}

const capsuleBtn = "vr-press vr-focus flex h-8 w-8 items-center justify-center rounded-full";

function TextAppearanceButton({ doc, view }: { doc: LoadedDocument; view: ViewMode }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // The popover takes focus on open (so Escape lands inside it); every close path returns focus
  // to the trigger button.
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);
  return (
    <span className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Text size and theme"
        title="Text size and theme"
        onClick={() => (open ? close() : setOpen(true))}
        className={`${capsuleBtn} ${
          open ? "bg-copper/[0.14] text-copper-hi" : "text-muted-2 hover:bg-ink/40 hover:text-paper"
        }`}
      >
        <TextAa size={17} weight="regular" aria-hidden />
      </button>
      {open ? <AppearancePopover doc={doc} view={view} onClose={close} /> : null}
    </span>
  );
}

function AppearancePopover({
  doc,
  view,
  onClose,
}: {
  doc: LoadedDocument;
  view: ViewMode;
  onClose: () => void;
}) {
  const { settings, update } = useSettings();
  const panelRef = useRef<HTMLDivElement>(null);
  const { closing, close } = useModalDismiss(onClose, { escape: true });

  // Focus the dialog on open so Escape is scoped to it and screen readers announce it.
  useLayoutEffect(() => {
    panelRef.current?.focus();
  }, []);

  // Same key/base/min/max the Ctrl/Cmd+wheel zoom in useDocumentZoom uses: reading surfaces take
  // fontSizePx (base 16, 12–28), source surfaces take sourceFontSizePx (base 12, 10–24). HTML's
  // preview zoom lives inside its opaque-origin iframe, so its shell-owned text size is the
  // source drawer's.
  const sourceSurface =
    doc.format === "html" || ((doc.format === "md" || doc.format === "mdx") && view === "source");
  const zoomKey = sourceSurface ? ("sourceFontSizePx" as const) : ("fontSizePx" as const);
  const base = sourceSurface ? 12 : 16;
  const min = sourceSurface ? 10 : 12;
  const max = sourceSurface ? 24 : 28;
  const current = settings[zoomKey];
  const percent = Math.round((current / base) * 100);
  const step = (delta: number) =>
    update({ [zoomKey]: Math.max(min, Math.min(max, current + delta)) });

  // One theme choice applies to shell and body together; ring the resolved theme's swatch.
  const appliedId = resolveTheme(settings).id;

  return (
    <>
      <div className="no-print fixed inset-0 z-[55]" onClick={close} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Text size and theme"
        tabIndex={-1}
        className={`vr-pop vr-pop-menu-tr${closing ? " vr-pop-exit" : ""} no-print absolute right-0 top-[calc(100%+8px)] z-[60] w-[300px] rounded-[18px] border border-line bg-panel-2 p-3.5 shadow-2xl outline-none`}
      >
        <h4 className="mb-1.5 font-sans text-[11px] font-semibold text-muted-2">Theme</h4>
        <div className="grid grid-cols-4 gap-1">
          {THEMES.map((theme) => {
            const on = appliedId === theme.id;
            const t = theme.tokens;
            return (
              <button
                key={theme.id}
                type="button"
                aria-label={`Theme: ${theme.name}`}
                aria-pressed={on}
                title={theme.name}
                onClick={() => update({ themeId: theme.id })}
                className="vr-press vr-focus flex min-w-0 flex-col items-center gap-1 rounded-lg px-0.5 py-1 hover:bg-paper/5"
              >
                <span
                  aria-hidden
                  className="grid h-9 w-9 place-items-center rounded-full font-serif text-[15px] leading-none"
                  style={{
                    background: t.ink,
                    color: t.paper,
                    boxShadow: `inset 0 0 0 0.5px ${t.line}${
                      on ? ", 0 0 0 2px var(--panel-2), 0 0 0 4px var(--copper)" : ""
                    }`,
                  }}
                >
                  Aa
                </span>
                <span
                  className={`w-full truncate text-center font-sans text-[10px] leading-tight ${
                    on ? "text-paper" : "text-muted-2"
                  }`}
                >
                  {theme.name}
                </span>
              </button>
            );
          })}
        </div>
        <h4 className="mb-1.5 mt-3 font-sans text-[11px] font-semibold text-muted-2">Text size</h4>
        <div className="flex h-10 overflow-hidden rounded-xl bg-paper/5">
          <button
            type="button"
            aria-label="Decrease text size"
            title="Decrease text size"
            disabled={current <= min}
            onClick={() => step(-1)}
            className="vr-press vr-focus flex flex-1 items-center justify-center font-serif text-[13px] text-paper hover:bg-paper/10 disabled:opacity-40"
          >
            A
          </button>
          <button
            type="button"
            aria-label="Increase text size"
            title="Increase text size"
            disabled={current >= max}
            onClick={() => step(1)}
            className="vr-press vr-focus flex flex-1 items-center justify-center border-l border-line font-serif text-[20px] leading-none text-paper hover:bg-paper/10 disabled:opacity-40"
          >
            A
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-0.5">
          <span className="font-mono text-[11px] tabular-nums text-muted-2">{percent}%</span>
          <button
            type="button"
            disabled={current === base}
            onClick={() => update({ [zoomKey]: base })}
            title="Reset text size"
            className="vr-press vr-focus rounded-md px-2 py-1 font-sans text-[11px] text-muted hover:bg-paper/5 hover:text-paper disabled:opacity-40"
          >
            Reset
          </button>
        </div>
      </div>
    </>
  );
}
