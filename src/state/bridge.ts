import {
  baseName,
  formatFromPath,
  normalizeViewMode,
  type FileFingerprint,
  type LoadedDocument,
  type ViewMeta,
} from "../documents/types";

/** True when running inside the Tauri webview (vs. plain `vite dev` in a browser). */
function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isBrowserQaMode(): boolean {
  if (typeof window === "undefined" || inTauri()) return false;
  const params = new URLSearchParams(window.location.search);
  return params.has("qa") || import.meta.env.VITE_VIEWRIGHT_BROWSER_QA === "1";
}

const qaDocs: Record<
  string,
  { path: string; content: string; lastView?: LoadedDocument["lastView"]; viewMeta?: ViewMeta }
> = {
  md: {
    path: "D:\\ViewRight QA\\source-notes.md",
    lastView: "source",
    content: `# Source editor QA

This markdown file exists only in browser QA mode.

- The gutter should be subtle.
- Markdown source should remain readable.
- Find should navigate without leaving stale highlights.

\`\`\`ts
const product = "ViewRight";
console.log(product);
\`\`\`
`,
  },
  mdMermaid: {
    path: "D:\\ViewRight QA\\wide-mermaid.md",
    lastView: "preview",
    content: `# Media Console Mermaid QA

Visual Plan:

\`\`\`mermaid
flowchart LR
  ui["React/Vite UI"] --> shell["Tauri shell commands"]
  shell --> supervisor["Rust EngineSupervisor"]
  supervisor <--> protocol["media-console-protocol frames"]
  protocol <--> engine["media-console-engine sidecar"]
  engine --> core["media-console-core"]
  core --> store["manifest/job/artifact store"]
  engine --> runners["Rust-owned runner adapters"]
  runners --> providers["provider/runner boundaries"]
\`\`\`

The diagram above should scroll horizontally inside its card without clipping labels, nodes, or arrowheads.
`,
  },
  html: {
    path: "D:\\ViewRight QA\\local-preview.html",
    lastView: "interactive",
    content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>ViewRight HTML QA</title>
  <style>
    body { margin: 0; font-family: Inter, system-ui, sans-serif; color: #25221d; background: #faf7ef; }
    main { max-width: 760px; margin: 9vh auto; padding: 32px; border: 1px solid #ded4c2; background: white; }
    h1 { font-family: "Source Serif 4", Georgia, serif; font-size: 48px; margin: 0 0 12px; }
    code { color: #8f4d2e; }
  </style>
</head>
<body>
  <main>
    <h1>Local HTML preview</h1>
    <p>This page checks ViewRight's rendered preview and source drawer.</p>
    <p><code>data-mode="qa"</code> should be easy to read in source.</p>
  </main>
</body>
</html>
`,
  },
  txt: {
    path: "D:\\ViewRight QA\\scratch.txt",
    lastView: "preview",
    content:
      "Plain text QA\n\nThis surface should not show a source gutter.\nSpellcheck and find should still work.",
  },
  image: {
    path: "D:\\ViewRight QA\\sample.svg",
    content: `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#f7f3ec"/><circle cx="180" cy="180" r="96" fill="#1a6ed4"/><rect x="320" y="96" width="188" height="168" rx="18" fill="#16213f"/><text x="320" y="310" font-family="monospace" font-size="30" fill="#16213f">ViewRight image QA</text></svg>`,
    )}`,
  },
};

function qaDocKey(): keyof typeof qaDocs | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("doc") ?? "";
  return raw in qaDocs ? (raw as keyof typeof qaDocs) : null;
}

function qaDocForPath(path: string): LoadedDocument | null {
  const doc = Object.values(qaDocs).find((entry) => entry.path === path);
  if (!doc) return null;
  return {
    path: doc.path,
    displayName: baseName(doc.path),
    format: formatFromPath(doc.path),
    content: doc.content,
    lastView: doc.lastView,
    viewMeta: doc.viewMeta,
    encoding: "UTF-8",
    fingerprint: { mtimeMs: 1, size: doc.content.length },
  };
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export async function openFileDialog(): Promise<string | null> {
  if (isBrowserQaMode()) {
    const key = qaDocKey() ?? "md";
    return qaDocs[key].path;
  }
  if (!inTauri()) {
    console.warn("openFileDialog: not in Tauri — open a real document via `pnpm tauri dev`.");
    return null;
  }
  return invoke<string | null>("open_file_dialog");
}

interface RawDocument {
  path: string;
  content: string;
  last_view?: LoadedDocument["lastView"];
  view_meta?: string;
  lossy?: boolean;
  encoding?: string;
  mtime_ms?: number;
  size?: number;
  stream_token?: string;
}

export async function readDocument(path: string): Promise<LoadedDocument> {
  const format = formatFromPath(path);
  if (isBrowserQaMode()) {
    const doc = qaDocForPath(path);
    if (doc) return doc;
    return { path, displayName: baseName(path), format, content: "" };
  }
  if (!inTauri()) {
    return { path, displayName: baseName(path), format, content: "" };
  }
  const raw = await invoke<RawDocument>("read_document", { path });
  // PDF/DOCX/image viewer URLs use an opaque, revocable backend stream token instead of the file
  // path. Closing the tab revokes the token, and reopening the same file mints a fresh URL.
  let assetUrl: string | undefined;
  if (format === "pdf" || format === "docx" || format === "image") {
    const { convertFileSrc } = await import("@tauri-apps/api/core");
    if (!raw.stream_token) throw new Error("binary stream token missing");
    assetUrl = `${convertFileSrc(raw.stream_token, "viewright-stream")}?t=${Date.now()}`;
  }
  let viewMeta: ViewMeta | undefined;
  if (raw.view_meta) {
    try {
      viewMeta = JSON.parse(raw.view_meta) as ViewMeta;
    } catch {
      /* ignore malformed persisted state */
    }
  }
  return {
    path: raw.path,
    displayName: baseName(raw.path),
    format,
    content: raw.content,
    assetUrl,
    lastView: normalizeViewMode(raw.last_view),
    viewMeta,
    lossy: raw.lossy ?? false,
    encoding: raw.encoding ?? "UTF-8",
    fingerprint: { mtimeMs: raw.mtime_ms ?? 0, size: raw.size ?? 0 },
  };
}

/** Current on-disk fingerprint for an open file, or null outside Tauri / if it can't be stat'd
 *  (e.g. deleted). Compared against the value captured at read/save time to detect a background-tab
 *  file that changed while it wasn't the actively-watched file. */
export async function fileFingerprint(path: string): Promise<FileFingerprint | null> {
  if (!inTauri()) return null;
  try {
    const fp = await invoke<{ mtime_ms: number; size: number }>("file_fingerprint", { path });
    return { mtimeMs: fp.mtime_ms, size: fp.size };
  } catch {
    return null;
  }
}

export async function getInitialOpenPath(): Promise<string | null> {
  if (isBrowserQaMode()) {
    const key = qaDocKey();
    return key ? qaDocs[key].path : null;
  }
  if (!inTauri()) return null;
  return invoke<string | null>("initial_open_path");
}

/** Read a stylesheet/image/font sitting beside an opened HTML doc, for inlining into the preview.
 *  Returns null (skip this asset) outside Tauri or on any backend rejection (missing / too large /
 *  off-allowlist / escapes the granted root). `rel` is resolved against the current doc's folder in
 *  Rust; `rootPath` optionally widens containment to the original site entry folder. */
export async function readRelativeAsset(
  docPath: string,
  rel: string,
  rootPath?: string,
): Promise<{ mime: string; base64: string } | null> {
  if (!inTauri()) return null;
  try {
    return await invoke<{ mime: string; base64: string }>("read_relative_asset", {
      docPath,
      rel,
      rootPath,
    });
  } catch {
    return null;
  }
}

/** Read a same-folder JavaScript file for an explicitly requested interactive local HTML preview.
 *  This is intentionally separate from `readRelativeAsset`: safe HTML preview still cannot inline
 *  scripts, and Rust keeps a script-specific allowlist + size cap. */
export async function readRelativeScript(
  docPath: string,
  rel: string,
  rootPath?: string,
): Promise<string | null> {
  if (!inTauri()) return null;
  try {
    return await invoke<string>("read_relative_script", { docPath, rel, rootPath });
  } catch {
    return null;
  }
}

/** Grant + resolve a document linked relatively from an opened HTML doc (e.g. "chapter-2.html"),
 *  so it can open as a tab. Returns the granted absolute path, or null (skip) outside Tauri / on
 *  rejection (escapes the granted root, not an openable type). The grant is brokered in Rust. */
export async function grantRelativeFile(
  docPath: string,
  rel: string,
  rootPath?: string,
): Promise<string | null> {
  if (!inTauri()) return null;
  try {
    return await invoke<string>("grant_relative_file", { docPath, rel, rootPath });
  } catch {
    return null;
  }
}

/** List sibling image files in the same folder as an already-open image (naturally sorted), so the
 *  viewer can page through the folder like Windows Photos. Each returned path is granted in Rust, so
 *  it can be opened without a fresh OS grant. Returns [] outside Tauri / on rejection. */
export async function listSiblingImages(path: string): Promise<string[]> {
  if (!inTauri()) return [];
  try {
    return await invoke<string[]>("list_sibling_images", { path });
  } catch {
    // Non-fatal: outside Tauri, an unauthorized path, or an unreadable folder → no siblings, so
    // folder paging is simply disabled for this image (no chevrons/arrows). Matches the silent-skip
    // pattern of readRelativeAsset/grantRelativeFile above.
    return [];
  }
}

export async function watchFile(path: string): Promise<void> {
  if (!inTauri()) return;
  await invoke("watch_file", { path });
}

/** Watch a SET of files as one context (entry + visited sub-pages of an HTML site session), so an
 *  external edit to any of them prompts. Re-arms the single watcher; supersedes a prior watchFile. */
export async function watchFiles(paths: string[]): Promise<void> {
  if (!inTauri()) return;
  await invoke("watch_files", { paths });
}

/** Revoke a path's broker authorization when its last tab closes (blast-radius reduction). Silent
 *  best-effort — outside Tauri it's a no-op, and the backend treats an unknown path as a no-op. */
export async function revokePath(path: string): Promise<void> {
  if (!inTauri()) return;
  try {
    await invoke("revoke_path", { path });
  } catch {
    /* non-fatal — revocation is opportunistic */
  }
}

/** Write text, preserving the file's `encoding` (default UTF-8). Returns the encoding actually
 *  written — UTF-8 if the edited content couldn't be represented in the requested legacy encoding. */
export async function writeDocument(
  path: string,
  content: string,
  encoding?: string,
): Promise<string> {
  if (isBrowserQaMode()) return encoding ?? "UTF-8";
  if (!inTauri()) throw new Error("Saving requires the desktop app.");
  return invoke<string>("write_document", { path, content, encoding });
}

function arrayBufferToBase64(ab: ArrayBuffer): string {
  const bytes = new Uint8Array(ab);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    // Explicit byte-by-byte build instead of `apply(null, [...slice])`: avoids the 32k-element args
    // array allocation per chunk AND call-stack pressure from apply() on large DOCX saves (>5MB).
    // Modern engines optimize `String.fromCharCode(byte)` in a tight loop well; btoa handles the rest.
    const slice = bytes.subarray(i, i + chunk);
    for (let j = 0; j < slice.length; j++) {
      bin += String.fromCharCode(slice[j]);
    }
  }
  return btoa(bin);
}

export async function writeDocumentBytes(path: string, data: ArrayBuffer): Promise<void> {
  if (isBrowserQaMode()) return;
  if (!inTauri()) throw new Error("Saving requires the desktop app.");
  await invoke("write_document_base64", { path, contentBase64: arrayBufferToBase64(data) });
}

// Stored link text is left exactly as the user typed it; only at OPEN time do we assume https:// for
// a schemeless address (like a browser does for "www.x.com"). Anything with an explicit scheme
// (https:, mailto:, and also javascript:/file: which the Rust allowlist then blocks) is untouched.
function toOpenableUrl(url: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}

/** Open a web/mail link in the system browser (never navigate the app webview away). */
export async function openExternal(url: string): Promise<void> {
  const opened = toOpenableUrl(url);
  if (!inTauri()) {
    window.open(opened, "_blank", "noopener");
    return;
  }
  await invoke("open_external", { url: opened });
}

export async function editImageExternal(path: string): Promise<void> {
  if (!inTauri()) return;
  await invoke("edit_image_external", { path });
}

/** Open the WebView2 devtools (Chromium inspector) — bound to F12. Works on the whole webview, so it
 *  inspects both the disk-HTML and localhost previews. No-op outside Tauri / on any rejection. */
export async function openDevtools(): Promise<void> {
  if (!inTauri()) return;
  try {
    await invoke("open_devtools");
  } catch {
    /* devtools unavailable (e.g. feature stripped) — non-fatal */
  }
}

export async function revealInFileExplorer(path: string): Promise<void> {
  if (isBrowserQaMode() || !inTauri()) return;
  await invoke("reveal_in_file_explorer", { path });
}

/** What the clipboard held when "Open from clipboard" / paste ran. Files win, then a bitmap (written
 *  to a temp `.bmp`), then plain text. Mirrors the Rust `ClipboardContent` enum. */
export type ClipboardContent =
  | { kind: "files"; paths: string[] }
  | { kind: "image"; path: string }
  | { kind: "text"; text: string }
  | { kind: "empty" };

/** Read the clipboard: copied Explorer files (granted paths), a bitmap (granted temp `.bmp`), or plain
 *  text. Returns `{ kind: "empty" }` outside Tauri or when nothing openable is present. Windows only. */
export async function readClipboardContent(): Promise<ClipboardContent> {
  if (!inTauri()) return { kind: "empty" };
  try {
    return (await invoke<ClipboardContent>("read_clipboard_content")) ?? { kind: "empty" };
  } catch {
    return { kind: "empty" };
  }
}

export async function printCurrentWebview(): Promise<boolean> {
  if (!inTauri()) return false;
  try {
    await invoke("print_current_webview");
    return true;
  } catch {
    return false;
  }
}

/** Tell the native window whether the sidebar is collapsed, so macOS can inset the traffic lights past
 *  the thin rail's divider line (collapsed) or return them to the corner (expanded). No-op in a browser
 *  and on non-macOS (the Rust command is a no-op off macOS). */
export async function setWindowCollapsed(collapsed: boolean): Promise<void> {
  if (!inTauri()) return;
  try {
    await invoke("set_window_collapsed", { collapsed });
  } catch {
    /* non-fatal — traffic-light positioning is cosmetic */
  }
}

export async function listSystemFonts(): Promise<string[]> {
  if (isBrowserQaMode())
    return ["Inter", "Source Serif 4", "JetBrains Mono", "Geist", "Newsreader"];
  if (!inTauri()) return [];
  return invoke<string[]>("list_system_fonts");
}

export async function saveSession(tabs: Array<[string, boolean]>): Promise<void> {
  if (!inTauri()) return;
  await invoke("save_session", { tabs });
}

export async function loadSession(): Promise<Array<[string, boolean]>> {
  if (!inTauri()) return [];
  return invoke<Array<[string, boolean]>>("load_session");
}

export async function clearSession(): Promise<void> {
  if (!inTauri()) return;
  await invoke("clear_session");
}

export async function getSecureValue<T>(command: string): Promise<T | null> {
  if (!inTauri()) return null;
  try {
    return await invoke<T | null>(command);
  } catch {
    return null;
  }
}

export async function setSecureValue(command: string, value: unknown): Promise<boolean> {
  if (!inTauri()) return false;
  try {
    // Generic secure-storage setter: pass the payload under the generic arg key `value`. Every
    // secure_*_set command must name its param `value` to match (a hardcoded `license` key here
    // silently broke secure_device_id_set, which expects `value`).
    await invoke(command, { value });
    return true;
  } catch {
    return false;
  }
}

export async function deleteSecureValue(command: string): Promise<boolean> {
  if (!inTauri()) return false;
  try {
    await invoke(command);
    return true;
  } catch {
    return false;
  }
}

/** Route every window.open(url) through the brokered external-link allowlist. The vendored DOCX
 *  editor opens hyperlinks via raw window.open(href), bypassing openExternal — and the editor runs
 *  from a prebuilt package, so this app-level guard closes the bypass without forking the vendor.
 *  Empty/about:blank opens (the DOCX print path creates a blank print window) pass through. In a
 *  plain browser it falls back to native open; in Tauri it enforces the http/https/mailto allowlist
 *  via the Rust command (rejecting file:/javascript:/data: etc.). Install once at startup. */
export function installExternalLinkGuard(): void {
  if (typeof window === "undefined") return;
  const native = window.open.bind(window);
  window.open = ((url?: string | URL, target?: string, features?: string): Window | null => {
    const href = url == null ? "" : String(url);
    if (href === "" || href === "about:blank") return native(url as string, target, features);
    if (!inTauri()) return native(url as string, target, features);
    void invoke("open_external", { url: toOpenableUrl(href) }).catch(() => {});
    return null;
  }) as typeof window.open;
}

export async function saveFileDialog(
  defaultName?: string,
  format?: string,
): Promise<string | null> {
  if (isBrowserQaMode()) return `D:\\ViewRight QA\\${defaultName ?? `untitled.${format ?? "txt"}`}`;
  if (!inTauri()) return null;
  return invoke<string | null>("save_file_dialog", { defaultName, format });
}

export async function grantKnownFileToken(token: string): Promise<string | null> {
  if (isBrowserQaMode()) return token;
  if (!inTauri()) return null;
  return invoke<string | null>("grant_known_file_token", { token });
}

export async function grantExistingFilePath(path: string): Promise<string | null> {
  if (isBrowserQaMode()) return path;
  if (!inTauri()) return null;
  return invoke<string | null>("grant_existing_file_path", { path });
}

type Unlisten = () => void;

/** Fires when another launch passes a file (single-instance) or the watched file changes on disk.
 *  `drop-debug` is a diagnostic stream from the Rust drag-drop handler (see lib.rs). */
export async function onAppEvent(
  event: "open-file" | "file-changed" | "drop-debug" | "viewright:open-url",
  cb: (path: string) => void,
): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen<string>(event, (e) => cb(e.payload));
  return un;
}

/** Fires when the user picks the "View source" item grafted onto WebView2's NATIVE context menu for
 *  the interactive preview iframe (see src-tauri/src/context_menu.rs). Payload-less; the frontend
 *  reveals the element captured by the in-iframe bridge on the right-click that opened the menu. */
export async function onContextViewSource(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen("viewright:context-view-source", () => cb());
  return un;
}

/** Fires when the user picks the grafted "Open link in new tab" item on the interactive preview's
 *  NATIVE context menu (src-tauri/src/context_menu.rs). Payload-less; the frontend opens the link the
 *  in-iframe bridge captured on the right-click (srcdoc relative hrefs aren't reliable engine-side). */
export async function onContextOpenLinkTab(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen("viewright:context-open-link-tab", () => cb());
  return un;
}

/** Fires when the user picks "Open link in browser" from the interactive preview's native context
 *  menu. For srcdoc links the frontend owns the captured href; for normal web URLs Rust may open the
 *  URL directly and this event is not needed. */
export async function onContextOpenLinkExternal(cb: () => void): Promise<Unlisten> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen("viewright:context-open-link-external", () => cb());
  return un;
}

export { inTauri };
