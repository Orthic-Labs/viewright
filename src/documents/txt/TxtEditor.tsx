import { useRef, useEffect, useState, type ReactNode } from "react";
import { findLiteralMatches, type TextMatch } from "../searchUtils";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import { useSettings } from "../../settings/settings";
import { TBtn, Sep, Group, Dropdown, Item } from "../docx/ui";
import { LinkDialog } from "./LinkDialog";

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

export function TextEditor({ text, onChange, onSave, mono = false, markdownToolbar = false, readOnly = false, registerSearchProvider, findBar }: Props) {
  const { settings } = useSettings();
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrap = settings.wordWrap;
  // Link/image insertion via the shared Notepad-style dialog (Display text + Address).
  const [linkState, setLinkState] = useState<{ start: number; end: number; text: string; prefix: "[" | "![" } | null>(null);

  const [matches, setMatches] = useState<TextMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [query, setQuery] = useState("");
  const textRef = useRef(text);
  const matchesRef = useRef<TextMatch[]>([]);
  const activeIndexRef = useRef(-1);
  const queryRef = useRef("");
  const optionsRef = useRef<SearchOptions>({ matchCase: false, wholeWord: false });

  useEffect(() => {
    textRef.current = text;
  }, [text]);

  // The textarea is UNCONTROLLED (defaultValue, not value) so the browser keeps a working native
  // undo/redo stack — a controlled `value={text}` resets it on every keystroke, which is why Ctrl+Z
  // did nothing. Sync the DOM only on EXTERNAL text changes (file open/reload/save-as/search-replace);
  // a no-op when text already matches what the user typed, so typing undo history is preserved.
  useEffect(() => {
    const ta = ref.current;
    if (ta && ta.value !== text) ta.value = text;
  }, [text]);
  useEffect(() => {
    matchesRef.current = matches;
  }, [matches]);
  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  // SearchProvider for plain text editor
  useEffect(() => {
    const runFind = (q: string, options: SearchOptions): SearchResult => {
      queryRef.current = q;
      optionsRef.current = options;
      setQuery(q);
      if (!q) {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        setMatches([]);
        setActiveIndex(-1);
        return { count: 0, activeIndex: -1 };
      }
      const results = findLiteralMatches(textRef.current, q, options);
      const idx = results.length > 0 ? 0 : -1;
      matchesRef.current = results;
      activeIndexRef.current = idx;
      setMatches(results);
      setActiveIndex(idx);
      return { count: results.length, activeIndex: idx };
    };
    const stepTo = (raw: number): SearchResult => {
      const n = matchesRef.current.length;
      const next = n ? ((raw % n) + n) % n : -1;
      activeIndexRef.current = next;
      setActiveIndex(next);
      return { count: n, activeIndex: next };
    };
    const setText = (s: string) => {
      textRef.current = s;
      if (ref.current) ref.current.value = s; // uncontrolled textarea — reflect the edit visibly
      onChange(s);
    };
    const provider: SearchProvider = {
      kind: "source",
      canReplace: !readOnly,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (q, options) => runFind(q, options),
      next: () => stepTo(activeIndexRef.current + 1),
      prev: () => stepTo(activeIndexRef.current - 1),
      replace: (replacement: string) => {
        const match = matchesRef.current[activeIndexRef.current];
        if (match) {
          const cur = textRef.current;
          setText(cur.slice(0, match.start) + replacement + cur.slice(match.end));
        }
        return runFind(queryRef.current, optionsRef.current);
      },
      replaceAll: (replacement: string) => {
        const matches = findLiteralMatches(textRef.current, queryRef.current, optionsRef.current);
        if (matches.length) {
          let s = textRef.current;
          for (let i = matches.length - 1; i >= 0; i--) s = s.slice(0, matches[i].start) + replacement + s.slice(matches[i].end);
          setText(s);
        }
        return runFind(queryRef.current, optionsRef.current);
      },
      close: () => {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        queryRef.current = "";
        setMatches([]);
        setActiveIndex(-1);
        setQuery("");
      },
    };
    registerSearchProvider(provider);
    return () => {
      registerSearchProvider(null);
    };
  }, [onChange, registerSearchProvider]);

  // Textareas cannot expose internal text nodes for CSS Custom Highlight ranges, so source
  // search selects the active match instead of mutating the text.
  useEffect(() => {
    if (!ref.current) return;
    const match = activeIndex >= 0 ? matches[activeIndex] : null;
    if (!match) return;
    ref.current.focus();
    ref.current.setSelectionRange(match.start, match.end);
  }, [matches, activeIndex]);

  const HEADINGS = [
    { label: "Paragraph", level: 0 },
    { label: "Heading 1", level: 1 },
    { label: "Heading 2", level: 2 },
    { label: "Heading 3", level: 3 },
    { label: "Heading 4", level: 4 },
    { label: "Heading 5", level: 5 },
    { label: "Heading 6", level: 6 },
  ];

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

  const TABLE = "| Column | Column |\n| --- | --- |\n| Cell | Cell |\n";

  return (
    <>
      {linkState && (
        <LinkDialog initialText={linkState.text} onInsert={insertLinkFromDialog} onCancel={() => setLinkState(null)} />
      )}
      <div className="flex h-full flex-col">
      {markdownToolbar && (
        <div className="no-print flex min-h-11 flex-shrink-0 flex-wrap items-center gap-1 border-b border-line bg-panel px-2 py-1 font-mono text-[11px] text-muted">
          <Dropdown label="Heading" title="Paragraph style" minWidth={92} panelWidth={130}>
            {(close) =>
              HEADINGS.map((h) => (
                <Item key={h.level} onRun={() => { setHeading(h.level); close(); }}>
                  {h.label}
                </Item>
              ))
            }
          </Dropdown>
          <Sep />
          <Group>
            <TBtn label="B" title="Bold (Ctrl+B)" bold onRun={() => wrapInline("**", "**")} />
            <TBtn label="I" title="Italic (Ctrl+I)" italic onRun={() => wrapInline("*", "*")} />
            <TBtn label="S" title="Strikethrough" strike onRun={() => wrapInline("~~", "~~")} />
            <TBtn label="<" title="Inline code" width={32} onRun={() => wrapInline("`", "`")} />
          </Group>
          <Sep />
          <Group>
            <TBtn label="•" title="Bulleted list" onRun={() => linePrefix("- ")} />
            <TBtn label="1." title="Numbered list" onRun={() => linePrefix("1. ")} />
            <TBtn label="☑" title="Task list" onRun={() => linePrefix("- [ ] ")} />
            <TBtn label="❝" title="Blockquote" onRun={() => linePrefix("> ")} />
          </Group>
          <Sep />
          <Group>
            <TBtn label="link" title="Link (Ctrl+K)" width={40} onRun={() => openLink("[")} />
            <TBtn label="img" title="Image" width={36} onRun={() => openLink("![")} />
          </Group>
          <Sep />
          <Group>
            <TBtn label="▦" title="Table" onRun={() => insertBlock(TABLE, TABLE.length)} />
            <TBtn label="―" title="Horizontal rule" onRun={() => insertBlock("---\n")} />
            <TBtn label="{ }" title="Code block" width={32} onRun={() => insertBlock("```\n\n```\n", 4)} />
          </Group>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        {findBar && <div className="absolute right-3 top-3 z-40">{findBar}</div>}
        <textarea
          ref={ref}
          defaultValue={text}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          spellCheck={false}
          wrap={wrap ? "soft" : "off"}
          className={`mx-auto block h-full w-full max-w-5xl resize-none bg-transparent px-12 py-8 outline-none ${mono ? "font-mono text-sm leading-relaxed text-paper/85" : "reading"} ${wrap ? "whitespace-pre-wrap" : "overflow-x-auto whitespace-pre"}`}
          style={mono ? undefined : { fontFamily: "var(--doc-font)" }}
        />
      </div>
      </div>
    </>
  );
}
