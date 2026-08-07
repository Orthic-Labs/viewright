import { useMemo, useRef, useState, type ReactNode } from "react";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import {
  FolderIndexCache,
  NativeFolderIndexClient,
  type FolderIndexClient,
  type MarkdownIndexedFile,
} from "./folderIndex";
import { buildLinkPickerEntries } from "./linkPicker";

export function MarkdownLinkPanel({
  core,
  documentPath,
  getInsertAt,
  client,
}: {
  core: MarkdownDocumentCore;
  documentPath?: string;
  getInsertAt: () => number;
  client?: FolderIndexClient;
}): ReactNode {
  const cache = useRef<FolderIndexCache | null>(null);
  if (!cache.current) cache.current = new FolderIndexCache(client ?? new NativeFolderIndexClient());
  const [files, setFiles] = useState<readonly MarkdownIndexedFile[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const snapshot = core.snapshot();
  const entries = useMemo(
    () =>
      buildLinkPickerEntries({
        kind: "link",
        query,
        folderFiles: files,
        sessionFiles: [],
        currentDocumentPath: documentPath ?? null,
        headings: snapshot.sourceMap.nodes.filter((node) => node.kind === "heading"),
      }),
    [documentPath, files, query, snapshot],
  );

  const indexFolder = async () => {
    const folderCache = cache.current;
    if (!documentPath || !folderCache) return;
    setLoading(true);
    setError(null);
    try {
      // The click is the explicit user action authorizing this bounded native folder walk.
      setFiles(await folderCache.fetch(documentPath, true, true));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  };

  const insert = (label: string, path: string) => {
    const at = getInsertAt();
    core.applyCommand({
      edits: [
        {
          from: at,
          to: at,
          insert: `[${label.replace(/\]/g, "\\]")}](${path})`,
          inheritMode: "preserve",
        },
      ],
      expectedRevision: core.snapshot().revision,
      origin: "block-editor",
      label: "Format",
      isolateHistory: true,
    });
  };

  return (
    <div className="space-y-2" data-testid="markdown-link-panel">
      <button type="button" disabled={!documentPath || loading} onClick={() => void indexFolder()}>
        {loading ? "Indexing…" : "Choose from folder"}
      </button>
      {files.length > 0 && (
        <input
          aria-label="Filter Markdown links"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      )}
      {error && <p role="alert">{error}</p>}
      <ul>
        {entries.map((entry) => (
          <li key={entry.key}>
            <button type="button" onClick={() => insert(entry.displayTitle, entry.insertText)}>
              {entry.displayTitle}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
