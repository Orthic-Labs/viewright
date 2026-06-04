export interface SourceRange {
  start: number;
  end: number;
}

export interface HtmlInspectTarget {
  text: string;
  selectedText?: string;
  tagName?: string;
  id?: string;
  classNames?: string[];
  href?: string;
  src?: string;
}

export interface TaggedRange extends SourceRange {
  text: string;
  normalizedText: string;
  tagName?: string;
  id?: string;
  classNames: string[];
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const SKIP_TEXT_TAGS = new Set(["script", "style", "noscript", "template"]);

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function decodeEntities(value: string): string {
  if (!/[&]/.test(value)) return value;
  if (typeof document !== "undefined") {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = value;
    return textarea.value;
  }
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function tagNameOf(token: string): string | null {
  return token.match(/^<\/?\s*([a-zA-Z][\w:-]*)/)?.[1].toLowerCase() ?? null;
}

function isClosingTag(token: string): boolean {
  return /^<\//.test(token);
}

function isSelfClosing(token: string): boolean {
  const name = tagNameOf(token);
  return !name || /\/>\s*$/.test(token) || VOID_TAGS.has(name) || /^<!|^<\?/.test(token);
}

function attrValue(token: string, name: string): string | undefined {
  const re = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'<>]+))`, "i");
  const match = token.match(re);
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

function classList(token: string): string[] {
  return (attrValue(token, "class") ?? "").split(/\s+/).filter(Boolean);
}

export function parseAndMapSource(source: string): TaggedRange[] {
  const ranges: TaggedRange[] = [];
  const stack: { tagName: string; id?: string; classNames: string[] }[] = [];
  const tagPattern = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\/?[^>]+>/g;
  let last = 0;
  let match: RegExpExecArray | null;

  const addText = (start: number, end: number) => {
    if (end <= start || stack.some((ctx) => SKIP_TEXT_TAGS.has(ctx.tagName))) return;
    const raw = source.slice(start, end);
    const decoded = decodeEntities(raw);
    const normalized = normalizeText(decoded);
    if (!normalized) return;
    const ctx = stack[stack.length - 1];
    ranges.push({
      start,
      end,
      text: decoded,
      normalizedText: normalized,
      tagName: ctx?.tagName,
      id: ctx?.id,
      classNames: ctx?.classNames ?? [],
    });
  };

  while ((match = tagPattern.exec(source))) {
    addText(last, match.index);
    const token = match[0];
    const tagName = tagNameOf(token);
    if (tagName && !token.startsWith("<!--") && !/^<!|^<\?/.test(token)) {
      if (isClosingTag(token)) {
        for (let i = stack.length - 1; i >= 0; i--) {
          const ctx = stack.pop();
          if (ctx?.tagName === tagName) break;
        }
      } else if (!isSelfClosing(token)) {
        stack.push({ tagName, id: attrValue(token, "id"), classNames: classList(token) });
      }
    }
    last = match.index + token.length;
  }
  addText(last, source.length);
  return ranges;
}

function overlapCount(a: string[], b: string[] = []): number {
  const set = new Set(a);
  return b.filter((value) => set.has(value)).length;
}

export function findSourceRange(ranges: TaggedRange[], target: HtmlInspectTarget): SourceRange | null {
  const needle = normalizeText(target.text);
  if (!needle) return null;
  const candidates = ranges
    .map((range) => {
      const contains = range.normalizedText.toLowerCase().includes(needle.toLowerCase());
      if (!contains) return null;
      let score = 10;
      if (range.normalizedText === needle) score += 30;
      if (target.id && range.id === target.id) score += 40;
      if (target.tagName && range.tagName === target.tagName.toLowerCase()) score += 12;
      score += overlapCount(range.classNames, target.classNames) * 4;
      return { range, score };
    })
    .filter((value): value is { range: TaggedRange; score: number } => !!value)
    .sort((a, b) => b.score - a.score || a.range.start - b.range.start);

  const best = candidates[0]?.range;
  if (!best) return null;
  const raw = best.text;
  const exactIndex = raw.indexOf(target.text.trim());
  if (exactIndex >= 0) return { start: best.start + exactIndex, end: best.start + exactIndex + target.text.trim().length };
  const lowerIndex = raw.toLowerCase().indexOf(target.text.trim().toLowerCase());
  if (lowerIndex >= 0) return { start: best.start + lowerIndex, end: best.start + lowerIndex + target.text.trim().length };
  return { start: best.start, end: best.end };
}
