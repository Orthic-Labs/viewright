let uninstallContextMenuBlocker: (() => void) | null = null;

export function installNativeContextMenuBlocker(): () => void {
  if (typeof document === "undefined") return () => {};
  if (uninstallContextMenuBlocker) return uninstallContextMenuBlocker;

  const blockNativeMenu = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    // Document surfaces keep the engine menu so release builds retain real browser-grade
    // "Inspect Element" behavior. ViewRight's compact document menu remains available on
    // Shift+right-click; chrome still suppresses generic WebView menu noise.
    if (target?.closest?.("[data-vr-content-plane]")) return;
    event.preventDefault();
  };

  document.addEventListener("contextmenu", blockNativeMenu, { capture: true });
  uninstallContextMenuBlocker = () => {
    document.removeEventListener("contextmenu", blockNativeMenu, { capture: true });
    uninstallContextMenuBlocker = null;
  };
  return uninstallContextMenuBlocker;
}
