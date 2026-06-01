export interface TextNodeMapping {
  node: Text;
  start: number; // offset in flat text
  end: number;   // offset in flat text
}

export interface TextMatch {
  start: number;
  end: number;
}

const SEARCH_HIGHLIGHT_STYLE_ID = "viewright-search-highlight-styles";

function ensureSearchHighlightStyles(win: Window) {
  const doc = win.document;
  if (doc.getElementById(SEARCH_HIGHLIGHT_STYLE_ID)) return;

  const style = doc.createElement("style");
  style.id = SEARCH_HIGHLIGHT_STYLE_ID;
  style.textContent = `
::highlight(search-match) {
  background-color: rgba(196, 106, 61, 0.4);
  background-color: color-mix(in srgb, var(--copper, #c46a3d) 40%, transparent);
  color: inherit;
}

::highlight(search-match-active) {
  background-color: var(--copper, #c46a3d);
  color: var(--paper, #faf8f4);
}
`;
  doc.head.appendChild(style);
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}_]/u.test(ch);

export function findLiteralMatches(
  text: string,
  query: string,
  options?: { matchCase?: boolean; wholeWord?: boolean },
): TextMatch[] {
  if (!query) return [];

  const matchCase = options?.matchCase ?? false;
  const wholeWord = options?.wholeWord ?? false;
  const matches: TextMatch[] = [];
  const haystack = matchCase ? text : text.toLocaleLowerCase();
  const needle = matchCase ? query : query.toLocaleLowerCase();
  let pos = haystack.indexOf(needle);

  while (pos !== -1) {
    const end = pos + query.length;
    // Whole-word: the char before start and after end must not be word characters (checked against
    // the original text so casing folding doesn't affect boundaries).
    if (!wholeWord || (!isWordChar(text[pos - 1]) && !isWordChar(text[end]))) {
      matches.push({ start: pos, end });
    }
    pos = haystack.indexOf(needle, pos + needle.length);
  }

  return matches;
}

export function getVisibleTextNodes(root: Node, win: Window = window): TextNodeMapping[] {
  const mappings: TextNodeMapping[] = [];
  let currentOffset = 0;

  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue || "";
      if (text.length > 0) {
        mappings.push({
          node: node as Text,
          start: currentOffset,
          end: currentOffset + text.length,
        });
        currentOffset += text.length;
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      // Skip hidden nodes and stylesheet/script nodes. Use the element's own view (`win`) so this
      // works for nodes inside a (same-origin) iframe document, not just the top window.
      const style = win.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") {
        return;
      }
      const tagName = el.tagName.toLowerCase();
      if (tagName !== "script" && tagName !== "style" && tagName !== "noscript") {
        for (let i = 0; i < node.childNodes.length; i++) {
          walk(node.childNodes[i]);
        }
      }
    }
  }

  walk(root);
  return mappings;
}

export function mapOffsetToDOM(mappings: TextNodeMapping[], offset: number): { node: Text; offset: number } {
  for (const m of mappings) {
    if (offset >= m.start && offset <= m.end) {
      return { node: m.node, offset: offset - m.start };
    }
  }
  // Fallback
  if (mappings.length > 0) {
    const last = mappings[mappings.length - 1];
    return { node: last.node, offset: last.end - last.start };
  }
  throw new Error("No text nodes found to map offset");
}

export function clearHighlights(win: Window = window) {
  const anyWin = win as any;
  if (anyWin.CSS && anyWin.CSS.highlights) {
    anyWin.CSS.highlights.delete("search-match");
    anyWin.CSS.highlights.delete("search-match-active");
  }
}

export function applyHighlights(ranges: Range[], activeIndex: number, win: Window = window) {
  const anyWin = win as any;
  if (!anyWin.CSS || !anyWin.CSS.highlights) return;

  ensureSearchHighlightStyles(win);
  clearHighlights(win);

  if (ranges.length === 0) return;

  const normalRanges: Range[] = [];
  const activeRanges: Range[] = [];

  ranges.forEach((range, idx) => {
    if (idx === activeIndex) {
      activeRanges.push(range);
    } else {
      normalRanges.push(range);
    }
  });

  if (normalRanges.length > 0) {
    anyWin.CSS.highlights.set("search-match", new anyWin.Highlight(...normalRanges));
  }
  if (activeRanges.length > 0) {
    anyWin.CSS.highlights.set("search-match-active", new anyWin.Highlight(...activeRanges));
  }
}
