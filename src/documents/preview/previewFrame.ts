// Frame-source construction for documents served from the `viewright-preview` custom protocol
// (src-tauri/src/preview_protocol.rs). The protocol is registered by the Rust side; this file only
// builds the iframe `src` URL for an already-registered token and talks to the register/revoke
// commands. Content is keyed by an unguessable one-time token, never by file path.

export type PreviewKind = "mdx" | "interactive";

export const PREVIEW_SCHEME = "viewright-preview";

/** Same shape as `convertFileSrc` from @tauri-apps/api/core: `(token, scheme) => url`. */
export type ConvertFileSrc = (token: string, scheme: string) => string;

/**
 * The iframe `src` for a registered preview token. Tauri's `convertFileSrc` yields the
 * platform-appropriate origin: `viewright-preview://localhost/<token>` on macOS/Linux and
 * `http://viewright-preview.localhost/<token>` on Windows/WebView2.
 */
export function previewFrameSrc(token: string, convertFileSrc: ConvertFileSrc): string {
  if (!/^[0-9a-f]{64}$/.test(token)) throw new Error("invalid preview token");
  return convertFileSrc(token, PREVIEW_SCHEME);
}

export function inTauriWebview(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function registerPreview(kind: PreviewKind, html: string): Promise<string> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string>("register_preview", { kind, html });
}

export async function revokePreview(token: string): Promise<void> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("revoke_preview", { token });
  } catch {
    /* best-effort: the token dies with the process */
  }
}

export async function registeredPreviewSrc(
  kind: PreviewKind,
  html: string,
): Promise<{ token: string; src: string }> {
  const [{ convertFileSrc }, token] = await Promise.all([
    import("@tauri-apps/api/core"),
    registerPreview(kind, html),
  ]);
  try {
    return { token, src: previewFrameSrc(token, convertFileSrc) };
  } catch (error) {
    void revokePreview(token);
    throw error;
  }
}
