import { useEffect, useRef, useState } from "react";
import { EditorState, Plugin, PluginKey } from "prosemirror-state";
import { toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { baseKeymap } from "prosemirror-commands";
import { EditorView } from "prosemirror-view";
import { useBlockDrafts } from "../../app/BlockDraftContext";
import type { BlockDraftIdentity, BlockDraftSnapshot } from "../../app/blockDrafts";
import { htmlVisualSchema, parseHtmlToPm } from "./htmlPmParse";
import { serializePmToHtmlFragment } from "./htmlPmSerialize";
import { sanitizeHtmlForVisual, sanitizeHtmlPasteFragment } from "./htmlVisualSanitize";
import { trackHtmlObserver, trackHtmlProseMirror } from "./htmlResourceLifecycle";

function wrapped(tag: string, inner: string): string {
  const clean = sanitizeHtmlForVisual(inner);
  if (tag === "li") return `<ul><li>${clean}</li></ul>`;
  if (tag === "td" || tag === "th")
    return `<table><tbody><tr><${tag}>${clean}</${tag}></tr></tbody></table>`;
  return `<${tag}>${clean}</${tag}>`;
}

function innerFromDoc(tag: string, doc: ReturnType<typeof parseHtmlToPm>): string {
  const serialized = serializePmToHtmlFragment(doc);
  const container = document.createElement("div");
  container.innerHTML = serialized;
  const root = container.querySelector(tag);
  return root ? root.innerHTML : sanitizeHtmlForVisual(serialized);
}

export function HtmlSafeBlockEditor({
  identity,
  snapshot,
  geometry,
  onClose,
}: {
  identity: BlockDraftIdentity;
  snapshot: BlockDraftSnapshot;
  geometry: { left: number; top: number; width: number; height: number };
  onClose: () => void;
}) {
  const drafts = useBlockDrafts();
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapperRef = useRef<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveGeometry, setLiveGeometry] = useState(geometry);
  const tag = snapshot.blockKind.replace(/^html:/, "") || "p";

  // Keep overlay positioned by reported geometry; reposition on resize via ResizeObserver
  // while open. Geometry comes from the Safe iframe's ResizeObserver + scroll/resize.
  useEffect(() => {
    setLiveGeometry(geometry);
  }, [geometry]);

  // Observe the overlay itself for size changes that could push it off-screen; re-clamp.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      // Trigger re-render to re-clamp within viewport; geometry prop already covers iframe shifts.
      setLiveGeometry((prev) => ({ ...prev }));
    });
    trackHtmlObserver(1);
    observer.observe(el);
    return () => {
      observer.disconnect();
      trackHtmlObserver(-1);
    };
  }, []);

  useEffect(() => {
    const mount = host.current;
    if (!mount) return;
    const initial = parseHtmlToPm(
      wrapped(tag, snapshot.currentText),
      Number(snapshot.originalRevision) || 0,
    );
    const paste = new Plugin({
      key: new PluginKey("htmlSafeBlockPaste"),
      props: {
        handlePaste(view, event) {
          const html = event.clipboardData?.getData("text/html");
          if (!html) return false;
          event.preventDefault();
          const parsed = parseHtmlToPm(wrapped(tag, sanitizeHtmlPasteFragment(html)), 0);
          view.dispatch(view.state.tr.replaceSelection(parsed.slice(0, parsed.content.size)));
          return true;
        },
      },
    });
    const view = new EditorView(mount, {
      state: EditorState.create({
        schema: htmlVisualSchema,
        doc: initial,
        plugins: [
          history(),
          keymap({ "Mod-z": undo, "Mod-y": redo, "Mod-Shift-z": redo }),
          keymap(baseKeymap),
          paste,
        ],
      }),
      dispatchTransaction(transaction) {
        const next = view.state.apply(transaction);
        view.updateState(next);
        if (transaction.docChanged) drafts.update(identity, innerFromDoc(tag, next.doc));
      },
    });
    trackHtmlProseMirror(1);
    viewRef.current = view;
    view.focus();
    return () => {
      view.destroy();
      viewRef.current = null;
      trackHtmlProseMirror(-1);
    };
  }, [drafts, identity, snapshot.currentText, snapshot.originalRevision, tag]);

  const discard = async () => {
    const result = await drafts.resolve(identity, "view-change", "discard");
    if (result.outcome === "discarded" || result.outcome === "missing") onClose();
  };
  const done = async () => {
    const view = viewRef.current;
    if (view) drafts.update(identity, innerFromDoc(tag, view.state.doc));
    const result = await drafts.resolve(identity, "manual-save", "done");
    if (result.outcome === "done") onClose();
    else if (result.outcome === "failed") setError(result.reason);
  };
  const mark = (name: "strong" | "em") => {
    const view = viewRef.current;
    const type = htmlVisualSchema.marks[name];
    if (view && type) toggleMark(type)(view.state, view.dispatch, view);
  };

  // Click elsewhere must NOT silently commit: no document-level click handler commits.
  // Only Done commits; Cancel/Escape discard; focus loss is ignored.
  return (
    <section
      ref={wrapperRef as unknown as React.RefObject<HTMLDivElement>}
      className="fixed z-30 rounded border border-copper bg-panel p-2 shadow-2xl"
      data-testid="html-safe-block-editor"
      role="dialog"
      aria-label="Edit Safe HTML block"
      aria-modal="true"
      style={{
        left: Math.max(
          8,
          Math.min(window.innerWidth - Math.max(300, liveGeometry.width) - 8, liveGeometry.left),
        ),
        top: Math.max(8, Math.min(window.innerHeight - 160 - 8, liveGeometry.top)),
        width: Math.max(300, liveGeometry.width),
        minHeight: Math.max(160, liveGeometry.height),
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          void discard();
        }
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between text-xs text-muted">
        <span>Editing Safe HTML block</span>
        <div className="flex gap-1">
          <button
            type="button"
            aria-label="Bold"
            className="vr-press rounded border border-line px-2 py-1"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => mark("strong")}
          >
            B
          </button>
          <button
            type="button"
            aria-label="Italic"
            className="vr-press rounded border border-line px-2 py-1 italic"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => mark("em")}
          >
            I
          </button>
        </div>
      </div>
      <div
        ref={host}
        className="min-h-24 rounded border border-line bg-ink p-2 text-sm text-paper [&_.ProseMirror]:min-h-20 [&_.ProseMirror]:outline-none"
      />
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          className="vr-press rounded border border-line px-2 py-1 text-xs"
          onClick={() => void discard()}
        >
          Cancel
        </button>
        <button
          type="button"
          className="vr-press rounded bg-copper px-2 py-1 text-xs text-white"
          onClick={() => void done()}
        >
          Done
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
