import { useRef, useEffect, useState, type ReactNode } from "react";
import type { SearchProvider } from "../types";
import { useSettings } from "../../settings/settings";
import { LinkDialog } from "./LinkDialog";
import { MarkdownSourceToolbar } from "./MarkdownSourceToolbar";
import { useTextSearch } from "./useTextSearch";

interface Props {
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  /** Mono for source/code editing; reading font for plain txt. */
  mono?: boolean;
  /** Show the markdown formatting bar (txt + md/mdx source). Parity with new Notepad / md editors. */
  markdownToolbar?: boolean;
  /** Read-only source view (no edit/replace) — used by HTML Code mode for a navigated, non-entry page. */
  readOnly?: boolean;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  /** Shared FindBar element (or null), floated top-right inside the editor area. */
  findBar?: ReactNode;
}

/** Pure core of the inline-wrap toolbar/shortcut action: wraps the selection [s,e) in
 *  `before`/`after`, keeping leading/trailing whitespace outside the markers and returning the new
 *  caret/selection. Exported so link/image/bold/italic wrapping is unit-testable without a DOM —
 *  this is where the link/image suffix bug ()(url) vs ](url)) lived. */
export function applyInlineWrap(v: string, s: number, e: number, before: string, after: string) {
  const sel = v.slice(s, e);
  const lead = (sel.match(/^\s*/) ?? [""])[0];
  const trail = (sel.match(/\s*$/) ?? [""])[0];
  const core = sel.slice(lead.length, sel.length - trail.length);
  if (!core) {
    return { value: v.slice(0, s) + before + after + v.slice(e), start: s + before.length, end: s + before.length };
  }
  const cs = s + lead.length + before.length;
  return { value: v.slice(0, s) + lead + before + core + after + trail + v.slice(e), start: cs, end: cs + core.length };
}

/** Build a Markdown link/image token from the dialog's Display text + Address. Exported for tests. */
export function buildMarkdownLink(prefix: "[" | "![", text: string, url: string) {
  return `${prefix}${text || (prefix === "![" ? "image" : "link")}](${url})`;
}

/** Split text into plain runs + <mark>ed match runs for the find highlight overlay. The marks carry a
 *  background only (text transparent) and sit BEHIND the textarea, so the real (visible) textarea text
 *  gets a highlight behind it without the textarea needing focus — an unfocused textarea can't render
 *  its own selection, which is why find-in-source looked like it did nothing. */
function highlightSegments(text: string, matches: { start: number; end: number }[], activeIndex: number): ReactNode {
  if (!matches.length) return text;
  const nodes: ReactNode[] = [];
  let pos = 0;
  matches.forEach((m, i) => {
    if (m.start > pos) nodes.push(text.slice(pos, m.start));
    nodes.push(
      // Inline styles, NOT Tailwind opacity classes: `bg-copper/40` didn't resolve here, so the <mark>
      // fell back to its UA-default yellow — illegible under the light source text. Solid copper for the
      // active match, a dimmer copper (via opacity) for the rest; both stay legible on the dark editor.
      <mark key={i} style={{ color: "transparent", backgroundColor: "var(--copper)", opacity: i === activeIndex ? 1 : 0.5 }}>
        {text.slice(m.start, m.end)}
      </mark>,
    );
    pos = m.end;
  });
  if (pos < text.length) nodes.push(text.slice(pos));
  return nodes;
}

export function TextEditor({ text, onChange, onSave, mono = false, markdownToolbar = false, readOnly = false, registerSearchProvider, findBar }: Props) {
  const { settings } = useSettings();
  const ref = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const wrap = settings.wordWrap;
  // Link/image insertion via the shared Notepad-style dialog (Display text + Address).
  const [linkState, setLinkState] = useState<{ start: number; end: number; text: string; prefix: "[" | "![" } | null>(null);

  // The textarea is UNCONTROLLED (defaultValue, not value) so the browser keeps a working native
  // undo/redo stack — a controlled `value={text}` resets it on every keystroke, which is why Ctrl+Z
  // did nothing. Sync the DOM only on EXTERNAL text changes (file open/reload/save-as/search-replace);
  // a no-op when text already matches what the user typed, so typing undo history is preserved.
  useEffect(() => {
    const ta = ref.current;
    if (ta && ta.value !== text) ta.value = text;
  }, [text]);
  const { matches, activeIndex, query } = useTextSearch({ text, textAreaRef: ref, readOnly, onChange, registerSearchProvider });

  // The highlight overlay has no scrollbar of its own — keep it locked to the textarea's scroll, both
  // when the user scrolls and when find scrolls the active match into view (which changes scrollTop).
  const syncScroll = () => {
    const ta = ref.current;
    const bd = backdropRef.current;
    if (ta && bd) {
      bd.scrollTop = ta.scrollTop;
      bd.scrollLeft = ta.scrollLeft;
    }
  };
  useEffect(() => {
    const ta = ref.current;
    const bd = backdropRef.current;
    if (ta && bd) {
      bd.scrollTop = ta.scrollTop;
      bd.scrollLeft = ta.scrollLeft;
    }
  }, [query, matches, activeIndex, text]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      onSave();
    } else if (markdownToolbar && mod && e.key.toLowerCase() === "b") {
      e.preventDefault();
      wrapInline("**", "**");
    } else if (markdownToolbar && mod && e.key.toLowerCase() === "i") {
      e.preventDefault();
      wrapInline("*", "*");
    } else if (markdownToolbar && mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openLink("[");
    }
  };

  const edit = (fn: (v: string, s: number, e: number) => { value: string; start: number; end: number }) => {
    const ta = ref.current;
    if (!ta) return;
    const r = fn(ta.value, ta.selectionStart, ta.selectionEnd);
    ta.focus();
    ta.select(); // select all, then replace via execCommand so the edit lands in the NATIVE undo stack
    const ok = document.execCommand("insertText", false, r.value);
    if (!ok) ta.value = r.value; // fallback if execCommand is unavailable
    ta.setSelectionRange(r.start, r.end);
    onChange(ta.value);
  };

  const wrapInline = (b: string, a: string) => edit((v, s, e) => applyInlineWrap(v, s, e, b, a));

  // Open the link/image dialog, snapshotting the current selection (used as the display text).
  const openLink = (prefix: "[" | "![") => {
    const ta = ref.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    setLinkState({ start, end, text: ta.value.slice(start, end), prefix });
  };
  const insertLinkFromDialog = (text: string, url: string) => {
    const st = linkState;
    setLinkState(null);
    const ta = ref.current;
    if (!ta || !st) return;
    ta.focus();
    ta.setSelectionRange(st.start, st.end);
    const md = buildMarkdownLink(st.prefix, text, url);
    if (!document.execCommand("insertText", false, md)) {
      ta.value = ta.value.slice(0, st.start) + md + ta.value.slice(st.end);
    }
    ta.setSelectionRange(st.start + md.length, st.start + md.length);
    onChange(ta.value);
  };

  const linePrefix = (p: string) =>
    edit((v, s, e) => {
      const ls = v.lastIndexOf("\n", s - 1) + 1;
      return { value: v.slice(0, ls) + p + v.slice(ls), start: s + p.length, end: e + p.length };
    });

  const setHeading = (level: number) =>
    edit((v, s, e) => {
      const ls = v.lastIndexOf("\n", s - 1) + 1;
      const nl = v.indexOf("\n", s);
      const le = nl === -1 ? v.length : nl;
      const line = v.slice(ls, le);
      const stripped = line.replace(/^#{1,6}\s+/, "");
      const prefix = level === 0 ? "" : "#".repeat(level) + " ";
      const newLine = prefix + stripped;
      const delta = newLine.length - line.length;
      return { value: v.slice(0, ls) + newLine + v.slice(le), start: s + delta, end: e + delta };
    });

  const insertBlock = (block: string, caretOffset = block.length) =>
    edit((v, s) => {
      const ls = v.lastIndexOf("\n", s - 1) + 1;
      const atLineStart = s === ls;
      const pre = atLineStart ? "" : "\n";
      const text = pre + block;
      return { value: v.slice(0, s) + text + v.slice(s), start: s + pre.length + caretOffset, end: s + pre.length + caretOffset };
    });

  return (
    <>
      {linkState && (
        <LinkDialog initialText={linkState.text} onInsert={insertLinkFromDialog} onCancel={() => setLinkState(null)} />
      )}
      <div className="flex h-full flex-col">
      {markdownToolbar && (
        <MarkdownSourceToolbar setHeading={setHeading} wrapInline={wrapInline} linePrefix={linePrefix} openLink={openLink} insertBlock={insertBlock} />
      )}
      <div className="relative min-h-0 flex-1">
        {findBar && <div className="absolute right-3 top-3 z-40">{findBar}</div>}
        {/* Textarea + highlight overlay share one centered box, both absolute inset-0 with identical
            font/padding/wrap so the highlight marks line up exactly under the visible text. */}
        <div className="relative mx-auto h-full w-full max-w-5xl">
          {query && (
            <div
              ref={backdropRef}
              aria-hidden
              className={`pointer-events-none absolute inset-0 select-none overflow-hidden px-12 py-8 text-transparent ${
                mono ? "font-mono text-sm leading-relaxed" : "reading"
              } ${wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"}`}
              // scrollbar-gutter must match the textarea's so both wrap at the SAME width (otherwise the
              // textarea's scrollbar narrows its text and the highlights drift line by line).
              style={{ scrollbarGutter: "stable", ...(mono ? {} : { fontFamily: "var(--doc-font)" }) }}
            >
              {highlightSegments(text, matches, activeIndex)}
            </div>
          )}
          <textarea
            ref={ref}
            defaultValue={text}
            readOnly={readOnly}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onScroll={syncScroll}
            spellCheck={false}
            wrap={wrap ? "soft" : "off"}
            className={`absolute inset-0 block h-full w-full resize-none border-0 bg-transparent px-12 py-8 outline-none ${mono ? "font-mono text-sm leading-relaxed text-paper/85" : "reading"} ${wrap ? "whitespace-pre-wrap" : "overflow-x-auto whitespace-pre"}`}
            style={{ scrollbarGutter: "stable", ...(mono ? {} : { fontFamily: "var(--doc-font)" }) }}
          />
        </div>
      </div>
      </div>
    </>
  );
}
