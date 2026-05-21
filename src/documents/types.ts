export type DocFormat = "md" | "mdx" | "txt" | "pdf";

export type ViewMode = "preview" | "source" | "split";

export interface LoadedDocument {
  path: string;
  displayName: string;
  format: DocFormat;
  /** UTF-8 text for md/mdx/txt. For pdf this is empty — the viewer reads bytes via the asset protocol. */
  content: string;
  /** Raw bytes (pdf only), base64-encoded by the backend. */
  bytesBase64?: string;
  lastView?: ViewMode;
  lastScrollPos?: number;
}

export function formatFromPath(path: string): DocFormat {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "md":
    case "markdown":
      return "md";
    case "mdx":
      return "mdx";
    case "pdf":
      return "pdf";
    default:
      return "txt";
  }
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
