import { useState } from "react";
import { isUntitled, type LoadedDocument } from "../documents/types";
import { getRecentUrls } from "../state/recentUrls";

// Presentational shell chrome for App: confirmation dialogs, the document stats bar, and the empty
// state. Pure leaf components — no app state, no file semantics. Extracted from App.tsx so the
// shell composition stays readable.

function isLoopbackPreviewUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch (_) {
    return false;
  }
}

export function QuitConfirm({ onQuit, onCancel }: { onQuit: () => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div className="vr-pop w-[440px] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-1 font-serif text-lg font-semibold text-paper">Unsaved changes</p>
        <p className="mb-5 text-sm text-muted">
          You have file-backed or Word documents with unsaved changes that will be lost if you quit. (Untitled text drafts are kept and restored automatically.) Quit anyway?
        </p>
        <div className="flex justify-end gap-2 font-mono text-xs">
          <button onClick={onCancel} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
            Cancel
          </button>
          <button onClick={onQuit} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-red-500/60 hover:text-paper">
            Quit anyway
          </button>
        </div>
      </div>
    </div>
  );
}

export function CloseConfirm({ title, onSave, onDontSave, onCancel }: { title: string; onSave: () => void; onDontSave: () => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div className="vr-pop w-[420px] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-1 font-serif text-lg font-semibold text-paper">Save changes?</p>
        <p className="mb-5 text-sm text-muted">
          “{title}” has unsaved changes. Save before closing?
        </p>
        <div className="flex justify-end gap-2 font-mono text-xs">
          <button onClick={onCancel} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
            Cancel
          </button>
          <button onClick={onDontSave} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-red-500/60 hover:text-paper">
            Don't save
          </button>
          <button onClick={onSave} className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30">
            Save
          </button>
        </div>
      </div>
    </div>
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
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div className="vr-pop w-[480px] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-1 font-serif text-lg font-semibold text-paper">{closing ? "Save changes before closing?" : "Unsaved pages"}</p>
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
        <div className="flex justify-end gap-2 font-mono text-xs">
          <button onClick={onCancel} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
            Cancel
          </button>
          <button onClick={onDiscardAll} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-red-500/60 hover:text-paper">
            Discard all
          </button>
          <button onClick={onSaveCurrent} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-copper hover:text-copper-hi" title={`Save ${activeName}`}>
            Save current
          </button>
          <button onClick={onSaveAll} className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30">
            Save all
          </button>
        </div>
      </div>
    </div>
  );
}

// The watched file changed on disk while the user had unsaved edits. Offer an explicit choice
// instead of silently clobbering either side.
export function ConflictReload({ name, onReload, onKeep }: { name: string; onReload: () => void; onKeep: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onKeep}>
      <div className="vr-pop w-[460px] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-1 font-serif text-lg font-semibold text-paper">File changed on disk</p>
        <p className="mb-5 text-sm text-muted">
          “{name}” changed outside ViewRight while you have unsaved edits. Reload from disk to discard your
          edits, or keep your version and ignore the on-disk change.
        </p>
        <div className="flex justify-end gap-2 font-mono text-xs">
          <button onClick={onKeep} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
            Keep my changes
          </button>
          <button onClick={onReload} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:border-red-500/60 hover:text-paper">
            Reload from disk
          </button>
        </div>
      </div>
    </div>
  );
}

export function OpenUrlDialog({ onOpen, onCancel }: { onOpen: (input: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const recent = getRecentUrls();
  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!isLoopbackPreviewUrl(trimmed)) {
      setError("Use localhost, 127.0.0.1, or [::1].");
      return;
    }
    onOpen(trimmed);
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={onCancel}>
      <div className="vr-pop w-[460px] rounded-xl border border-line bg-panel-2 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-1 font-serif text-lg font-semibold text-paper">Open URL</p>
        <p className="mb-4 text-sm text-muted">Live Preview v1 accepts loopback developer servers only.</p>
        <input
          autoFocus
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
          className={`vr-focus w-full rounded border bg-ink px-3 py-2 font-mono text-sm text-paper focus:border-copper ${error ? "border-red-500/70" : "border-line"}`}
          placeholder="e.g. localhost:5173"
        />
        {error && (
          <p id="open-url-error" className="mt-2 font-mono text-xs text-red-300">
            {error}
          </p>
        )}
        {recent.length > 0 && (
          <div className="mt-4">
            <p className="mb-1.5 font-mono text-xs uppercase tracking-wide text-muted-2">Recent</p>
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
        <div className="mt-5 flex justify-end gap-2 font-mono text-xs">
          <button onClick={onCancel} className="vr-press vr-focus rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
            Cancel
          </button>
          <button onClick={submit} className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30">
            Open
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppErrorNotice({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/30 px-4 pt-24" onClick={onClose}>
      <div className="vr-pop w-[560px] max-w-full rounded-xl border border-copper/40 bg-panel-2 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-copper/40 font-mono text-sm text-copper-hi">!</div>
          <div className="min-w-0 flex-1">
            <p className="font-serif text-lg font-semibold text-paper">Couldn’t open that</p>
            <p className="mt-1 text-sm text-muted">{message}</p>
          </div>
          <button
            type="button"
            aria-label="Close error"
            title="Close error"
            onClick={onClose}
            className="vr-press vr-focus flex h-8 w-8 shrink-0 items-center justify-center rounded font-mono text-sm text-muted hover:bg-ink/40 hover:text-paper"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}

// Document stats — words / chars / reading time for text-bearing formats. Zero startup cost
// (lives in the shell). PDF shows page count in its own toolbar; DOCX stats are editor-owned.
export function StatusBar({ doc, text }: { doc: LoadedDocument; text: string }) {
  if (doc.format === "pdf" || doc.format === "docx" || doc.format === "web" || doc.format === "image") return null;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const mins = words ? Math.max(1, Math.round(words / 230)) : 0;
  return (
    <div className="no-print vr-chrome flex shrink-0 items-center justify-end gap-3 border-t border-line bg-panel px-4 py-1 font-mono text-[11px] text-muted-2 tabular-nums">
      {isUntitled(doc.path) && (
        <span className="mr-auto inline-flex items-center gap-1 normal-case text-muted" title="Unsaved drafts are kept locally and restored next launch">
          <span className="h-1.5 w-1.5 rounded-full bg-accent2" aria-hidden="true" />
          draft saved
        </span>
      )}
      <span>{words.toLocaleString()} words</span>
      <span>{text.length.toLocaleString()} chars</span>
      <span>~{mins} min read</span>
    </div>
  );
}

export function EmptyState({ onNew, onOpenDialog, onOpenUrl, onOpenClipboard }: { onNew: () => void; onOpenDialog: () => void; onOpenUrl: () => void; onOpenClipboard: () => void }) {
  return (
    <div className="flex h-full w-[342px] max-w-[calc(100vw-3rem)] min-w-0 flex-col items-center justify-center gap-4 px-4 text-center text-muted sm:w-full sm:max-w-full sm:px-6">
      <div className="w-full min-w-0 max-w-md space-y-1">
        <p className="text-balance font-serif text-2xl text-paper/90 sm:text-3xl">Open a document to read.</p>
        <p className="font-mono text-xs text-muted">Local files stay local. Pick a document, start a draft, or open a loopback preview.</p>
      </div>
      <div className="grid w-full max-w-[220px] grid-cols-1 gap-2 sm:flex sm:max-w-sm sm:flex-wrap sm:justify-center">
        <button onClick={onNew} className="vr-press vr-focus rounded border border-line px-4 py-2 font-mono text-sm hover:border-copper hover:text-copper-hi sm:min-w-[104px]">
          New text
        </button>
        <button onClick={onOpenDialog} className="vr-press vr-focus rounded bg-copper/20 px-4 py-2 font-mono text-sm text-copper-hi hover:bg-copper/30 sm:min-w-[104px]">
          Open file…
        </button>
        <button onClick={onOpenUrl} className="vr-press vr-focus rounded border border-line px-4 py-2 font-mono text-sm hover:border-copper hover:text-copper-hi sm:min-w-[104px]">
          Open URL…
        </button>
        <button onClick={onOpenClipboard} title="Open files copied in Explorer (Ctrl+Shift+V)" className="vr-press vr-focus rounded border border-line px-4 py-2 font-mono text-sm hover:border-copper hover:text-copper-hi sm:min-w-[104px]">
          From clipboard
        </button>
      </div>
      <p className="w-full min-w-0 max-w-xs font-mono text-xs text-muted-2 sm:max-w-sm">drag md, txt, pdf, html, docx, or images onto the window</p>
    </div>
  );
}
