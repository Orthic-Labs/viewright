let uninstallContextMenuBlocker: (() => void) | null = null;

export function installNativeContextMenuBlocker(): () => void {
  if (typeof document === "undefined") return () => {};
  if (uninstallContextMenuBlocker) return uninstallContextMenuBlocker;

  const blockNativeMenu = (event: MouseEvent) => {
    event.preventDefault();
  };

  document.addEventListener("contextmenu", blockNativeMenu, { capture: true });
  uninstallContextMenuBlocker = () => {
    document.removeEventListener("contextmenu", blockNativeMenu, { capture: true });
    uninstallContextMenuBlocker = null;
  };
  return uninstallContextMenuBlocker;
}
