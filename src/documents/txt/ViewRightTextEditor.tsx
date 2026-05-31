import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LinkDialog } from "./LinkDialog";
import { openExternal } from "../../state/bridge";
import { useSettings } from "../../settings/settings";
import type { SearchProvider } from "../types";
import { RichTextToolbar } from "./RichTextToolbar";
import { escapeAttr, escapeHtml, mdToSafeHtml, sanitizeHtml, turndown } from "./richTextMarkdown";
import { useRichTextSearch } from "./useRichTextSearch";

export { mdToSafeHtml, sanitizeHtml } from "./richTextMarkdown";

export function safeExecCommand(cmd: string, val?: string): boolean {
  if (typeof document.execCommand !== "function") return false;
  try {
    return document.execCommand(cmd, false, val);
  } catch {
    return false;
  }
}

function mdToEditorHtml(md: string): string {
  try {
    return mdToSafeHtml(md);
  } catch {
    return `<p>${escapeHtml(md).replace(/\n/g, "<br>")}</p>`;
  }
}

// Inline WYSIWYG editor for .txt — formatting applies live in place (like new Notepad), no
// preview switcher. The file round-trips through Markdown: load = md→HTML (marked), save = the
// edited HTML→md (turndown), so the .txt stays portable plain-markdown on disk.

interface Props {
  text: string; // markdown on disk
  onChange: (md: string) => void;
  onSave: () => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  /** Shared FindBar element (or null), floated top-right inside the editor area. */
  findBar?: ReactNode;
}

export function ViewRightTextEditor({ text, onChange, onSave, registerSearchProvider, findBar }: Props) {
  const { settings } = useSettings();
  const ref = useRef<HTMLDivElement>(null);
  const lastMd = useRef<string>(" "); // sentinel so first load always renders
  const debounce = useRef<number | null>(null);
  const [linkOpen, setLinkOpen] = useState<{ text: string; url: string; editing: boolean } | null>(null);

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
      ref.current.innerHTML = mdToEditorHtml(text);
      decorateLinks();
      lastMd.current = text;
    }
  }, [text]);
  const serialize = useCallback(() => {
    if (!ref.current) return;
    const md = turndown.turndown(ref.current.innerHTML);
    lastMd.current = md;
    onChange(md);
  }, [onChange]);
  useRichTextSearch({ editorRef: ref, registerSearchProvider, serialize });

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
    safeExecCommand(cmd, val);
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

  const insertHtml = (html: string) => {
    if (safeExecCommand("insertHTML", html)) return;
    const el = ref.current;
    if (!el) return;
    const template = document.createElement("template");
    template.innerHTML = sanitizeHtml(html);
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(template.content);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    el.appendChild(template.content);
  };

  const insertLinkFromDialog = (text: string, url: string) => {
    setLinkOpen(null);
    if (!ref.current) return;
    selectTarget();
    // Insert the href exactly as typed (Ctrl/Cmd+click follows it via the brokered opener).
    insertHtml(`<a href="${escapeAttr(url)}">${escapeHtml(text || url)}</a>`);
    savedAnchor.current = null;
    decorateLinks();
    serialize();
  };

  const removeLink = () => {
    setLinkOpen(null);
    if (!ref.current || !savedAnchor.current) return;
    selectTarget();
    if (!safeExecCommand("unlink")) savedAnchor.current.replaceWith(document.createTextNode(savedAnchor.current.textContent ?? ""));
    savedAnchor.current = null;
    serialize();
  };
  const clearFmt = () => {
    safeExecCommand("removeFormat");
    safeExecCommand("formatBlock", "<p>");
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
    insertHtml(sanitizeHtml(html));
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
        <RichTextToolbar exec={exec} block={block} openLink={openLink} clearFormatting={clearFmt} />
        <div className="relative min-h-0 flex-1">
          {findBar && <div className="absolute right-3 top-3 z-40">{findBar}</div>}
          <div
            ref={ref}
            role="textbox"
            aria-multiline="true"
            contentEditable
            suppressContentEditableWarning
            spellCheck={settings.spellcheck}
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
