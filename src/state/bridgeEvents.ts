import { isTauri as inTauri } from "@rightkit/platform-ui";
import { getShell, nativeShellTransport } from "./shellClient";

export type Unlisten = () => void | Promise<void>;

export async function onAppEvent(
  event: "open-file" | "file-changed" | "viewright:open-url" | "prepare-setup",
  cb: (path: string) => void,
): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  if (event === "open-file") {
    // The shell delivers OS-opened files (launch argv, second launch, macOS open-document) as one
    // event carrying already-brokered display paths; the app's logical `open-file` is one path.
    return getShell().openPaths.onOpen((payload) => {
      for (const path of payload?.paths ?? []) cb(path);
    });
  }
  return nativeShellTransport().listen<string>(event, cb);
}

export async function onContextViewSource(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  return nativeShellTransport().listen("viewright:context-view-source", () => cb());
}

export async function onContextOpenLinkTab(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  return nativeShellTransport().listen("viewright:context-open-link-tab", () => cb());
}

export async function onContextOpenLinkExternal(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  return nativeShellTransport().listen("viewright:context-open-link-external", () => cb());
}
