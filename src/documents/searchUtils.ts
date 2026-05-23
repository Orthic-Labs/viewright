export interface TextNodeMapping {
  node: Text;
  start: number; // offset in flat text
  end: number;   // offset in flat text
}

export interface TextMatch {
  start: number;
  end: number;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findLiteralMatches(text: string, query: string): TextMatch[] {
  if (!query) return [];

  const matches: TextMatch[] = [];
  const haystack = text.toLocaleLowerCase();
  const needle = query.toLocaleLowerCase();
  let pos = haystack.indexOf(needle);

  while (pos !== -1) {
    matches.push({ start: pos, end: pos + query.length });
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
