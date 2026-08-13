import { useMemo, useRef, useState, type ReactNode } from "react";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import {
  FolderIndexCache,
  NativeFolderIndexClient,
  type FolderIndexClient,
  type MarkdownIndexedFile,
} from "./folderIndex";
import { MarkdownLinkPopover, type MarkdownLinkChoice } from "./MarkdownLinkPopover";
import {
  applyMarkdownLinkCommand,
  headingFragment,
  relativeMarkdownLinkPath,
  resolveMarkdownLinkModel,
  type MarkdownLinkSelectionInput,
  type MarkdownProtectedRange,
} from "./markdownLink";

export interface MarkdownLinkPanelProps {
  readonly core: MarkdownDocumentCore;
  readonly documentPath?: string;
  readonly getInsertAt: () => number;
  readonly client?: FolderIndexClient;
  readonly selection?: MarkdownLinkSelectionInput;
  readonly protectedRanges?: readonly MarkdownProtectedRange[];
  readonly onOpenSource?: () => void;
  readonly onClose?: () => void;
}

/** URL-first link controls; local files and headings are secondary pickers. */
export function MarkdownLinkPanel({
  core,
  documentPath,
  getInsertAt,
  client,
  selection: suppliedSelection,
  protectedRanges,
  onOpenSource,
  onClose,
}: MarkdownLinkPanelProps): ReactNode {
  const cache = useRef<FolderIndexCache | null>(null);
  if (!cache.current) cache.current = new FolderIndexCache(client ?? new NativeFolderIndexClient());
  const [files, setFiles] = useState<readonly MarkdownIndexedFile[]>([]);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const snapshot = core.snapshot();
  const selection = suppliedSelection ?? { anchor: getInsertAt(), head: getInsertAt() };
  const model = useMemo(
    () =>
      resolveMarkdownLinkModel({
        source: snapshot.logicalSource,
        selection,
        links: snapshot.sourceMap.nodes.filter((node) => node.kind === "link"),
        protectedRanges,
      }),
    [protectedRanges, selection, snapshot.logicalSource, snapshot.sourceMap.nodes],
  );
  const headings = useMemo<readonly MarkdownLinkChoice[]>(
    () =>
      snapshot.sourceMap.nodes.flatMap((node) => {
        const fragment = headingFragment(node.headingId);
        return fragment
          ? [
              {
                key: node.id,
                label: node.semanticKey.split("\0").slice(1).join("\0") || node.semanticKey,
                value: fragment,
                detail: fragment,
              },
            ]
          : [];
      }),
    [snapshot.sourceMap.nodes],
  );
  const localFiles = useMemo<readonly MarkdownLinkChoice[]>(
    () =>
      files.flatMap((file) => {
        const value = relativeMarkdownLinkPath(documentPath, file.absolutePath, file.relativePath);
        return value
          ? [
              {
                key: file.absolutePath,
                label: file.title ?? file.relativePath,
                value,
                detail: value,
              },
            ]
          : [];
      }),
    [documentPath, files],
  );

  const indexFolder = async () => {
    const folderCache = cache.current;
    if (!documentPath || !folderCache || loading) return;
    setLoading(true);
    setFolderError(null);
    try {
      setFiles(await folderCache.fetch(documentPath, true, true));
    } catch (cause) {
      setFolderError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2" data-testid="markdown-link-panel">
      <MarkdownLinkPopover
        model={model}
        localFiles={localFiles}
        headings={headings}
        localFileDisabledReason={
          documentPath ? undefined : "Choose local files after saving this document to a folder."
        }
        onRequestLocalFiles={() => void indexFolder()}
        onApply={(draft) => {
          const result = applyMarkdownLinkCommand(core, model, draft);
          if (!result.ok) return result.error;
          onClose?.();
          return null;
        }}
        onRemove={
          model.mode === "edit"
            ? () => {
                const result = applyMarkdownLinkCommand(
                  core,
                  model,
                  { text: "", address: "", title: "" },
                  true,
                );
                if (!result.ok) return result.error;
                onClose?.();
                return null;
              }
            : undefined
        }
        onOpenSource={onOpenSource}
        onCancel={onClose}
      />
      {loading && <p className="px-3 text-[11px] text-muted-2">Indexing local files…</p>}
      {folderError && (
        <p role="alert" className="px-3 text-[11px] text-red-300">
          {folderError}
        </p>
      )}
    </div>
  );
}
