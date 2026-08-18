import type { HtmlInspectTarget } from "./sourceMap";

export function clampPreviewZoom(value: number): number {
  return Math.max(0.5, Math.min(3, Math.round(value * 100) / 100));
}

function normalizedInspectText(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function inspectTargetFromClick(
  doc: Document,
  win: Window | null,
  event: MouseEvent,
): HtmlInspectTarget | null {
  const selectedText = normalizedInspectText(win?.getSelection?.()?.toString()).slice(0, 180);
  let targetElement: Element | null = null;
  try {
    targetElement = doc.elementFromPoint?.(event.clientX, event.clientY) ?? null;
  } catch (_) {
    targetElement = null;
  }
  targetElement = targetElement ?? (event.target instanceof Element ? event.target : null);
  let node: Node | null = null;
  try {
    const range = (
      doc as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }
    ).caretRangeFromPoint?.(event.clientX, event.clientY);
    node = range?.startContainer ?? null;
  } catch (_) {
    node = null;
  }
  if (node && targetElement && !targetElement.contains(node)) node = null;
  if (!node || node.nodeType !== Node.TEXT_NODE) {
    const root = targetElement ?? doc.body;
    const filter =
      (win as (Window & { NodeFilter?: typeof NodeFilter }) | null)?.NodeFilter ?? NodeFilter;
    const walker = doc.createTreeWalker(root, filter.SHOW_TEXT, {
      acceptNode(n) {
        return normalizedInspectText(n.nodeValue) ? filter.FILTER_ACCEPT : filter.FILTER_REJECT;
      },
    });
    node = walker.nextNode();
  }
  const text = normalizedInspectText(node?.nodeValue).slice(0, 180);
  // Anchor/image identity comes from the geometric hit element (targetElement), never from the
  // text node's parent: the text node is only a best-effort preview string and can land in a
  // different anchor than the one actually under the pointer (e.g. a block with multiple links),
  // or be absent entirely (an image-only block has no text node at all).
  const anchor = targetElement?.closest?.("a[href]") as HTMLAnchorElement | null | undefined;
  const image = targetElement?.closest?.("img[src]") as HTMLImageElement | null | undefined;
  if (!text && !anchor && !image) return null;
  const parent = node?.parentElement ?? targetElement?.closest("*") ?? null;
  return {
    text,
    selectedText: selectedText || undefined,
    tagName: parent?.tagName.toLowerCase(),
    id: parent?.id || undefined,
    classNames: parent ? Array.from(parent.classList).slice(0, 8) : [],
    href: anchor?.getAttribute("href") || undefined,
    src: image?.getAttribute("src") || undefined,
  };
}
