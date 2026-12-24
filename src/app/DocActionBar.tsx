import { memo } from "react";
import type { LoadedDocument, ViewMode } from "@rightkit/document-core/documents/types";
import type { DocxMenuApi } from "@rightkit/docx-editor/documents/docx/menuApi";
import { Dropdown, Item } from "@rightkit/document-core/documents/toolbarPrimitives";
import { shortcutLabel, isMac } from "@rightkit/document-core/platform";
import { nativeMenuActive } from "@rightkit/document-core/app/shell/nativeMenu";
import {
  dispatchDocumentEditorCommand,
  documentMenuKind,
  effectiveSwitchView,
  execEditCommand,
  hasScriptsSwitch,
  hasSideBySideView,
  htmlScriptsOn,
  pageSourceSwitchStates,
  scriptsToggleTarget,
  selectAllInDocument,
  textMenuRules,
  toggledSourceView,
  usesPageSourceSwitch,
  useDocActionBarModel,
  useNativeDocumentMenuModel,
  hostAppName,
} from "@rightkit/document-workspace";

interface Props {
  doc: LoadedDocument;
  view: ViewMode;
  onSave: () => void;
  onSaveAs: () => void;
  onPrint: () => void;
  /** Absent for formats that are already a PDF or cannot be laid out for print. */
  onSaveAsPdf?: () => void;
  onClose: () => void;
  onChangeView: (v: ViewMode) => void;
  onEditImageExternal?: () => void;
  /** Present once a DOCX editor is mounted — drives docx's menus + save/print. */
  docxMenu?: DocxMenuApi | null;
  /** Wave 2 Read mode — menu/view-switch editing affordances hide; file + viewing actions stay. */
  readOnly?: boolean;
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
  onSaveAsPdf,
  onClose,
  onChangeView,
  onEditImageExternal,
  docxMenu,
  readOnly = false,
}: Pick<
  Props,
  | "doc"
  | "view"
  | "onSave"
  | "onSaveAs"
  | "onPrint"
  | "onSaveAsPdf"
  | "onClose"
  | "onChangeView"
  | "onEditImageExternal"
  | "docxMenu"
  | "readOnly"
>) {
  // macOS: these commands live in the system menu bar, not in the window.
  if (nativeMenuActive())
    return (
      <NativeDocumentMenus
        doc={doc}
        view={view}
        onSave={onSave}
        onSaveAs={onSaveAs}
        onPrint={onPrint}
        onSaveAsPdf={onSaveAsPdf}
        onClose={onClose}
        onChangeView={onChangeView}
        onEditImageExternal={onEditImageExternal}
        docxMenu={docxMenu}
        readOnly={readOnly}
      />
    );
  const menu = documentMenuKind(doc, docxMenu);
  if (menu.kind === "docx")
    return <DocxMenus api={menu.api} onSaveAs={onSaveAs} onClose={onClose} readOnly={readOnly} />;
  if (menu.kind === "none") return null;
  return (
    <TextMenus
      doc={doc}
      view={view}
      onSave={onSave}
      onSaveAs={onSaveAs}
      onPrint={onPrint}
      onSaveAsPdf={onSaveAsPdf}
      onClose={onClose}
      onChangeView={onChangeView}
      onEditImageExternal={onEditImageExternal}
      readOnly={readOnly}
    />
  );
}

function NativeDocumentMenus(
  props: Pick<
    Props,
    | "doc"
    | "view"
    | "onSave"
    | "onSaveAs"
    | "onPrint"
    | "onSaveAsPdf"
    | "onClose"
    | "onChangeView"
    | "onEditImageExternal"
    | "docxMenu"
    | "readOnly"
  >,
) {
  useNativeDocumentMenuModel(props);
  return null;
}

export const DocumentModeControls = memo(DocumentModeControlsImpl);

// Right-side toolbar controls group into 38px capsules (.vr-capsule): frosted panel glass, hairline
// border, soft shadow. The switch inside is a 32px round pill; its active state is the primary
// token at ~14% fill with the accent foreground (text-copper-hi resolves to paper inside chrome).
function DocumentModeControlsImpl({
  doc,
  view,
  onChangeView,
  readOnly = false,
}: Pick<Props, "doc" | "view" | "onChangeView" | "readOnly">) {
  // The switch stays in the same place while reading; raw source only shows while editing, so
  // reading always marks the page side as current.
  return (
    <div className="flex min-w-0 items-center gap-2 font-sans text-chrome-sm text-muted-2">
      <ViewSwitch
        format={doc.format}
        view={effectiveSwitchView(view, readOnly)}
        onChangeView={onChangeView}
      />
      <ScriptsSwitch format={doc.format} view={view} onChangeView={onChangeView} />
    </div>
  );
}

/** the host app own DOCX menu bar (File/Format/Insert) — drives the lifted bridge API, no Eigenpal UI.
 *  No "Open…" here: opening is the app-level brokered Open (DocActionBar/sidebar/Ctrl+O). The vendor's
 *  in-editor picker is intentionally never surfaced — it swapped the editor buffer without changing
 *  the active doc.path, so a later Save would write the new content over the original file. */
function DocxMenus({
  api,
  onSaveAs,
  onClose,
  readOnly = false,
}: {
  api: DocxMenuApi;
  onSaveAs: () => void;
  onClose: () => void;
  readOnly?: boolean;
}) {
  const fmt = (a: Parameters<DocxMenuApi["format"]>[0]) => () => api.format(a);
  return (
    <div className="-ml-2 flex items-center font-sans text-chrome-sm">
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
              hint={shortcutLabel("mod+s")}
              onRun={() => {
                api.save();
                close();
              }}
            >
              Save
            </Item>
            <Item
              hint={shortcutLabel("mod+shift+s")}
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
              hint={shortcutLabel("mod+p")}
              onRun={() => {
                api.print();
                close();
              }}
            >
              Print
            </Item>
            <Item
              onRun={() => {
                api.saveAsPdf();
                close();
              }}
            >
              Save as PDF…
            </Item>
            <Item
              hint={shortcutLabel("mod+w")}
              onRun={() => {
                onClose();
                close();
              }}
            >
              Close
            </Item>
          </>
        )}
      </Dropdown>
      {/* Format + Insert are pure editing menus — hidden in Read; File (save/print/close) stays. */}
      {!readOnly && (
        <>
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
                  hint={shortcutLabel("mod+b")}
                  onRun={() => {
                    fmt("bold")();
                    close();
                  }}
                >
                  Bold
                </Item>
                <Item
                  hint={shortcutLabel("mod+i")}
                  onRun={() => {
                    fmt("italic")();
                    close();
                  }}
                >
                  Italic
                </Item>
                <Item
                  hint={shortcutLabel("mod+u")}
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
        </>
      )}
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
  onSaveAsPdf,
  onClose,
  onChangeView,
  onEditImageExternal,
  readOnly = false,
}: {
  doc: LoadedDocument;
  view: ViewMode;
  onSave: () => void;
  onSaveAs: () => void;
  onPrint: () => void;
  /** Absent for formats that are already a PDF or cannot be laid out for print. */
  onSaveAsPdf?: () => void;
  onClose: () => void;
  onChangeView: (v: ViewMode) => void;
  onEditImageExternal?: () => void;
  readOnly?: boolean;
}) {
  const { spellcheck, wordWrap, toggleSpellcheck, toggleWordWrap } = useDocActionBarModel();
  const rules = textMenuRules(doc, readOnly);
  return (
    <div className="-ml-2 flex items-center font-sans text-chrome-sm">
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
            {rules.saveable && (
              <Item
                hint={shortcutLabel("mod+s")}
                onRun={() => {
                  onSave();
                  close();
                }}
              >
                Save
              </Item>
            )}
            {rules.saveAs && (
              <Item
                hint={shortcutLabel("mod+shift+s")}
                onRun={() => {
                  onSaveAs();
                  close();
                }}
              >
                Save As…
              </Item>
            )}
            {rules.editImage && onEditImageExternal && (
              <Item
                onRun={() => {
                  onEditImageExternal();
                  close();
                }}
              >
                Edit image externally…
              </Item>
            )}
            <Item
              hint={shortcutLabel("mod+p")}
              onRun={() => {
                onPrint();
                close();
              }}
            >
              Print
            </Item>
            {onSaveAsPdf && (
              <Item
                onRun={() => {
                  onSaveAsPdf();
                  close();
                }}
              >
                Save as PDF…
              </Item>
            )}
            <Item
              hint={shortcutLabel("mod+w")}
              onRun={() => {
                onClose();
                close();
              }}
            >
              Close
            </Item>
          </>
        )}
      </Dropdown>
      {/* The whole Edit menu (undo/cut/paste) is an editing surface — hidden in Read. */}
      {rules.showEditMenu && (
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
                hint={shortcutLabel("mod+z")}
                onRun={() => {
                  dispatchDocumentEditorCommand("undo");
                  close();
                }}
              >
                Undo
              </Item>
              <Item
                hint={shortcutLabel("mod+y")}
                onRun={() => {
                  dispatchDocumentEditorCommand("redo");
                  close();
                }}
              >
                Redo
              </Item>
              <Item
                hint={shortcutLabel("mod+x")}
                onRun={() => {
                  execEditCommand("cut");
                  close();
                }}
              >
                Cut
              </Item>
              <Item
                hint={shortcutLabel("mod+c")}
                onRun={() => {
                  execEditCommand("copy");
                  close();
                }}
              >
                Copy
              </Item>
              <Item
                hint={shortcutLabel("mod+v")}
                onRun={() => {
                  execEditCommand("paste");
                  close();
                }}
              >
                Paste
              </Item>
              <Item
                hint={shortcutLabel("mod+a")}
                onRun={() => {
                  selectAllInDocument(doc.format);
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
      {rules.showViewMenu && (
        <Dropdown
          variant="menu"
          label="View"
          title={menuTitle("View", "V")}
          panelWidth={150}
          accelerator="v"
        >
          {(close) => (
            <>
              {rules.htmlModes && (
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
              {/* Raw-source items reach the editing drawer — hidden in Read. HTML's
                  Interactive/Safe pair is a viewing control and stays. */}
              {rules.markdownSource && (
                <Item
                  active={view === "source"}
                  onRun={() => {
                    onChangeView(toggledSourceView(view));
                    close();
                  }}
                >
                  {view === "source" ? "Return to live editor" : "Raw source"}
                </Item>
              )}
              {rules.mdxModes && (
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
              {rules.editable && (
                <>
                  <Item
                    active={spellcheck}
                    onRun={() => {
                      toggleSpellcheck();
                      close();
                    }}
                  >
                    Spell check
                  </Item>
                  <Item
                    active={wordWrap}
                    onRun={() => {
                      toggleWordWrap();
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
  // Segmented two-way switch that stays in one place: Markdown Editor | Source, MDX Preview | Source.
  if (!usesPageSourceSwitch(format)) return null;
  const first = "Page";
  const { sourceOpen, bothOn, pageOn } = pageSourceSwitchStates(view);
  const seg = (on: boolean) =>
    `vr-press vr-focus h-7 rounded-full px-2.5 ${
      on ? "bg-copper/[0.14] text-copper-hi" : "text-muted-2 hover:bg-ink/40 hover:text-paper"
    }`;
  return (
    <div role="group" aria-label="View" className="flex items-center gap-0.5 select-none">
      <button
        type="button"
        aria-pressed={pageOn}
        aria-label={format === "md" ? "Show live editor" : "Show MDX preview"}
        title={format === "md" ? "Live editor" : "Preview"}
        onClick={() => onChangeView("preview")}
        className={seg(pageOn)}
      >
        {first}
      </button>
      {hasSideBySideView(format) && (
        <button
          type="button"
          aria-pressed={bothOn}
          aria-label="Show page and Markdown source side by side"
          title="Page and source side by side"
          onClick={() => onChangeView("both")}
          className={seg(bothOn)}
        >
          Both
        </button>
      )}
      <button
        type="button"
        aria-pressed={sourceOpen}
        aria-label={format === "md" ? "Show raw Markdown source" : "Show MDX source"}
        title={format === "md" ? "Raw Markdown source" : "MDX source"}
        onClick={() => onChangeView("source")}
        className={seg(sourceOpen)}
      >
        Source
      </button>
    </div>
  );
}

/** HTML scripts ON/OFF toggle (Interactive ↔ Safe), md-switch styling: label + sliding knob + state.
 *  ON (Interactive, page JS runs) is RED; OFF (Safe, scriptless render) is GREEN. Lives here in the
 *  action bar — same place/feel as md's preview/source switch — not in the page URL chrome. Returns
 *  null for every non-HTML format. */
function ScriptsSwitch({
  format,
  view,
  onChangeView,
}: {
  format: LoadedDocument["format"];
  view: ViewMode;
  onChangeView: (v: ViewMode) => void;
}) {
  if (!hasScriptsSwitch(format)) return null;
  // Red dot = ON (scripts run), green = OFF (Safe); the colour + position carry state.
  const interactive = htmlScriptsOn(view);
  return (
    <div
      className="flex items-center gap-2 px-1.5 select-none"
      title={
        interactive
          ? `Scripts ON — the page runs like a browser tab (remote scripts, fonts, network), but in an origin-isolated sandbox that can't touch ${hostAppName()} or your files. Click for Safe (scriptless render).`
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
        onClick={() => onChangeView(scriptsToggleTarget(view))}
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
