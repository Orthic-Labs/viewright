import type { Node as PmNode } from "prosemirror-model";
import { sanitizeHtmlForVisual } from "./htmlVisualSanitize";

/**
 * Serialize a ProseMirror Visual doc back to HTML fragment (body inner).
 * For H1, this is the smallest supported enclosing node strategy: for a full body
 * patch we serialize doc.content; for single-node structural edits the caller may
 * pass a sub-node.
 * Canonical output is valid HTML, not byte-identical to input; untouched source
 * outside the patch range is preserved by htmlSourcePatch, not here.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function serializeInlineContent(node: PmNode): string {
  let out = "";
  node.forEach((child) => {
    out += serializeNode(child);
  });
  // ProseMirror text nodes may have marks; handled in serializeNode for text
  return out;
}

function serializeNode(node: PmNode): string {
  if (node.isText) {
    let text = escapeHtml(node.text ?? "");
    // Apply marks in canonical order: code, link, strong, em, underline, strike
    // To get correct nesting we wrap sequentially.
    const marks = [...node.marks].reverse(); // innermost first
    for (const mark of marks) {
      if (mark.type.name === "code") {
        text = `<code>${text}</code>`;
      } else if (mark.type.name === "link") {
        const href = escapeAttr(mark.attrs.href ?? "");
        const title = mark.attrs.title ? ` title="${escapeAttr(mark.attrs.title)}"` : "";
        // href is sanitized before insertion; still escape
        text = `<a href="${href}"${title}>${text}</a>`;
      } else if (mark.type.name === "strong") {
        text = `<strong>${text}</strong>`;
      } else if (mark.type.name === "em") {
        text = `<em>${text}</em>`;
      } else if (mark.type.name === "underline") {
        text = `<u>${text}</u>`;
      } else if (mark.type.name === "strike") {
        text = `<s>${text}</s>`;
      }
    }
    return text;
  }

  const type = node.type.name;
  switch (type) {
    case "doc": {
      let html = "";
      node.forEach((child) => {
        html += serializeNode(child);
      });
      return html;
    }
    case "paragraph": {
      return `<p>${serializeInlineContent(node)}</p>`;
    }
    case "heading": {
      const level = Math.max(1, Math.min(6, Number(node.attrs.level) || 1));
      return `<h${level}>${serializeInlineContent(node)}</h${level}>`;
    }
    case "blockquote": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<blockquote>${inner}</blockquote>`;
    }
    case "article": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<article>${inner}</article>`;
    }
    case "section": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<section>${inner}</section>`;
    }
    case "html_div": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<div>${inner}</div>`;
    }
    case "html_span": {
      return `<span>${serializeInlineContent(node)}</span>`;
    }
    case "bullet_list": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<ul>${inner}</ul>`;
    }
    case "ordered_list": {
      const start =
        node.attrs.start && node.attrs.start !== 1 ? ` start="${node.attrs.start}"` : "";
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<ol${start}>${inner}</ol>`;
    }
    case "list_item": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<li>${inner}</li>`;
    }
    case "code_block": {
      const text = escapeHtml(node.textContent);
      return `<pre><code>${text}</code></pre>`;
    }
    case "horizontal_rule": {
      return `<hr>`;
    }
    case "hard_break": {
      return `<br>`;
    }
    case "image": {
      const src = escapeAttr(node.attrs.src ?? "");
      const alt = escapeAttr(node.attrs.alt ?? "");
      const title = node.attrs.title ? ` title="${escapeAttr(node.attrs.title)}"` : "";
      const altAttr = ` alt="${alt}"`;
      return `<img src="${src}"${altAttr}${title}>`;
    }
    case "table": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<table>${inner}</table>`;
    }
    case "table_caption": {
      return `<caption>${serializeInlineContent(node)}</caption>`;
    }
    case "table_head": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<thead>${inner}</thead>`;
    }
    case "table_body": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<tbody>${inner}</tbody>`;
    }
    case "table_foot": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<tfoot>${inner}</tfoot>`;
    }
    case "table_row": {
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return `<tr>${inner}</tr>`;
    }
    case "table_cell": {
      const colspan =
        node.attrs.colspan && node.attrs.colspan !== 1 ? ` colspan="${node.attrs.colspan}"` : "";
      const rowspan =
        node.attrs.rowspan && node.attrs.rowspan !== 1 ? ` rowspan="${node.attrs.rowspan}"` : "";
      const align = node.attrs.align
        ? ` style="text-align:${escapeAttr(String(node.attrs.align))}"`
        : "";
      return `<td${colspan}${rowspan}${align}>${serializeInlineContent(node)}</td>`;
    }
    case "table_header": {
      const colspan =
        node.attrs.colspan && node.attrs.colspan !== 1 ? ` colspan="${node.attrs.colspan}"` : "";
      const rowspan =
        node.attrs.rowspan && node.attrs.rowspan !== 1 ? ` rowspan="${node.attrs.rowspan}"` : "";
      const align = node.attrs.align
        ? ` style="text-align:${escapeAttr(String(node.attrs.align))}"`
        : "";
      return `<th${colspan}${rowspan}${align}>${serializeInlineContent(node)}</th>`;
    }
    case "raw_html_island": {
      // Raw island is not serialized via Visual; it preserves its raw source in htmlSourcePatch.
      // If we are serializing a doc that contains a raw island (H2), we emit its raw directly.
      return String(node.attrs.raw ?? "");
    }
    default: {
      // Fallback: serialize children
      let inner = "";
      node.forEach((child) => {
        inner += serializeNode(child);
      });
      return inner;
    }
  }
}

export function serializePmToHtmlFragment(doc: PmNode): string {
  // If doc is a full doc node, serialize its content as fragment (body inner)
  if (doc.type.name === "doc") return serializeNode(doc);
  // If caller passes a single block node, serialize it
  return serializeNode(doc);
}

export function serializePmDocToBodyInner(doc: PmNode): string {
  if (doc.type.name !== "doc") return serializePmToHtmlFragment(doc);
  return serializeNode(doc);
}

// For one-block structural edits: serialize smallest enclosing node
export function serializePmNode(node: PmNode): string {
  return serializeNode(node);
}

// Helper to detect no-op: compare serialized canonical fragment to original sanitized?
export function isNoOpSerialize(originalBodyInner: string, doc: PmNode): boolean {
  // We consider no-op if doc's textContent plus structure hasn't changed beyond whitespace.
  // For safety, we compare canonical serializations: if new canonical equals sanitized original canonical, it's no-op.
  try {
    const canonOriginal = sanitizeHtmlForVisual(originalBodyInner);
    const canonNew = serializePmToHtmlFragment(doc);
    // Also sanitize new again to normalize
    const canonNewSan = sanitizeHtmlForVisual(canonNew);
    return canonOriginal === canonNewSan;
  } catch {
    return false;
  }
}

// Standalone helper used by HtmlSourcePatch to produce smallest enclosing HTML
export function serializeSmallestEnclosing(doc: PmNode, pos: number): string | null {
  try {
    const resolved = doc.resolve(pos);
    // Find the nearest block ancestor that is fully within allowed body container
    for (let d = resolved.depth; d >= 0; d--) {
      const node = resolved.node(d);
      if (node.type.spec.group === "block") {
        return serializeNode(node);
      }
    }
    return serializeNode(doc);
  } catch {
    return null;
  }
}
