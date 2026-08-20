import { useState, type CSSProperties, type ReactNode } from "react";
import { FileArrowUp } from "@phosphor-icons/react/dist/icons/FileArrowUp";
import { FilePlus } from "@phosphor-icons/react/dist/icons/FilePlus";
import { ClipboardText } from "@phosphor-icons/react/dist/icons/ClipboardText";
import { GlobeSimple } from "@phosphor-icons/react/dist/icons/GlobeSimple";
import { normalizeLivePreviewUrl } from "../documents/web/webUrl";
import { getRecentUrls } from "../state/recentUrls";
import { formatShortcut } from "../platform";

function looksLikeLocalPath(input: string) {
  return (
    /^file:\/\//i.test(input) ||
    /^[a-z]:[\\/]/i.test(input) ||
    /^\\\\/.test(input) ||
    /^\/[^/]/.test(input)
  );
}
import { ModalShell } from "./ModalShell";

// Presentational shell chrome for App: confirmation dialogs, the document stats bar, and the empty
// state. Pure leaf components — no app state, no file semantics. Extracted from App.tsx so the
// shell composition stays readable.

export function QuitConfirm({
  dirtyNames,
  onQuit,
  onQuitWithoutSaving,
  onSaveAll,
  onCancel,
}: {
  dirtyNames: string[];
  onQuit: () => void;
  onQuitWithoutSaving?: () => void;
  onSaveAll?: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalShell label="Unsaved changes" onClose={onCancel} width={480} role="alertdialog">
      <p className="mb-1 font-serif text-lg font-semibold text-paper">Unsaved changes</p>
      <p className="mb-5 text-sm text-muted">
        You have file-backed or Word documents with unsaved changes that will be lost if you quit.
        (Untitled text drafts are kept and restored automatically.)
      </p>
      {dirtyNames.length > 0 && (
        <ul className="mb-5 max-h-40 overflow-y-auto rounded border border-line bg-ink/20 px-3 py-2 font-mono text-xs text-paper">
          {dirtyNames.map((name) => (
            <li key={name} className="truncate py-0.5">
              {name}
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end gap-2 font-sans text-xs">
        <button
          type="button"
          onClick={onCancel}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onQuitWithoutSaving ?? onQuit}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-danger/60 hover:text-paper"
        >
          Quit without saving
        </button>
        {onSaveAll ? (
          <button
            type="button"
            onClick={onSaveAll}
            className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30"
          >
            Save All
          </button>
        ) : (
          <button
            type="button"
            onClick={onQuit}
            className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30"
          >
            Quit
          </button>
        )}
      </div>
    </ModalShell>
  );
}

export function CloseConfirm({
  title,
  onSave,
  onDontSave,
  onCancel,
}: {
  title: string;
  onSave: () => void;
  onDontSave: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalShell label="Save changes?" onClose={onCancel} width={420} role="alertdialog">
      <p className="mb-1 font-serif text-lg font-semibold text-paper">Save changes?</p>
      <p className="mb-5 text-sm text-muted">“{title}” has unsaved changes. Save before closing?</p>
      <div className="flex justify-end gap-2 font-sans text-xs">
        <button
          type="button"
          onClick={onCancel}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onDontSave}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-danger/60 hover:text-paper"
        >
          Don't save
        </button>
        <button
          type="button"
          onClick={onSave}
          className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30"
        >
          Save
        </button>
      </div>
    </ModalShell>
  );
}

export function CloseAllConfirm({
  dirtyNames,
  onSaveAll,
  onDontSave,
  onCancel,
}: {
  dirtyNames: string[];
  onSaveAll: () => void;
  onDontSave: () => void;
  onCancel: () => void;
}) {
  const n = dirtyNames.length;
  return (
    <ModalShell
      label="Save changes before closing?"
      onClose={onCancel}
      width={480}
      role="alertdialog"
    >
      <p className="mb-1 font-serif text-lg font-semibold text-paper">
        Save changes before closing?
      </p>
      <p className="mb-3 text-sm text-muted">
        {n} document{n === 1 ? "" : "s"} {n === 1 ? "has" : "have"} unsaved changes — choose what to
        save before closing all tabs.
      </p>
      <ul className="mb-5 max-h-40 overflow-auto rounded border border-line bg-ink/40 px-3 py-2 font-mono text-xs text-muted-2">
        {dirtyNames.map((name) => (
          <li key={name} className="truncate">
            {name}
            <span className="text-copper-hi"> *</span>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2 font-sans text-xs">
        <button
          type="button"
          onClick={onCancel}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onDontSave}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-danger/60 hover:text-paper"
        >
          Don't Save
        </button>
        <button
          type="button"
          onClick={onSaveAll}
          className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30"
        >
          Save All
        </button>
      </div>
    </ModalShell>
  );
}

// HTML site session close/save chooser: a tab can have several dirty local pages, so offer
// Save current / Save all / Discard all / Cancel (listing the dirty page names) instead of the
// single-doc Save / Don't Save prompt. Reused for Ctrl+S with multiple dirty pages (mode "save",
// no close) and for closing a dirty HTML tab (mode "close").
export function HtmlCloseConfirm({
  title,
  mode,
  activeName,
  dirtyNames,
  onSaveCurrent,
  onSaveAll,
  onDiscardAll,
  onCancel,
}: {
  title: string;
  mode: "save" | "close";
  activeName: string;
  dirtyNames: string[];
  onSaveCurrent: () => void;
  onSaveAll: () => void;
  onDiscardAll: () => void;
  onCancel: () => void;
}) {
  const closing = mode === "close";
  const n = dirtyNames.length;
  return (
    <ModalShell
      label={closing ? "Save changes before closing?" : "Unsaved pages"}
      onClose={onCancel}
      width={480}
    >
      <p className="mb-1 font-serif text-lg font-semibold text-paper">
        {closing ? "Save changes before closing?" : "Unsaved pages"}
      </p>
      <p className="mb-3 text-sm text-muted">
        “{title}” has {n} unsaved {n === 1 ? "page" : "pages"}
        {closing ? " — choose what to save before closing this tab." : "."}
      </p>
      <ul className="mb-5 max-h-40 overflow-auto rounded border border-line bg-ink/40 px-3 py-2 font-mono text-xs text-muted-2">
        {dirtyNames.map((name) => (
          <li key={name} className="truncate">
            {name}
            <span className="text-copper-hi"> *</span>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2 font-sans text-xs">
        <button
          type="button"
          onClick={onCancel}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onDiscardAll}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-danger/60 hover:text-paper"
        >
          Discard all
        </button>
        <button
          type="button"
          onClick={onSaveCurrent}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-copper hover:text-copper-hi"
          title={`Save ${activeName}`}
        >
          Save current
        </button>
        <button
          type="button"
          onClick={onSaveAll}
          className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30"
        >
          Save all
        </button>
      </div>
    </ModalShell>
  );
}

export function BlockDraftViewConfirm({
  onDone,
  onDiscard,
  onStay,
  error,
}: {
  onDone: () => void;
  onDiscard: () => void;
  onStay: () => void;
  error?: string | null;
}) {
  return (
    <ModalShell label="Unsaved block edit" onClose={onStay} width={460} role="alertdialog">
      <p className="mb-1 font-serif text-lg font-semibold text-paper">Unsaved block edit</p>
      <p className="mb-3 text-sm text-muted">
        You have an open block edit with unsaved changes. Save this block before leaving the view?
      </p>
      {error && (
        <p
          role="alert"
          className="mb-3 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-red-300"
        >
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 font-sans text-xs">
        <button
          type="button"
          onClick={onStay}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
        >
          Stay
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-danger/60 hover:text-paper"
        >
          Discard
        </button>
        <button
          type="button"
          onClick={onDone}
          className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30"
        >
          Done
        </button>
      </div>
    </ModalShell>
  );
}

// The watched file changed on disk while the user had unsaved edits. Offer an explicit choice
// instead of silently clobbering either side.
export function ConflictReload({
  name,
  onReload,
  onKeep,
}: {
  name: string;
  onReload: () => void;
  onKeep: () => void;
}) {
  return (
    <ModalShell label="File changed on disk" onClose={onKeep} width={460} role="alertdialog">
      <p className="mb-1 font-serif text-lg font-semibold text-paper">File changed on disk</p>
      <p className="mb-5 text-sm text-muted">
        “{name}” changed outside ViewRight while you have unsaved edits. Reload from disk to discard
        your edits, or keep your version and ignore the on-disk change.
      </p>
      <div className="flex justify-end gap-2 font-sans text-xs">
        <button
          type="button"
          onClick={onKeep}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
        >
          Keep my changes
        </button>
        <button
          type="button"
          onClick={onReload}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-danger/60 hover:text-paper"
        >
          Reload from disk
        </button>
      </div>
    </ModalShell>
  );
}

export function OpenUrlDialog({
  onOpen,
  onCancel,
}: {
  onOpen: (input: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const recent = getRecentUrls();
  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!normalizeLivePreviewUrl(trimmed) && !looksLikeLocalPath(trimmed)) {
      setError("Enter a URL, localhost preview, bare domain, or local file path.");
      return;
    }
    onOpen(trimmed);
  };
  return (
    <ModalShell label="Open URL" onClose={onCancel} width={460}>
      <p className="mb-1 font-serif text-lg font-semibold text-paper">Open URL</p>
      <p className="mb-4 text-sm text-muted">
        Open a localhost preview, web URL, or local file in a ViewRight tab.
      </p>
      <input
        value={value}
        aria-invalid={!!error}
        aria-describedby={error ? "open-url-error" : undefined}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError("");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
          if (e.key === "Escape") onCancel();
        }}
        className={`vr-focus w-full rounded border bg-ink px-3 py-2 font-mono text-sm text-paper focus:border-copper ${error ? "border-danger/70" : "border-line"}`}
        placeholder="e.g. localhost:5173 or D:\Docs\file.md"
      />
      {error && (
        <p id="open-url-error" className="mt-2 font-sans text-xs text-danger">
          {error}
        </p>
      )}
      {recent.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 font-sans text-xs uppercase tracking-wide text-muted-2">Recent</p>
          <div className="flex flex-col gap-1">
            {recent.map((url) => (
              <button
                key={url}
                type="button"
                onClick={() => onOpen(url)}
                title={url}
                className="vr-press vr-focus truncate rounded border border-line px-3 py-1 text-left font-mono text-xs text-muted hover:border-copper hover:text-paper"
              >
                {url}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2 font-sans text-xs">
        <button
          type="button"
          onClick={onCancel}
          className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={submit}
          className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30"
        >
          Open
        </button>
      </div>
    </ModalShell>
  );
}

export function AppErrorNotice({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <ModalShell label="Couldn’t open that" onClose={onClose} width={560} align="top">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-copper/40 font-sans text-sm text-copper-hi">
          !
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-serif text-lg font-semibold text-paper">Couldn’t open that</p>
          <p className="mt-1 text-sm text-muted">{message}</p>
        </div>
        <button
          type="button"
          aria-label="Close error"
          title="Close error"
          onClick={onClose}
          className="vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded font-sans text-sm text-muted hover:bg-ink/40 hover:text-paper"
        >
          ×
        </button>
      </div>
    </ModalShell>
  );
}

/** The empty-state hero: a stack of offset document cards with the accent sheet on top — reads as
 *  "a viewer for many formats" without leaning on a logo we don't have yet. Decorative (aria-hidden). */
function DocStackMark() {
  return (
    <svg
      viewBox="0 0 96 96"
      width="84"
      height="84"
      fill="none"
      aria-hidden="true"
      className="text-copper"
    >
      <rect
        x="20"
        y="22"
        width="46"
        height="58"
        rx="6"
        className="fill-paper/5 stroke-line"
        strokeWidth="2"
        transform="rotate(-8 43 51)"
      />
      <rect
        x="28"
        y="18"
        width="46"
        height="58"
        rx="6"
        className="fill-paper/5 stroke-line"
        strokeWidth="2"
        transform="rotate(5 51 47)"
      />
      <rect
        x="26"
        y="16"
        width="44"
        height="60"
        rx="6"
        className="fill-copper/15 stroke-copper/60"
        strokeWidth="2"
      />
      <path
        d="M34 34h28M34 44h28M34 54h20"
        className="stroke-copper"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EmptyTile({
  icon,
  label,
  hint,
  onClick,
  primary,
  ariaLabel,
  title,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
  primary?: boolean;
  ariaLabel: string;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={title}
      className={`vr-press vr-focus group flex items-center gap-3 rounded-lg border px-3.5 py-3 text-left hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/15 ${
        primary
          ? "border-copper/40 bg-copper/15 hover:bg-copper/25"
          : "border-line hover:border-copper/50 hover:bg-paper/5"
      }`}
    >
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-md ${primary ? "bg-copper/25 text-copper-hi" : "bg-paper/5 text-muted group-hover:text-copper-hi"}`}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span
          className={`block truncate font-sans text-sm ${primary ? "text-copper-hi" : "text-paper/90"}`}
        >
          {label}
        </span>
        <span className="block truncate font-mono text-[10px] uppercase tracking-wide text-muted-2">
          {hint}
        </span>
      </span>
    </button>
  );
}

const EMPTY_ICON_SIZE = 16;

export function EmptyState({
  onNew,
  onOpenDialog,
  onOpenUrl,
  onOpenClipboard,
  recents,
  onOpenRecent,
}: {
  onNew: () => void;
  onOpenDialog: () => void;
  onOpenUrl: () => void;
  onOpenClipboard: () => void;
  recents?: import("../state/library").FileEntry[];
  onOpenRecent?: (entry: import("../state/library").FileEntry) => void;
}) {
  return (
    <div className="flex h-full w-[342px] max-w-[calc(100vw-3rem)] min-w-0 flex-col items-center justify-center gap-6 px-4 text-center text-muted sm:w-full sm:max-w-full sm:px-6">
      <div className="vr-rise">
        <DocStackMark />
      </div>
      <div
        className="vr-rise w-full min-w-0 max-w-md space-y-1.5"
        style={{ "--rise-delay": "60ms" } as CSSProperties}
      >
        <p className="text-balance font-serif text-2xl text-paper/90 sm:text-3xl">
          Open a document to read.
        </p>
        <p className="font-sans text-xs text-muted">
          Local files stay local. Pick a document, start a draft, or open a URL preview.
        </p>
      </div>
      <div
        className="vr-rise grid w-full max-w-[300px] grid-cols-1 gap-2 sm:max-w-md sm:grid-cols-2"
        style={{ "--rise-delay": "120ms" } as CSSProperties}
      >
        <EmptyTile
          primary
          onClick={onOpenDialog}
          ariaLabel="Open file…"
          title={`Open a file (${formatShortcut("Ctrl+O")})`}
          hint={formatShortcut("Ctrl+O")}
          label="Open file…"
          icon={<FileArrowUp size={EMPTY_ICON_SIZE} weight="regular" />}
        />
        <EmptyTile
          onClick={() => onNew()}
          ariaLabel="New text"
          title={`New text draft (${formatShortcut("Ctrl+N")})`}
          hint={formatShortcut("Ctrl+N")}
          label="New text"
          icon={<FilePlus size={EMPTY_ICON_SIZE} weight="regular" />}
        />
        <EmptyTile
          onClick={onOpenUrl}
          ariaLabel="Open URL…"
          title="Open a URL preview"
          hint="localhost"
          label="Open URL…"
          icon={<GlobeSimple size={EMPTY_ICON_SIZE} weight="regular" />}
        />
        <EmptyTile
          onClick={onOpenClipboard}
          ariaLabel="From clipboard"
          title={`Open files, an image, or text from the clipboard (${formatShortcut("Ctrl+Shift+V")})`}
          hint={formatShortcut("Ctrl+Shift+V")}
          label="From clipboard"
          icon={<ClipboardText size={EMPTY_ICON_SIZE} weight="regular" />}
        />
      </div>
      <div
        className="vr-rise flex w-full min-w-0 max-w-sm flex-col items-center gap-2"
        style={{ "--rise-delay": "180ms" } as CSSProperties}
      >
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {["md", "txt", "pdf", "html", "docx", "images"].map((f) => (
            <span
              key={f}
              className="rounded border border-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-muted-2"
            >
              {f}
            </span>
          ))}
        </div>
        <p className="font-sans text-[11px] text-muted-2">…or drag them onto the window</p>
      </div>
      {recents && recents.length > 0 && onOpenRecent && (
        <div
          className="vr-rise w-full max-w-[300px] sm:max-w-md"
          style={{ "--rise-delay": "240ms" } as CSSProperties}
        >
          <p className="mb-1.5 font-sans text-[10px] uppercase tracking-[0.2em] text-muted-2">
            Recent
          </p>
          <div className="flex flex-col gap-1">
            {recents.slice(0, 5).map((r) => (
              <button
                type="button"
                key={r.token}
                onClick={() => onOpenRecent(r)}
                className="vr-press vr-focus truncate rounded border border-line px-3 py-1.5 text-left font-mono text-xs text-muted hover:border-copper/50 hover:text-paper"
              >
                {r.displayName}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
