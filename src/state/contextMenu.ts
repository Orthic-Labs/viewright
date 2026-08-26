let uninstallContextMenuBlocker: (() => void) | null = null;

export function installNativeContextMenuBlocker(): () => void {
  if (typeof document === "undefined") return () => {};
  if (uninstallContextMenuBlocker) return uninstallContextMenuBlocker;

  const blockNativeMenu = (event: MouseEvent) => {
    // This listener belongs to ViewRight's parent document. HTML preview iframe events live in their
    // own documents & never reach it, so blocking here removes native Inspect Element from app chrome
    // plus Markdown/DOCX/PDF/etc while preserving iframe-native HTML inspection.
    event.preventDefault();
  };

  document.addEventListener("contextmenu", blockNativeMenu, { capture: true });
  uninstallContextMenuBlocker = () => {
    document.removeEventListener("contextmenu", blockNativeMenu, { capture: true });
    uninstallContextMenuBlocker = null;
  };
  return uninstallContextMenuBlocker;
}
