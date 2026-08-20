import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
  type RefObject,
} from "react";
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
import type { HtmlInlineStyle } from "./sourceMap";
import type { RichBlockOp, StructuralAction, StructuralSurface } from "./htmlOperationPlanner";

const OPAQUE_EDITOR_FALLBACK_BG = "var(--panel)";

const BLOCK_TYPES = [
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "div",
  "section",
  "article",
  "blockquote",
  "pre",
] as const;

// getComputedStyle().backgroundColor almost never comes back undefined/"" — an element with no
// author background still reports "rgba(0, 0, 0, 0)" (fully transparent), which is truthy as a
// string. Treat that (and "transparent", and any alpha-0 rgba()/hsla()) as absent so the editor
// never renders see-through over the original block text (ghost text).
export function resolveOpaqueEditorBackground(captured: string | undefined): string {
  if (!captured) return OPAQUE_EDITOR_FALLBACK_BG;
  const value = captured.trim().toLowerCase();
  if (value === "" || value === "transparent") return OPAQUE_EDITOR_FALLBACK_BG;
  const alphaMatch = value.match(/^(?:rgba|hsla)\([^)]*,\s*([\d.]+)\s*\)$/);
  if (alphaMatch && Number.parseFloat(alphaMatch[1]) === 0) return OPAQUE_EDITOR_FALLBACK_BG;
  return captured;
}

function wrapped(tag: string, inner: string): string {
  const clean = sanitizeHtmlForVisual(inner);
  if (tag === "li") return `<ul><li>${clean}</li></ul>`;
  if (tag === "td" || tag === "th")
    return `<table><tbody><tr><${tag}>${clean}</${tag}></tr></tbody></table>`;
  return `<${tag}>${clean}</${tag}>`;
}

export function innerFromDoc(tag: string, doc: ReturnType<typeof parseHtmlToPm>): string {
  const serialized = serializePmToHtmlFragment(doc);
  // A single top-level block is the parse wrapper produced by `wrapped()` on open — either the
  // block itself (<p>…</p>) or a synthetic owner (<ul><li>…</li></ul>, <table>…<td>…</td>…</table>).
  // Multiple top-level blocks — Enter split, pasted block content — mean the serialized fragment
  // IS the block inner; stripping to the first matching tag would silently drop every block after
  // it. Within a single wrapper, strip only its outer tags and keep EVERY sibling (a pasted
  // second list item or cell must not disappear either).
  let topLevelBlocks = 0;
  doc.forEach(() => {
    topLevelBlocks++;
  });
  if (topLevelBlocks !== 1) return sanitizeHtmlForVisual(serialized);
  const container = document.createElement("div");
  container.innerHTML = serialized;
  const wrapper = container.firstElementChild;
  if (!wrapper) return sanitizeHtmlForVisual(serialized);
  const wrapperTag = wrapper.tagName.toLowerCase();
  if (wrapperTag === tag) return wrapper.innerHTML; // the block itself: strip its start/end tags
  if ((wrapperTag === "ul" || wrapperTag === "ol") && tag === "li") {
    // Synthetic list wrapper: the committed inner is the anchor item's content when the editor
    // holds one item; a second item (paste) must be kept, so emit the whole list's inner.
    const items = Array.from(wrapper.children).filter((child) => child.tagName === "LI");
    if (items.length === 1) return (items[0] as HTMLElement).innerHTML;
    return wrapper.innerHTML;
  }
  if (wrapperTag === "table" && (tag === "td" || tag === "th")) {
    // Synthetic table wrapper: same rule — one cell commits its content; more cells are content.
    const row = wrapper.querySelector("tr");
    const cells = row
      ? Array.from(row.children).filter(
          (child) => child.tagName === "TD" || child.tagName === "TH",
        )
      : [];
    if (cells.length === 1) return (cells[0] as HTMLElement).innerHTML;
    return row ? row.innerHTML : sanitizeHtmlForVisual(serialized);
  }
  return sanitizeHtmlForVisual(serialized);
}

/**
 * Narrow parent-facing controls for the transient rich-edit session. This is
 * the seam the document top toolbar drives for HTML rich editing; it
 * intentionally never exposes the raw ProseMirror view.
 */
export type HtmlSafeBlockEditorHandle = {
  /** Focus the transient editor without moving its selection. */
  focus: () => void;
  /** Rename the edited block, same path as the floating block-type select. */
  changeBlockType: (nextTag: string) => void;
  /** Toggle an inline mark on the current selection, same path as B/I/code/S. */
  toggleMark: (name: "strong" | "em" | "code" | "strike") => void;
  /** Open the add-link prompt for the current selection; errors if it is empty. */
  requestAddLink: () => void;
  /** Open the edit-link prompt prefilled with the given href. */
  requestEditLink: (href: string) => void;
  /** Open the replace-image prompt prefilled with the given src. */
  requestReplaceImage: (src: string) => void;
  /** Open the attribute prompt (name=value). */
  requestEditAttribute: () => void;
  /** Commit the draft, same path as Done. */
  done: () => Promise<void>;
  /** Discard the draft and close, same path as Cancel/Escape. */
  cancel: () => Promise<void>;
};

export function HtmlSafeBlockEditor({
  ref,
  identity,
  snapshot,
  geometry,
  visualStyle,
  onClose,
  onStructuralOp,
  onRichOp,
  anchorHref,
  anchorSrc,
}: {
  /** Parent-facing session controls (the rich-edit session seam). */
  ref?: Ref<HtmlSafeBlockEditorHandle>;
  identity: BlockDraftIdentity;
  snapshot: BlockDraftSnapshot;
  geometry: { left: number; top: number; width: number; height: number };
  visualStyle?: HtmlInlineStyle;
  onClose: () => void;
  /** Contextual structural actions (table rows/columns, list items). One transaction each. */
  onStructuralOp?: (surface: StructuralSurface, action: StructuralAction) => void;
  /** Structural/attribute actions on the selected block or its inline anchor. */
  onRichOp?: (op: RichBlockOp) => void;
  /** Reported href of the inline <a> the double-click landed on (untrusted locator). */
  anchorHref?: string;
  /** Reported src of the inline <img> the double-click landed on (untrusted locator). */
  anchorSrc?: string;
}) {
  const drafts = useBlockDrafts();
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapperRef = useRef<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveGeometry, setLiveGeometry] = useState(geometry);
  // A structural rename requested from the toolbar is carried on the draft as targetTag; the
  // editor re-mounts under the new wrapper so the ProseMirror parse matches the committed tag.
  const tag = (snapshot.targetTag ?? snapshot.blockKind).replace(/^html:/, "") || "p";
  const targetTagRef = useRef<string | undefined>(snapshot.targetTag);
  targetTagRef.current = snapshot.targetTag;
  // List items and table cells have constrained content models — renaming them into arbitrary
  // block tags would invent structure the parser reinterprets; keep the control inline-only.
  const renameable = !["li", "td", "th", "tr"].includes(tag);
  const tableCell = tag === "td" || tag === "th";
  const listItem = tag === "li";
  const structural = (action: StructuralAction) => {
    onStructuralOp?.(tableCell ? "table" : "list", action);
  };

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
        if (transaction.docChanged)
          drafts.update({
            identity,
            currentText: innerFromDoc(tag, next.doc),
            targetTag: targetTagRef.current,
          });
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
    if (view)
      drafts.update({
        identity,
        currentText: innerFromDoc(tag, view.state.doc),
        targetTag: targetTagRef.current,
      });
    const result = await drafts.resolve(identity, "manual-save", "done");
    if (result.outcome === "done") onClose();
    else if (result.outcome === "failed") setError(result.reason);
  };
  const changeBlockType = (nextTag: string) => {
    const view = viewRef.current;
    const currentInner = view ? innerFromDoc(tag, view.state.doc) : snapshot.currentText;
    targetTagRef.current = nextTag;
    drafts.update({ identity, currentText: currentInner, targetTag: nextTag });
  };
  const mark = (name: "strong" | "em" | "code" | "strike") => {
    const view = viewRef.current;
    const type = htmlVisualSchema.marks[name];
    if (view && type) toggleMark(type)(view.state, view.dispatch, view);
  };

  // Selection captured when the "Add link" prompt opens: focusing the prompt input moves DOM
  // focus off the editor, so the range is stored here and applied on submit. The new <a> is a
  // ProseMirror mark that serializes into the block's inner HTML on Done and commits through the
  // normal replaceText transaction — no separate source path, no FragmentSourceMap needed.
  const pendingLinkRange = useRef<{ from: number; to: number } | null>(null);
  const applyLinkMark = (href: string) => {
    const view = viewRef.current;
    const type = htmlVisualSchema.marks.link;
    const range = pendingLinkRange.current;
    pendingLinkRange.current = null;
    if (!view || !type || !range || range.from >= range.to || !href) return;
    view.dispatch(view.state.tr.addMark(range.from, range.to, type.create({ href })));
    view.focus();
  };

  // A small inline prompt for the single-value rich ops (link href, image src, attribute).
  const [prompt, setPrompt] = useState<{ kind: "link" | "addLink" | "image" | "attribute"; initial: string } | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const promptInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (prompt) promptInputRef.current?.focus();
  }, [prompt]);
  const openPrompt = (kind: "link" | "addLink" | "image" | "attribute", initial = "") => {
    setPrompt({ kind, initial });
    setPromptValue(initial);
  };
  const requestAddLink = () => {
    const view = viewRef.current;
    if (!view || view.state.selection.empty) {
      setError("Select some text first, then add a link.");
      return;
    }
    const { from, to } = view.state.selection;
    pendingLinkRange.current = { from, to };
    openPrompt("addLink", "https://");
  };
  useImperativeHandle(ref, () => ({
    focus: () => viewRef.current?.focus(),
    changeBlockType,
    toggleMark: mark,
    requestAddLink,
    requestEditLink: (href) => openPrompt("link", href),
    requestReplaceImage: (src) => openPrompt("image", src),
    requestEditAttribute: () => openPrompt("attribute", ""),
    done,
    cancel: discard,
  }));
  const submitPrompt = () => {
    if (!prompt) return;
    if (prompt.kind === "addLink") {
      applyLinkMark(promptValue.trim());
      setPrompt(null);
      return;
    }
    if (!onRichOp) return;
    if (prompt.kind === "link") onRichOp({ kind: "setLink", href: promptValue.trim() });
    else if (prompt.kind === "image") onRichOp({ kind: "imageReplace", src: promptValue.trim() });
    else {
      const eq = promptValue.indexOf("=");
      const name = (eq >= 0 ? promptValue.slice(0, eq) : promptValue).trim().toLowerCase();
      const value = eq >= 0 ? promptValue.slice(eq + 1) : "";
      if (!name) {
        setError("Attribute needs a name, e.g. title=Hello");
        return;
      }
      onRichOp({ kind: "setAttribute", name, value });
    }
    setPrompt(null);
  };

  const editorStyle: CSSProperties = {
    fontFamily: visualStyle?.fontFamily,
    fontSize: visualStyle?.fontSize,
    fontWeight: visualStyle?.fontWeight,
    fontStyle: visualStyle?.fontStyle,
    lineHeight: visualStyle?.lineHeight,
    letterSpacing: visualStyle?.letterSpacing,
    color: visualStyle?.color,
    backgroundColor: visualStyle?.backgroundColor,
    textAlign: visualStyle?.textAlign as CSSProperties["textAlign"],
    padding: visualStyle?.padding,
  };

  // Click elsewhere must NOT silently commit: no document-level click handler commits.
  // Only Done commits; Cancel/Escape discard; focus loss is ignored.
  return (
    <section
      ref={wrapperRef as unknown as RefObject<HTMLDivElement>}
      className="fixed z-30 rounded-sm border border-copper shadow-[0_0_0_2px_rgba(184,112,72,0.22)]"
      data-testid="html-safe-block-editor"
      role="dialog"
      aria-modal="true"
      aria-label="Inline HTML editor"
      style={{
        // Opaque so the edited block fully occludes the original rendered text underneath (Interactive
        // mode has no parent->iframe hide message; occluding the overlay is the smallest correct fix).
        backgroundColor: resolveOpaqueEditorBackground(visualStyle?.backgroundColor),
        left: Math.max(
          8,
          Math.min(window.innerWidth - Math.max(120, liveGeometry.width) - 8, liveGeometry.left),
        ),
        top: Math.max(
          8,
          Math.min(window.innerHeight - Math.max(32, liveGeometry.height) - 8, liveGeometry.top),
        ),
        width: Math.max(120, liveGeometry.width),
        minHeight: Math.max(32, liveGeometry.height),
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
      <div
        className={`absolute left-0 z-10 flex min-w-max items-center gap-1 rounded border border-line bg-panel-2 p-1 text-xs text-muted shadow-xl ${liveGeometry.top < 52 ? "top-[calc(100%+6px)]" : "bottom-[calc(100%+6px)]"}`}
      >
        <span className="px-1">HTML</span>
        {renameable && (
          <select
            aria-label="Block type"
            value={tag}
            onChange={(event) => changeBlockType(event.target.value)}
            onMouseDown={(event) => event.stopPropagation()}
            className="vr-press rounded border border-line bg-panel-2 px-1 py-1 text-xs"
          >
            {BLOCK_TYPES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        )}
        <div className="flex gap-1 border-l border-line pl-1">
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
          <button
            type="button"
            aria-label="Inline code"
            className="vr-press rounded border border-line px-2 py-1 font-mono"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => mark("code")}
          >
            {"</>"}
          </button>
          <button
            type="button"
            aria-label="Strikethrough"
            className="vr-press rounded border border-line px-2 py-1 line-through"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => mark("strike")}
          >
            S
          </button>
          <button
            type="button"
            aria-label="Add link"
            title="Wrap the selected text in a link"
            className="vr-press rounded border border-line px-2 py-1 underline"
            onMouseDown={(event) => event.preventDefault()}
            onClick={requestAddLink}
          >
            Link
          </button>
        </div>
        {onRichOp && anchorHref !== undefined && (
          <div className="flex gap-1 border-l border-line pl-1">
            <button
              type="button"
              aria-label="Edit link"
              title="Edit this link's URL"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => openPrompt("link", anchorHref)}
            >
              Link
            </button>
            <button
              type="button"
              aria-label="Remove link"
              title="Remove this link"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onRichOp({ kind: "removeLink" })}
            >
              Unlink
            </button>
          </div>
        )}
        {onRichOp && anchorSrc !== undefined && (
          <div className="flex gap-1 border-l border-line pl-1">
            <button
              type="button"
              aria-label="Replace image"
              title="Replace this image's source"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => openPrompt("image", anchorSrc)}
            >
              Image
            </button>
          </div>
        )}
        {onRichOp && !tableCell && !listItem && (
          <div className="flex gap-1 border-l border-line pl-1">
            <button
              type="button"
              aria-label="Edit attribute"
              title="Set an attribute on this block (name=value)"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => openPrompt("attribute", "")}
            >
              Attr
            </button>
            <button
              type="button"
              aria-label="Wrap block"
              title="Wrap block in a div"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onRichOp({ kind: "wrap" })}
            >
              Wrap
            </button>
            <button
              type="button"
              aria-label="Unwrap block"
              title="Remove this block's wrapper"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onRichOp({ kind: "unwrap" })}
            >
              Unwrap
            </button>
            <button
              type="button"
              aria-label="Delete block"
              title="Delete this block"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onRichOp({ kind: "deleteNode" })}
            >
              Delete
            </button>
          </div>
        )}
        {onStructuralOp && tableCell && (
          <div className="flex gap-1 border-l border-line pl-1">
            <button
              type="button"
              aria-label="Insert table row below"
              title="Insert row below"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => structural("insertRow")}
            >
              Row+
            </button>
            <button
              type="button"
              aria-label="Delete table row"
              title="Delete this row"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => structural("deleteRow")}
            >
              Row−
            </button>
            <button
              type="button"
              aria-label="Insert table column"
              title="Insert column right"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => structural("insertColumn")}
            >
              Col+
            </button>
            <button
              type="button"
              aria-label="Delete table column"
              title="Delete this column"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => structural("deleteColumn")}
            >
              Col−
            </button>
          </div>
        )}
        {onStructuralOp && listItem && (
          <div className="flex gap-1 border-l border-line pl-1">
            <button
              type="button"
              aria-label="Insert list item"
              title="Insert item below"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => structural("insertItem")}
            >
              Item+
            </button>
            <button
              type="button"
              aria-label="Delete list item"
              title="Delete this item"
              className="vr-press rounded border border-line px-1.5 py-1"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => structural("deleteItem")}
            >
              Item−
            </button>
          </div>
        )}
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
      <div
        ref={host}
        className="min-h-[inherit] [&_.ProseMirror]:min-h-[inherit] [&_.ProseMirror]:outline-none [&_.ProseMirror>*:first-child]:mt-0 [&_.ProseMirror>*:last-child]:mb-0"
        style={editorStyle}
      />
      {error && (
        <p
          role="alert"
          className="absolute left-0 top-full mt-1 rounded bg-panel px-2 py-1 text-xs text-red-300 shadow-xl"
        >
          {error}
        </p>
      )}
      {prompt && (
        <div className="absolute left-0 top-full z-20 mt-1 flex items-center gap-1 rounded border border-copper bg-panel-2 p-1 text-xs shadow-xl">
          <span className="px-1 text-muted">
            {prompt.kind === "link" || prompt.kind === "addLink" ? "Link URL" : prompt.kind === "image" ? "Image URL" : "Attribute"}
          </span>
          <input
            ref={promptInputRef}
            aria-label={prompt.kind === "link" || prompt.kind === "addLink" ? "Link URL" : prompt.kind === "image" ? "Image URL" : "Attribute name=value"}
            value={promptValue}
            onChange={(event) => setPromptValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submitPrompt();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setPrompt(null);
              }
            }}
            onMouseDown={(event) => event.stopPropagation()}
            placeholder={prompt.kind === "attribute" ? "name=value" : ""}
            className="w-52 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
          />
          <button
            type="button"
            aria-label="Apply prompt"
            className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper"
            onMouseDown={(event) => event.preventDefault()}
            onClick={submitPrompt}
          >
            Apply
          </button>
          <button
            type="button"
            aria-label="Cancel prompt"
            className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setPrompt(null)}
          >
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}
