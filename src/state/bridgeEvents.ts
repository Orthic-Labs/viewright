function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export type Unlisten = () => void | Promise<void>;

export async function onAppEvent(
  event: "open-file" | "file-changed" | "drop-debug" | "viewright:open-url" | "prepare-setup",
  cb: (path: string) => void,
): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen<string>(event, (e) => cb(e.payload));
  return un;
}

export async function onContextViewSource(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen("viewright:context-view-source", () => cb());
  return un;
}

export async function onContextOpenLinkTab(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen("viewright:context-open-link-tab", () => cb());
  return un;
}

export async function onContextOpenLinkExternal(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen("viewright:context-open-link-external", () => cb());
  return un;
}
