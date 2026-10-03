import { useState } from "react";
import { normalizeLivePreviewUrl } from "../documents/web/webUrl";
import { getRecentUrls } from "../state/recentUrls";

function looksLikeLocalPath(input: string) {
  return (
    /^file:\/\//i.test(input) ||
    /^[a-z]:[\\/]/i.test(input) ||
    /^\\\\/.test(input) ||
    /^\/[^/]/.test(input)
  );
}
import { ModalShell } from "./ModalShell";

// Presentational shell chrome for App: confirmation dialogs and the Open-URL dialog. Pure leaf
// components — no app state, no file semantics. Extracted from App.tsx so the shell composition
// stays readable. (The Start page moved to src/app/shell/StartPage.tsx in Wave 3.)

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
