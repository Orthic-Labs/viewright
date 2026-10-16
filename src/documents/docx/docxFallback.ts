export function detectBlankDocxRender(root: HTMLElement | null, sourceText: string): string | null {
  const text = sourceText.trim();
  if (!text) return null;
  if (containsCjk(text)) return text;
  const pages = root?.querySelectorAll(".layout-page");
  if (!pages || pages.length === 0) return null;
  const rendered = Array.from(pages)
    .map((page) => page.textContent ?? "")
    .join("")
    .trim();
  return rendered ? null : text;
}

function containsCjk(text: string): boolean {
  return /[\u3400-\u9FFF\uF900-\uFAFF]/u.test(text);
}

/**
 * One-line snapshot of what the vendored paint path actually produced, for the blank-render
 * investigation (state.md 2026-06-12). Distinguishes: no pages (layout threw — the vendor pipeline
 * swallows errors), pages without text, text spans with zero size, or spans positioned outside the
 * page (clipped by the page's overflow:hidden). Pure DOM reads; safe to call at any time.
 */
export function describeDocxPaint(root: HTMLElement | null): string {
  if (!root) return "no-root";
  const pages = Array.from(root.querySelectorAll<HTMLElement>(".layout-page"));
  const runs = Array.from(root.querySelectorAll<HTMLElement>(".layout-run-text"));
  const first = runs.find((r) => (r.textContent ?? "").trim().length > 0);
  const page = first?.closest<HTMLElement>(".layout-page") ?? pages[0];
  const pr = page?.getBoundingClientRect();
  const rr = first?.getBoundingClientRect();
  const cs = first ? getComputedStyle(first) : null;
  const inside =
    pr && rr
      ? rr.right > pr.left && rr.left < pr.right && rr.bottom > pr.top && rr.top < pr.bottom
      : null;
  const rect = (r?: DOMRect) => (r ? `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.left)},${Math.round(r.top)}` : "-");
  return [
    `pages=${pages.length}`,
    `lines=${root.querySelectorAll(".layout-line").length}`,
    `textRuns=${runs.length}`,
    `page=${rect(pr)}`,
    `firstRun=${rect(rr)}`,
    `insidePage=${inside}`,
    `color=${cs?.color ?? "-"}`,
    `font=${cs?.fontFamily ?? "-"}`,
    `fontSize=${cs?.fontSize ?? "-"}`,
    `visibility=${cs?.visibility ?? "-"}`,
    `opacity=${cs?.opacity ?? "-"}`,
  ].join(" ");
}
