import { useEffect, useRef, useState, type ReactNode } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import { TBtn, Sep, Group, Dropdown, Item } from "../docx/ui";
import { LinkDialog } from "./LinkDialog";
import { openExternal } from "../../state/bridge";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string) => escapeHtml(s).replace(/"/g, "&quot;");
import { findLiteralMatches, getVisibleTextNodes, mapOffsetToDOM, clearHighlights, applyHighlights } from "../searchUtils";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import type { TextMatch } from "../searchUtils";

// Inline WYSIWYG editor for .txt — formatting applies live in place (like new Notepad), no
// preview switcher. The file round-trips through Markdown: load = md→HTML (marked), save = the
// edited HTML→md (turndown), so the .txt stays portable plain-markdown on disk.
marked.setOptions({ gfm: true, breaks: false });
const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
td.use(gfm);

const HEADINGS = [
  { label: "Paragraph", tag: "<p>" },
  { label: "Heading 1", tag: "<h1>" },
  { label: "Heading 2", tag: "<h2>" },
  { label: "Heading 3", tag: "<h3>" },
  { label: "Heading 4", tag: "<h4>" },
  { label: "Heading 5", tag: "<h5>" },
  { label: "Heading 6", tag: "<h6>" },
];

const TABLE_HTML =
  "<table><thead><tr><th>Column</th><th>Column</th></tr></thead><tbody><tr><td>Cell</td><td>Cell</td></tr></tbody></table><p><br></p>";

// Two untrusted-HTML sinks feed this contentEditable: (1) the load path, where .txt is parsed as
// Markdown and `marked` passes raw HTML through verbatim, and (2) the paste path, where the clipboard
// can carry arbitrary text/html. Both go through DOMPurify before reaching the DOM: strip
// script/iframe/event-handlers/javascript: (DOMPurify default) plus <style> and inline style=
// (layout-injection vectors; the Markdown round-trip through turndown drops them anyway).
const SANITIZE_CONFIG = { FORBID_TAGS: ["style"], FORBID_ATTR: ["style"] };

export function sanitizeHtml(raw: string): string {
  return DOMPurify.sanitize(raw, SANITIZE_CONFIG);
}

export function mdToSafeHtml(md: string): string {
  return sanitizeHtml((marked.parse(md || "") as string) || "<p><br></p>");
}

interface Props {
  text: string; // markdown on disk
  onChange: (md: string) => void;
  onSave: () => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  /** Shared FindBar element (or null), floated top-right inside the editor area. */
  findBar?: ReactNode;
}

export function ViewRightTextEditor({ text, onChange, onSave, registerSearchProvider, findBar }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const lastMd = useRef<string>(" "); // sentinel so first load always renders
  const debounce = useRef<number | null>(null);
  const [matches, setMatches] = useState<TextMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [query, setQuery] = useState("");
  const [linkOpen, setLinkOpen] = useState<{ text: string; url: string; editing: boolean } | null>(null);
  const matchesRef = useRef<TextMatch[]>([]);
  const activeIndexRef = useRef(-1);
  const queryRef = useRef("");
  const optionsRef = useRef<SearchOptions>({ matchCase: false, wholeWord: false });

  useEffect(() => {
    matchesRef.current = matches;
  }, [matches]);
  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  useEffect(() => {
    const runFind = (q: string, options: SearchOptions): SearchResult => {
      queryRef.current = q;
      optionsRef.current = options;
      setQuery(q);
      if (!ref.current || !q) {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        setMatches([]);
        setActiveIndex(-1);
        return { count: 0, activeIndex: -1 };
      }
      const nodes = getVisibleTextNodes(ref.current);
      const fullText = nodes.map((n) => n.node.nodeValue || "").join("");
      const results = findLiteralMatches(fullText, q, options);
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
    const provider: SearchProvider = {
      kind: "txt",
      canReplace: true,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (q, options) => runFind(q, options),
      next: () => stepTo(activeIndexRef.current + 1),
      prev: () => stepTo(activeIndexRef.current - 1),
      replace: (replacement: string) => {
        const index = activeIndexRef.current;
        const match = matchesRef.current[index];
        if (index !== -1 && match && ref.current) {
          const nodes = getVisibleTextNodes(ref.current);
          const start = mapOffsetToDOM(nodes, match.start);
          const end = mapOffsetToDOM(nodes, match.end);
          const range = document.createRange();
          range.setStart(start.node, start.offset);
          range.setEnd(end.node, end.offset);
          range.deleteContents();
          range.insertNode(document.createTextNode(replacement));
          serialize();
        }
        return runFind(queryRef.current, optionsRef.current);
      },
      replaceAll: (replacement: string) => {
        if (ref.current && matchesRef.current.length > 0) {
          const nodes = getVisibleTextNodes(ref.current);
          const ranges = matchesRef.current.map((match) => {
            const start = mapOffsetToDOM(nodes, match.start);
            const end = mapOffsetToDOM(nodes, match.end);
            const range = document.createRange();
            range.setStart(start.node, start.offset);
            range.setEnd(end.node, end.offset);
            return range;
          });
          [...ranges].reverse().forEach((range) => {
            range.deleteContents();
            range.insertNode(document.createTextNode(replacement));
          });
          serialize();
        }
        return runFind(queryRef.current, optionsRef.current);
      },
      close: () => {
        matchesRef.current = [];
        activeIndexRef.current = -1;
        queryRef.current = "";
        setMatches([]);
        setActiveIndex(-1);
      },
    };
    registerSearchProvider(provider);
    return () => {
      clearHighlights();
      registerSearchProvider(null);
    };
  }, [registerSearchProvider]);

  // Give every anchor a hand cursor (CSS) + a "Ctrl+Click to follow link" tooltip, matching the
  // DOCX editor / Notepad affordance. Run after each render and after inserting a link.
  const decorateLinks = () => {
    ref.current?.querySelectorAll("a").forEach((a) => a.setAttribute("title", "Ctrl+Click to follow link"));
  };

  // Render md→HTML only on EXTERNAL changes (file open, undo from elsewhere) — never echo our own
  // edits back into innerHTML, which would wipe the caret mid-typing.
  useEffect(() => {
    if (text === lastMd.current) return;
    if (ref.current) {
      ref.current.innerHTML = mdToSafeHtml(text);
      decorateLinks();
      lastMd.current = text;
    }
  }, [text]);
  // Apply highlights for search matches
  useEffect(() => {
    if (!ref.current) return;
    const nodes = getVisibleTextNodes(ref.current);
    const ranges = matches.map((m) => {
      const start = mapOffsetToDOM(nodes, m.start);
      const end = mapOffsetToDOM(nodes, m.end);
      const range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    });
    applyHighlights(ranges, activeIndex);
    return () => clearHighlights();
  }, [matches, activeIndex]);
  const serialize = () => {
    if (!ref.current) return;
    const md = td.turndown(ref.current.innerHTML);
    lastMd.current = md;
    onChange(md);
  };
  const onInput = () => {
    if (debounce.current) window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(serialize, 200);
  };

  // serialize() runs on a 200ms debounce, so the last keystrokes can still be pending when the user
  // saves or closes. flush() cancels the pending timer and serializes synchronously so the parent's
  // edits mirror is up to date before any save/dirty check. serializeRef keeps the unmount cleanup
  // (which captures the first render) pointed at the latest closure.
  const serializeRef = useRef(serialize);
  serializeRef.current = serialize;
  const flush = () => {
    if (debounce.current) {
      window.clearTimeout(debounce.current);
      debounce.current = null;
    }
    serializeRef.current();
  };
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // execCommand is deprecated but the standard, reliable way to do inline rich-text in a
  // contentEditable surface (Chromium/WebView2). Toolbar buttons keep focus via onMouseDown
  // (the ui primitives preventDefault), so the command applies to the live selection.
  const exec = (cmd: string, val?: string) => () => {
    document.execCommand(cmd, false, val);
    serialize();
  };
  const block = (tag: string) => exec("formatBlock", tag);

  // Link insertion via the shared dialog (Display text + Address). Capture the live selection range
  // before the modal steals focus, then restore it and insert a real anchor — works even with no
  // selection (Notepad behavior), unlike execCommand("createLink") which needs selected text.
  const savedRange = useRef<Range | null>(null);
  const savedAnchor = useRef<HTMLAnchorElement | null>(null);

  // Find an <a> the caret/selection sits inside (so the button edits the existing link).
  const anchorAtSelection = (): HTMLAnchorElement | null => {
    const sel = window.getSelection();
    const node = sel?.anchorNode;
    if (!node || !ref.current?.contains(node)) return null;
    const start = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
    return start?.closest("a") ?? null;
  };

  const openLink = () => {
    const sel = window.getSelection();
    savedRange.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const anchor = anchorAtSelection();
    savedAnchor.current = anchor;
    setLinkOpen({
      text: anchor ? anchor.textContent ?? "" : savedRange.current ? savedRange.current.toString() : "",
      url: anchor ? anchor.getAttribute("href") ?? "" : "",
      editing: !!anchor,
    });
  };

  const selectTarget = () => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedAnchor.current) {
      const r = document.createRange();
      r.selectNode(savedAnchor.current); // editing: replace the whole existing anchor
      sel.removeAllRanges();
      sel.addRange(r);
    } else if (savedRange.current) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
  };

  const insertLinkFromDialog = (text: string, url: string) => {
    setLinkOpen(null);
    if (!ref.current) return;
    selectTarget();
    // Insert the href exactly as typed (Ctrl/Cmd+click follows it via the brokered opener).
    document.execCommand("insertHTML", false, `<a href="${escapeAttr(url)}">${escapeHtml(text || url)}</a>`);
    savedAnchor.current = null;
    decorateLinks();
    serialize();
  };

  const removeLink = () => {
    setLinkOpen(null);
    if (!ref.current || !savedAnchor.current) return;
    selectTarget();
    document.execCommand("unlink"); // drops the <a>, keeps the text
    savedAnchor.current = null;
    serialize();
  };
  const clearFmt = () => {
    document.execCommand("removeFormat");
    document.execCommand("formatBlock", false, "<p>");
    serialize();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      flush(); // serialize the latest keystrokes before the save reads them
      onSave();
    }
  };

  // Paste sink: the clipboard can carry arbitrary text/html. Intercept HTML pastes, sanitize, and
  // insert the safe markup ourselves. Plain-text pastes (no text/html) fall through to the default.
  const onPaste = (e: React.ClipboardEvent) => {
    const html = e.clipboardData.getData("text/html");
    if (!html) return;
    e.preventDefault();
    document.execCommand("insertHTML", false, sanitizeHtml(html));
    serialize();
  };

  // Plain click positions the caret (you're editing); Ctrl/Cmd+click opens the link in the browser.
  const onClick = (e: React.MouseEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const href = (e.target as HTMLElement).closest("a")?.getAttribute("href");
    if (href) {
      e.preventDefault();
      void openExternal(href);
    }
  };

  return (
    <>
      {linkOpen && (
        <LinkDialog
          initialText={linkOpen.text}
          initialUrl={linkOpen.url}
          onInsert={insertLinkFromDialog}
          onCancel={() => setLinkOpen(null)}
          onRemove={linkOpen.editing ? removeLink : undefined}
        />
      )}
      <div className="flex h-full flex-col">
      <div className="no-print flex min-h-11 flex-shrink-0 flex-wrap items-center gap-1 border-b border-line bg-panel px-2 py-1 font-mono text-[11px] text-muted">
        <Dropdown label="Heading" title="Paragraph style" minWidth={92} panelWidth={130}>
          {(close) =>
            HEADINGS.map((h) => (
              <Item key={h.tag} onRun={() => { block(h.tag)(); close(); }}>
                {h.label}
              </Item>
            ))
          }
        </Dropdown>
        <Sep />
        <Group>
          <TBtn label="B" title="Bold (Ctrl+B)" bold onRun={exec("bold")} />
          <TBtn label="I" title="Italic (Ctrl+I)" italic onRun={exec("italic")} />
          <TBtn label="S" title="Strikethrough" strike onRun={exec("strikeThrough")} />
        </Group>
        <Sep />
        <Group>
          <TBtn label="•" title="Bulleted list" onRun={exec("insertUnorderedList")} />
          <TBtn label="1." title="Numbered list" onRun={exec("insertOrderedList")} />
          <TBtn label="❝" title="Blockquote" onRun={block("<blockquote>")} />
        </Group>
        <Sep />
        <Group>
          <TBtn label="link" title="Link" width={40} onRun={openLink} />
          <TBtn label="▦" title="Table" onRun={exec("insertHTML", TABLE_HTML)} />
          <TBtn label="―" title="Horizontal rule" onRun={exec("insertHorizontalRule")} />
          <TBtn label="⌫fmt" title="Clear formatting" width={44} onRun={clearFmt} />
        </Group>
      </div>
      <div className="relative min-h-0 flex-1">
        {findBar && <div className="absolute right-3 top-3 z-40">{findBar}</div>}
        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          onInput={onInput}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={flush}
          onClick={onClick}
          className="vr-wysiwyg reading mx-auto block h-full w-full max-w-5xl overflow-auto px-12 py-8 outline-none"
          style={{ fontFamily: "var(--doc-font)" }}
        />
      </div>
      </div>
    </>
  );
}
