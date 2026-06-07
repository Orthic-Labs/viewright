import { useState, type ReactNode } from "react";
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

/** The empty-state hero: a stack of offset document cards with the accent sheet on top — reads as
 *  "a viewer for many formats" without leaning on a logo we don't have yet. Decorative (aria-hidden). */
function DocStackMark() {
  return (
    <svg viewBox="0 0 96 96" width="84" height="84" fill="none" aria-hidden="true" className="text-copper">
      <rect x="20" y="22" width="46" height="58" rx="6" className="fill-paper/5 stroke-line" strokeWidth="2" transform="rotate(-8 43 51)" />
      <rect x="28" y="18" width="46" height="58" rx="6" className="fill-paper/5 stroke-line" strokeWidth="2" transform="rotate(5 51 47)" />
      <rect x="26" y="16" width="44" height="60" rx="6" className="fill-copper/15 stroke-copper/60" strokeWidth="2" />
      <path d="M34 34h28M34 44h28M34 54h20" className="stroke-copper" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function EmptyTile({ icon, label, hint, onClick, primary, ariaLabel, title }: { icon: ReactNode; label: string; hint: string; onClick: () => void; primary?: boolean; ariaLabel: string; title: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={ariaLabel}
      title={title}
      className={`vr-press vr-focus group flex items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors ${
        primary
          ? "border-copper/40 bg-copper/15 hover:bg-copper/25"
          : "border-line hover:border-copper/50 hover:bg-paper/5"
      }`}
    >
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-md ${primary ? "bg-copper/25 text-copper-hi" : "bg-paper/5 text-muted group-hover:text-copper-hi"}`}>
        {icon}
      </span>
      <span className="min-w-0">
        <span className={`block truncate font-sans text-sm ${primary ? "text-copper-hi" : "text-paper/90"}`}>{label}</span>
        <span className="block truncate font-mono text-[10px] uppercase tracking-wide text-muted-2">{hint}</span>
      </span>
    </button>
  );
}

const EMPTY_ICON = "size-4";

export function EmptyState({ onNew, onOpenDialog, onOpenUrl, onOpenClipboard }: { onNew: () => void; onOpenDialog: () => void; onOpenUrl: () => void; onOpenClipboard: () => void }) {
  return (
    <div className="flex h-full w-[342px] max-w-[calc(100vw-3rem)] min-w-0 flex-col items-center justify-center gap-6 px-4 text-center text-muted sm:w-full sm:max-w-full sm:px-6">
      <DocStackMark />
      <div className="w-full min-w-0 max-w-md space-y-1.5">
        <p className="text-balance font-serif text-2xl text-paper/90 sm:text-3xl">Open a document to read.</p>
        <p className="font-mono text-xs text-muted">Local files stay local. Pick a document, start a draft, or open a loopback preview.</p>
      </div>
      <div className="grid w-full max-w-[300px] grid-cols-1 gap-2 sm:max-w-md sm:grid-cols-2">
        <EmptyTile
          primary
          onClick={onOpenDialog}
          ariaLabel="Open a file"
          title="Open a file (Ctrl+O)"
          hint="Ctrl+O"
          label="Open file…"
          icon={
            <svg viewBox="0 0 24 24" className={EMPTY_ICON} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z" />
            </svg>
          }
        />
        <EmptyTile
          onClick={onNew}
          ariaLabel="New text document"
          title="New text draft (Ctrl+N)"
          hint="Ctrl+N"
          label="New text"
          icon={
            <svg viewBox="0 0 24 24" className={EMPTY_ICON} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
              <path d="M14 3v5h5M12 12v6M9 15h6" />
            </svg>
          }
        />
        <EmptyTile
          onClick={onOpenUrl}
          ariaLabel="Open a URL preview"
          title="Open a loopback URL preview"
          hint="localhost"
          label="Open URL…"
          icon={
            <svg viewBox="0 0 24 24" className={EMPTY_ICON} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c2.5 2.4 3.9 5.6 4 9-.1 3.4-1.5 6.6-4 9-2.5-2.4-3.9-5.6-4-9 .1-3.4 1.5-6.6 4-9Z" />
            </svg>
          }
        />
        <EmptyTile
          onClick={onOpenClipboard}
          ariaLabel="Open from clipboard"
          title="Open files, an image, or text from the clipboard (Ctrl+Shift+V)"
          hint="Ctrl+Shift+V"
          label="From clipboard"
          icon={
            <svg viewBox="0 0 24 24" className={EMPTY_ICON} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="8" y="3" width="8" height="4" rx="1" />
              <path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3" />
            </svg>
          }
        />
      </div>
      <div className="flex w-full min-w-0 max-w-sm flex-col items-center gap-2">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {["md", "txt", "pdf", "html", "docx", "images"].map((f) => (
            <span key={f} className="rounded border border-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-muted-2">
              {f}
            </span>
          ))}
        </div>
        <p className="font-mono text-[11px] text-muted-2">…or drag them onto the window</p>
      </div>
    </div>
  );
}
