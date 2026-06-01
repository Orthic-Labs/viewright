export function isSelectAllShortcut(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "a";
}

export function isEditableSelectionTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  if (target instanceof HTMLElement && typeof target.isContentEditable === "boolean") {
    return target.isContentEditable;
  }
  const editable = target.closest("[contenteditable]");
  const value = editable?.getAttribute("contenteditable")?.trim().toLowerCase();
  return value === "" || value === "true" || value === "plaintext-only";
}

export function selectionIntersectsElement(element: Element, win: Window = window): boolean {
  const selection = win.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  for (let i = 0; i < selection.rangeCount; i += 1) {
    const range = selection.getRangeAt(i);
    if (range.intersectsNode(element)) return true;
  }
  return false;
}

export function selectElementContents(element: Element, win: Window = window) {
  const doc = element.ownerDocument;
  const range = doc.createRange();
  range.selectNodeContents(element);
  const selection = win.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
