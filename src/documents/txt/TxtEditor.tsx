import { useRef } from "react";
import { useSettings } from "../../settings/settings";

interface Props {
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  /** Mono for source/code editing; reading font for plain txt. */
  mono?: boolean;
  /** Show a markdown formatting toolbar (md/mdx source mode). */
  markdownToolbar?: boolean;
}

/** Generic editable text pane — plain txt and md/html source. Content owned by App. */
export function TextEditor({ text, onChange, onSave, mono = false, markdownToolbar = false }: Props) {
  const { settings } = useSettings();
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrap = settings.wordWrap;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      onSave();
    }
  };

  // Apply a transform at the current selection, then restore the caret.
  const edit = (fn: (v: string, s: number, e: number) => { value: string; start: number; end: number }) => {
    const ta = ref.current;
    if (!ta) return;
    const r = fn(text, ta.selectionStart, ta.selectionEnd);
    onChange(r.value);
    requestAnimationFrame(() => {
      const t = ref.current;
      if (t) {
        t.focus();
        t.setSelectionRange(r.start, r.end);
      }
    });
  };
  const wrapInline = (b: string, a: string) =>
    edit((v, s, e) => ({ value: v.slice(0, s) + b + v.slice(s, e) + a + v.slice(e), start: s + b.length, end: e + b.length }));
  const linePrefix = (p: string) =>
    edit((v, s, e) => {
      const ls = v.lastIndexOf("\n", s - 1) + 1;
      return { value: v.slice(0, ls) + p + v.slice(ls), start: s + p.length, end: e + p.length };
    });

  return (
    <div className="flex h-full flex-col">
      {markdownToolbar && (
        <div className="no-print flex flex-wrap items-center gap-1 border-b border-line px-4 py-1.5 font-mono text-xs text-muted">
          <Btn title="Bold" onClick={() => wrapInline("**", "**")}>
            <b>B</b>
          </Btn>
          <Btn title="Italic" onClick={() => wrapInline("*", "*")}>
            <i>I</i>
          </Btn>
          <Btn title="Inline code" onClick={() => wrapInline("`", "`")}>
            {"</>"}
          </Btn>
          <Btn title="Link" onClick={() => wrapInline("[", "](url)")}>
            link
          </Btn>
          <span className="mx-1 text-muted-2">|</span>
          <Btn title="Heading 1" onClick={() => linePrefix("# ")}>
            H1
          </Btn>
          <Btn title="Heading 2" onClick={() => linePrefix("## ")}>
            H2
          </Btn>
          <Btn title="Bullet list" onClick={() => linePrefix("- ")}>
            •
          </Btn>
          <Btn title="Quote" onClick={() => linePrefix("> ")}>
            &gt;
          </Btn>
        </div>
      )}
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        spellCheck={false}
        wrap={wrap ? "soft" : "off"}
        className={`mx-auto block h-full w-full max-w-5xl flex-1 resize-none bg-transparent px-12 py-8 outline-none ${
          mono ? "font-mono text-sm leading-relaxed text-paper/85" : "reading"
        } ${wrap ? "whitespace-pre-wrap" : "overflow-x-auto whitespace-pre"}`}
        style={mono ? undefined : { fontFamily: "var(--doc-font)" }}
      />
    </div>
  );
}

function Btn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="rounded px-2 py-0.5 hover:bg-ink/40 hover:text-copper-hi"
    >
      {children}
    </button>
  );
}
