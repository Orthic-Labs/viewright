import { memo } from "react";
import { useSettings } from "../settings/settings";
import type { LoadedDocument, ViewMode } from "../documents/types";
import { canReplace, capabilitiesFor } from "../documents/capabilities";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import { Dropdown, Item } from "../documents/toolbarPrimitives";
import { useEditText } from "./useEditText";
import { toast } from "../state/toastBus";
import { formatShortcut, isMac } from "../platform";

interface Props {
  doc: LoadedDocument;
  view: ViewMode;
  onSave: () => void;
  onSaveAs: () => void;
  onPrint: () => void;
  onClose: () => void;
  onChangeView: (v: ViewMode) => void;
  onEditImageExternal?: () => void;
  /** Present once a DOCX editor is mounted — drives docx's menus + save/print. */
  docxMenu?: DocxMenuApi | null;
}

export const DocumentMenus = memo(DocumentMenusImpl);

/** Menu title that hides the Windows-style Alt-letter accelerator hint on macOS. */
function menuTitle(label: string, accelerator: string): string {
  return isMac() ? label : `${label} (Alt+${accelerator})`;
}

function DocumentMenusImpl({
  doc,
  view,
  onSave,
  onSaveAs,
  onPrint,
  onChangeView,
  docxMenu,
}: Pick<Props, "doc" | "view" | "onSave" | "onSaveAs" | "onPrint" | "onChangeView" | "docxMenu">) {
  if (doc.format === "docx" && docxMenu) return <DocxMenus api={docxMenu} onSaveAs={onSaveAs} />;
  if (doc.format === "web") return null;
  return (
    <TextMenus
      doc={doc}
      view={view}
      onSave={onSave}
      onSaveAs={onSaveAs}
      onPrint={onPrint}
      onChangeView={onChangeView}
    />
  );
}

export const DocumentBottomBar = memo(DocumentBottomBarImpl);

function DocumentBottomBarImpl({
  doc,
  isDirty,
  subscribeEdits,
  getEditSnapshot,
  nonTextDirty,
  onSave,
  autoSave = false,
  onToggleAutoSave = () => {},
  onClose,
  onEditImageExternal,
  docxMenu,
}: {
  doc: LoadedDocument;
  isDirty: (doc: LoadedDocument) => boolean;
  subscribeEdits: (path: string, cb: () => void) => () => void;
  getEditSnapshot: (path: string) => string | undefined;
  nonTextDirty: boolean;
  onSave: () => void;
  autoSave?: boolean;
  onToggleAutoSave?: () => void;
  onClose: () => void;
  onEditImageExternal?: () => void;
  docxMenu: DocxMenuApi | null;
}) {
  // Subscribe to this doc's live edit buffer so a keystroke updates the word-count + dirty here WITHOUT
  // re-rendering App. docx/image edits aren't in editsRef, so their dirty comes in as `nonTextDirty`.
  const liveText = useEditText(subscribeEdits, getEditSnapshot, doc.path) ?? doc.content;
  const isDocx = doc.format === "docx";
  const isImage = doc.format === "image";
  const cap = capabilitiesFor(doc.format);
  const dirty = isDocx || isImage ? nonTextDirty : isDirty(doc);
  const showSave = isDocx ? !!docxMenu : isImage ? dirty : cap.canEdit;
  const save = isDocx ? docxMenu?.save : onSave;
  const stats = documentStats(doc, liveText);
  const isMarkdown = doc.format === "md" || doc.format === "mdx";
  const copyAll = () => {
    void navigator.clipboard
      ?.writeText(liveText)
      .then(() => toast("Document contents copied", "success"))
      .catch(() => toast("Couldn't copy to clipboard", "error"));
  };

  return (
    // Container query, not a viewport breakpoint: the bar's own width depends on the sidebar's
    // collapsed/expanded state as well as the window, so it has to respond to itself. Groups clip
    // rather than spill — three grid tracks with unshrinkable text used to paint over each other
    // (garbled "unsaved"/"autosave" at ~700px of bar width, which a half-screen window hits).
    <div className="@container no-print vr-chrome relative grid h-8 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-t border-line bg-panel px-4 font-sans text-[11px] text-muted-2">
      <div className="flex min-w-0 items-center gap-3 overflow-hidden text-muted">
        {isMarkdown && (
          <Action onClick={copyAll} title="Copy the whole document to the clipboard">
            copy
          </Action>
        )}
      </div>
      {/* Reading stats are decorative (pointer-events-none) and the first thing to go: below ~40rem
          of bar width they'd collide with the actions, which are what the user actually clicks.
          Within the stats, "min read" drops before "chars" drops before "words". */}
      <div className="pointer-events-none hidden min-w-0 items-center justify-center gap-3 overflow-hidden text-center tabular-nums @2xl:flex">
        {stats.map((stat, index) => (
          <span
            key={stat}
            className={`whitespace-nowrap ${index === 2 ? "hidden @4xl:inline" : index === 1 ? "hidden @3xl:inline" : ""}`}
          >
            {stat}
          </span>
        ))}
      </div>
      <div className="flex min-w-0 items-center justify-end gap-3 overflow-hidden text-muted">
        {dirty && <span className="whitespace-nowrap text-copper-hi">unsaved</span>}
        {showSave && <AutoSaveSwitch enabled={autoSave} onToggle={onToggleAutoSave} />}
        {showSave && (
          <Action onClick={() => save?.()} accent={dirty}>
            save
          </Action>
        )}
        {isImage && onEditImageExternal && <Action onClick={onEditImageExternal}>paint</Action>}
        <Action onClick={onClose} title="Close this document">
          close
        </Action>
      </div>
    </div>
  );
}

export const DocumentModeControls = memo(DocumentModeControlsImpl);

function DocumentModeControlsImpl({
  doc,
  view,
  onChangeView,
}: Pick<Props, "doc" | "view" | "onChangeView">) {
  return (
    <div className="flex min-w-0 items-center gap-3 font-sans text-[11px] text-muted-2">
      <ViewSwitch format={doc.format} view={view} onChangeView={onChangeView} />
      <ScriptsSwitch format={doc.format} view={view} onChangeView={onChangeView} />
    </div>
  );
}

function documentStats(doc: LoadedDocument, text: string): string[] {
  if (
    doc.format === "pdf" ||
    doc.format === "docx" ||
    doc.format === "web" ||
    doc.format === "image"
  )
    return [];
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const mins = words ? Math.max(1, Math.round(words / 230)) : 0;
  return [
    `${words.toLocaleString()} words`,
    `${text.length.toLocaleString()} chars`,
    `~${mins} min read`,
  ];
}

/** ViewRight's own DOCX menu bar (File/Format/Insert) — drives the lifted bridge API, no Eigenpal UI.
 *  No "Open…" here: opening is the app-level brokered Open (DocActionBar/sidebar/Ctrl+O). The vendor's
 *  in-editor picker is intentionally never surfaced — it swapped the editor buffer without changing
 *  the active doc.path, so a later Save would write the new content over the original file. */
function DocxMenus({ api, onSaveAs }: { api: DocxMenuApi; onSaveAs: () => void }) {
  const fmt = (a: Parameters<DocxMenuApi["format"]>[0]) => () => api.format(a);
  return (
    <div className="-ml-2 flex items-center font-sans text-[12px]">
      <Dropdown
        variant="menu"
        label="File"
        title={menuTitle("File", "F")}
        panelWidth={176}
        accelerator="f"
      >
        {(close) => (
          <>
            <Item
              hint={formatShortcut("Ctrl+S")}
              onRun={() => {
                api.save();
                close();
              }}
            >
              Save
            </Item>
            <Item
              hint={formatShortcut("Ctrl+Shift+S")}
              onRun={() => {
                onSaveAs();
                close();
              }}
            >
              Save As…
            </Item>
            <Item
              onRun={() => {
                api.pageSetup();
                close();
              }}
            >
              Page setup…
            </Item>
            <Item
              hint={formatShortcut("Ctrl+P")}
              onRun={() => {
                api.print();
                close();
              }}
            >
              Print
            </Item>
          </>
        )}
      </Dropdown>
      <Dropdown
        variant="menu"
        label="Format"
        title={menuTitle("Format", "O")}
        panelWidth={158}
        accelerator="o"
      >
        {(close) => (
          <>
            <Item
              hint={formatShortcut("Ctrl+B")}
              onRun={() => {
                fmt("bold")();
                close();
              }}
            >
              Bold
            </Item>
            <Item
              hint={formatShortcut("Ctrl+I")}
              onRun={() => {
                fmt("italic")();
                close();
              }}
            >
              Italic
            </Item>
            <Item
              hint={formatShortcut("Ctrl+U")}
              onRun={() => {
                fmt("underline")();
                close();
              }}
            >
              Underline
            </Item>
            <Item
              onRun={() => {
                fmt("strikethrough")();
                close();
              }}
            >
              Strikethrough
            </Item>
            <Item
              onRun={() => {
                fmt("superscript")();
                close();
              }}
            >
              Superscript
            </Item>
            <Item
              onRun={() => {
                fmt("subscript")();
                close();
              }}
            >
              Subscript
            </Item>
            <Item
              onRun={() => {
                fmt("clearFormatting")();
                close();
              }}
            >
              Clear formatting
            </Item>
          </>
        )}
      </Dropdown>
      <Dropdown
        variant="menu"
        label="Insert"
        title={menuTitle("Insert", "N")}
        panelWidth={170}
        accelerator="n"
      >
        {(close) => (
          <>
            <Item
              onRun={() => {
                api.insertTable(3, 3);
                close();
              }}
            >
              Table (3 × 3)
            </Item>
            <Item
              onRun={() => {
                api.insertImage();
                close();
              }}
            >
              Image…
            </Item>
            <Item
              onRun={() => {
                fmt("insertLink")();
                close();
              }}
            >
              Link…
            </Item>
            <Item
              onRun={() => {
                api.insertPageBreak();
                close();
              }}
            >
              Page break
            </Item>
            <Item
              onRun={() => {
                api.insertTOC();
                close();
              }}
            >
              Table of contents
            </Item>
          </>
        )}
      </Dropdown>
    </div>
  );
}

/** Menu bar for text + pdf formats. File always; Edit for editable text; View for render-switchable. */
function TextMenus({
  doc,
  view,
  onSave,
  onSaveAs,
  onPrint,
  onChangeView,
}: {
  doc: LoadedDocument;
  view: ViewMode;
  onSave: () => void;
  onSaveAs: () => void;
  onPrint: () => void;
  onChangeView: (v: ViewMode) => void;
}) {
  const { settings, update } = useSettings();
  const cap = capabilitiesFor(doc.format);
  // Text-only Edit menu: image is saveable but edits in its own viewer shell, so canReplace
  // (txt/md/mdx/html) is the right gate here, not canEdit.
  const editable = canReplace(doc.format);
  const saveable = cap.canEdit;
  const saveAs = cap.canSaveAs;
  const viewSwitch = cap.canSwitchView;
  // execCommand acts on the focused source editor; the menu items are
  // focus-safe (onMouseDown), so the editor keeps focus + selection while the menu is used.
  const exec = (cmd: string) => () => document.execCommand(cmd);
  const dispatchEditorCommand = (type: string) => () => {
    window.dispatchEvent(new Event(type, { cancelable: true }));
  };
  const selectAll = () => {
    if (doc.format === "html") {
      const event = new Event("viewright:html-select-all", { cancelable: true });
      window.dispatchEvent(event);
      if (event.defaultPrevented) return;
    }
    document.execCommand("selectAll");
  };
  return (
    <div className="-ml-2 flex items-center font-sans text-[12px]">
      <Dropdown
        variant="menu"
        label="File"
        title={menuTitle("File", "F")}
        panelWidth={176}
        accelerator="f"
      >
        {(close) => (
          <>
            {/* No "Open…" here — opening is always available from the sidebar / Ctrl+O. */}
            {saveable && (
              <Item
                hint={formatShortcut("Ctrl+S")}
                onRun={() => {
                  onSave();
                  close();
                }}
              >
                Save
              </Item>
            )}
            {saveAs && (
              <Item
                hint={formatShortcut("Ctrl+Shift+S")}
                onRun={() => {
                  onSaveAs();
                  close();
                }}
              >
                Save As…
              </Item>
            )}
            <Item
              hint={formatShortcut("Ctrl+P")}
              onRun={() => {
                onPrint();
                close();
              }}
            >
              Print
            </Item>
          </>
        )}
      </Dropdown>
      {editable && (
        <Dropdown
          variant="menu"
          label="Edit"
          title={menuTitle("Edit", "E")}
          panelWidth={140}
          accelerator="e"
        >
          {(close) => (
            <>
              <Item
                hint={formatShortcut("Ctrl+Z")}
                onRun={() => {
                  dispatchEditorCommand("viewright:undo")();
                  close();
                }}
              >
                Undo
              </Item>
              <Item
                hint={formatShortcut("Ctrl+Y")}
                onRun={() => {
                  dispatchEditorCommand("viewright:redo")();
                  close();
                }}
              >
                Redo
              </Item>
              <Item
                hint={formatShortcut("Ctrl+X")}
                onRun={() => {
                  exec("cut")();
                  close();
                }}
              >
                Cut
              </Item>
              <Item
                hint={formatShortcut("Ctrl+C")}
                onRun={() => {
                  exec("copy")();
                  close();
                }}
              >
                Copy
              </Item>
              <Item
                hint={formatShortcut("Ctrl+V")}
                onRun={() => {
                  exec("paste")();
                  close();
                }}
              >
                Paste
              </Item>
              <Item
                hint={formatShortcut("Ctrl+A")}
                onRun={() => {
                  selectAll();
                  close();
                }}
              >
                Select all
              </Item>
            </>
          )}
        </Dropdown>
      )}
      {/* View owns the render mode (when there is one) plus Spell check + Word wrap for ALL editable
          text — so plain txt, md, and html toggle them in the same place (consistent home). */}
      {(viewSwitch || editable) && (
        <Dropdown
          variant="menu"
          label="View"
          title={menuTitle("View", "V")}
          panelWidth={150}
          accelerator="v"
        >
          {(close) => (
            <>
              {viewSwitch && doc.format === "html" && (
                <>
                  {/* Interactive = scripts + in-page nav (default); Safe = scriptless no-network render.
                      Source is the in-place drawer (the `source` button in the page chrome), not a mode. */}
                  <Item
                    active={view === "interactive"}
                    onRun={() => {
                      onChangeView("interactive");
                      close();
                    }}
                  >
                    Interactive
                  </Item>
                  <Item
                    active={view === "preview"}
                    onRun={() => {
                      onChangeView("preview");
                      close();
                    }}
                  >
                    Safe
                  </Item>
                </>
              )}
              {viewSwitch && doc.format === "md" && (
                <Item
                  active={view === "source"}
                  onRun={() => {
                    onChangeView(view === "source" ? "preview" : "source");
                    close();
                  }}
                >
                  {view === "source" ? "Return to live editor" : "Raw source"}
                </Item>
              )}
              {viewSwitch && doc.format === "mdx" && (
                <>
                  <Item
                    active={view === "preview"}
                    onRun={() => {
                      onChangeView("preview");
                      close();
                    }}
                  >
                    Preview
                  </Item>
                  <Item
                    active={view === "source"}
                    onRun={() => {
                      onChangeView("source");
                      close();
                    }}
                  >
                    Source
                  </Item>
                </>
              )}
              {editable && (
                <>
                  <Item
                    active={settings.spellcheck}
                    onRun={() => {
                      update({ spellcheck: !settings.spellcheck });
                      close();
                    }}
                  >
                    Spell check
                  </Item>
                  <Item
                    active={settings.wordWrap}
                    onRun={() => {
                      update({ wordWrap: !settings.wordWrap });
                      close();
                    }}
                  >
                    Word wrap
                  </Item>
                </>
              )}
            </>
          )}
        </Dropdown>
      )}
    </div>
  );
}

/** Markdown keeps one live editor; raw source is its fallback drawer. MDX retains its preview/source
 *  switch because executable MDX cannot mount in the app's editable React tree. */
function ViewSwitch({
  format,
  view,
  onChangeView,
}: {
  format: LoadedDocument["format"];
  view: ViewMode;
  onChangeView: (v: ViewMode) => void;
}) {
  if (format === "md") {
    const sourceOpen = view === "source";
    return (
      <button
        type="button"
        aria-pressed={sourceOpen}
        aria-label={sourceOpen ? "Return to live Markdown editor" : "Open raw Markdown source"}
        title={sourceOpen ? "Return to live editor" : "Open raw Markdown source"}
        onClick={() => onChangeView(sourceOpen ? "preview" : "source")}
        className={`vr-press vr-focus rounded px-1 ${sourceOpen ? "text-copper-hi" : "text-muted-2 hover:text-paper"}`}
      >
        {sourceOpen ? "editor" : "source"}
      </button>
    );
  }

  // MDX preview/source remains separate: executable content runs in its sandboxed iframe.
  if (format !== "mdx") return null;
  const switches: [{ label: string; mode: ViewMode }, { label: string; mode: ViewMode }] = [
    { label: "preview", mode: "preview" },
    { label: "source", mode: "source" },
  ];
  const [a, b] = switches;
  const activeIsA = view === a.mode;
  return (
    <div className="flex items-center gap-2 select-none">
      <button
        type="button"
        onClick={() => onChangeView(a.mode)}
        className={`vr-press vr-focus rounded px-1 ${activeIsA ? "text-copper-hi" : "text-muted-2 hover:text-paper"}`}
      >
        {a.label}
      </button>
      {/* Knob slides toward whichever mode is active; click the knob (or a label) to flip. */}
      <button
        type="button"
        role="switch"
        aria-checked={!activeIsA}
        aria-label={`View — currently ${activeIsA ? a.label : b.label}. Switch to ${activeIsA ? b.label : a.label}.`}
        title={`Switch to ${activeIsA ? b.label : a.label}`}
        onClick={() => onChangeView(activeIsA ? b.mode : a.mode)}
        className={`vr-focus flex h-4 w-8 shrink-0 items-center rounded-full border border-line bg-panel-2 px-0.5 ${activeIsA ? "justify-start" : "justify-end"}`}
      >
        <span className="h-2.5 w-2.5 rounded-full bg-copper transition-all duration-150" />
      </button>
      <button
        type="button"
        onClick={() => onChangeView(b.mode)}
        className={`vr-press vr-focus rounded px-1 ${!activeIsA ? "text-copper-hi" : "text-muted-2 hover:text-paper"}`}
      >
        {b.label}
      </button>
    </div>
  );
}

/** HTML scripts ON/OFF toggle (Interactive ↔ Safe), md-switch styling: label + sliding knob + state.
 *  ON (Interactive, page JS runs) is RED; OFF (Safe, scriptless render) is GREEN. Lives here in the
 *  action bar — same place/feel as md's preview/source switch — not in the page URL chrome. Returns
 *  null for every non-HTML format. HTML's `view` is only ever "interactive" or "preview" (the source
 *  drawer is separate internal state), so `view !== "preview"` cleanly means scripts ON. */
function ScriptsSwitch({
  format,
  view,
  onChangeView,
}: {
  format: LoadedDocument["format"];
  view: ViewMode;
  onChangeView: (v: ViewMode) => void;
}) {
  if (format !== "html") return null;
  // Mirror HtmlDocument's `mode` (view === "preview" ? Safe : Interactive) exactly, so the knob never
  // disagrees with what the preview is actually doing — a stale/odd ViewMode reads as Interactive in
  // both places. Red dot = ON (scripts run), green = OFF (Safe); the colour + position carry state.
  const interactive = view !== "preview";
  return (
    <div
      className="flex select-none items-center gap-2"
      title={
        interactive
          ? "Scripts ON — the page runs like a browser tab (remote scripts, fonts, network), but in an origin-isolated sandbox that can't touch ViewRight or your files. Click for Safe (scriptless render)."
          : "Scripts OFF — Safe scriptless render. Click to run the page (Interactive)."
      }
    >
      <span className="text-muted-2">scripts</span>
      <button
        type="button"
        role="switch"
        aria-checked={interactive}
        aria-label={
          interactive
            ? "Scripts on (Interactive). Switch to Safe."
            : "Scripts off (Safe). Switch to Interactive."
        }
        onClick={() => onChangeView(interactive ? "preview" : "interactive")}
        className={`vr-focus flex h-4 w-8 shrink-0 items-center rounded-full border px-0.5 ${
          interactive
            ? "justify-end border-[color:color-mix(in_srgb,var(--danger)_60%,var(--line))] bg-[color:color-mix(in_srgb,var(--danger)_20%,transparent)]"
            : "justify-start border-[color:color-mix(in_srgb,var(--accent-2)_60%,var(--line))] bg-[color:color-mix(in_srgb,var(--accent-2)_20%,transparent)]"
        }`}
      >
        <span
          className={`h-2.5 w-2.5 rounded-full transition-all duration-150 ${interactive ? "bg-danger-hi" : "bg-accent2"}`}
        />
      </button>
    </div>
  );
}

/** Autosave uses compact actionable controls rather than passive status text. */
function AutoSaveSwitch({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <div
      className="flex select-none items-center gap-2"
      title={enabled ? "Autosave is on" : "Autosave is off"}
    >
      <span className="text-muted-2">autosave</span>
      <span className={enabled ? "text-copper-hi" : "text-muted-2"}>on</span>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={enabled ? "Autosave is on. Turn off." : "Autosave is off. Turn on."}
        title={enabled ? "Turn autosave off" : "Turn autosave on"}
        onClick={onToggle}
        className={`vr-focus flex h-4 w-8 shrink-0 items-center rounded-full border border-line bg-panel-2 px-0.5 ${enabled ? "justify-end" : "justify-start"}`}
      >
        <span className="h-2.5 w-2.5 rounded-full bg-copper transition-all duration-150" />
      </button>
      <span className={!enabled ? "text-copper-hi" : "text-muted-2"}>off</span>
    </div>
  );
}

function Action({
  onClick,
  accent,
  title,
  children,
}: {
  onClick: () => void;
  accent?: boolean;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`vr-press vr-focus rounded px-2 py-0.5 ${accent ? "text-copper-hi" : "hover:text-paper"}`}
    >
      {children}
    </button>
  );
}
