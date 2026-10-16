import { useCallback, useRef, useState } from "react";
import type { HtmlPageBuffer } from "./sessionTypes";
import { sourceChecksum } from "./sourceMap";
import { commitHtmlMutation, type HtmlMutationPlan } from "./htmlMutationEngine";

interface Args {
  entryPath: string;
  activePath: string;
  text: string;
  pageBuffers: Record<string, HtmlPageBuffer>;
  dirtyPagePaths: string[];
  onChange: (text: string) => void;
  onPageChange: (entryPath: string, pagePath: string, text: string) => void;
}

/**
 * Owner of "which bytes are current for the active page": the entry's shared text (with a locally
 * parked commit until the frozen `text` prop catches up) or a sub-page buffer, plus the revision
 * token and the single mutation-commit entry point used by every visual edit.
 */
export function useHtmlPageBuffer({
  entryPath,
  activePath,
  text,
  pageBuffers,
  dirtyPagePaths,
  onChange,
  onPageChange,
}: Args) {
  const onEntry = activePath === entryPath;
  // A rendered-pane (double-click) commit writes through `onChange` into the app's edit store, which
  // deliberately mutates a ref WITHOUT re-rendering App — keystrokes must not repaint heavy viewers.
  // The upshot is that the `text` prop this pane receives stays frozen at the pre-edit bytes, so the
  // snapshot effect would read those stale bytes, find a checksum that disagrees with the revision
  // it just rendered, and overwrite the edit with the original. Hold our own committed source as
  // the entry buffer until the prop catches up. Sub-pages never needed this: `onPageChange`
  // updates app STATE, so `pageBuffers` re-renders with the edit already in it.
  const [committedSource, setCommittedSource] = useState<string | null>(null);
  // Any real change to `text` — disk reload, the watcher, a discard, or simply the store catching up
  // — is authority and supersedes the local commit. Adjusted during render rather than in an effect
  // so the override is gone in the SAME pass that delivers the new prop.
  const [seenText, setSeenText] = useState(text);
  if (text !== seenText) {
    setSeenText(text);
    if (committedSource !== null) setCommittedSource(null);
  }
  const activeBuffer = onEntry
    ? (committedSource ?? text)
    : (pageBuffers[activePath]?.edited ?? "");
  const commitSource = useCallback(
    (nextSource: string) => {
      if (onEntry) {
        setCommittedSource(nextSource);
        onChange(nextSource);
      } else onPageChange(entryPath, activePath, nextSource);
    },
    [activePath, entryPath, onChange, onEntry, onPageChange],
  );
  const activeBufferRef = useRef(activeBuffer);
  activeBufferRef.current = activeBuffer;
  // Sub-page buffers own a monotonic revision token. Entry pages still use their shared source
  // checksum because App's entry edit store is the canonical owner. Keep a local counter in sync
  // so a sequence of visual commits cannot reuse one token before debounced page props publish.
  const pageRevision = onEntry ? undefined : (pageBuffers[activePath]?.revision ?? 0);
  const pageRevisionRef = useRef({ path: activePath, value: pageRevision ?? 0 });
  if (pageRevisionRef.current.path !== activePath) {
    pageRevisionRef.current = { path: activePath, value: pageRevision ?? 0 };
  } else if (pageRevision !== undefined && pageRevision > pageRevisionRef.current.value) {
    pageRevisionRef.current.value = pageRevision;
  }
  const revisionForSource = useCallback(
    (source: string) =>
      onEntry
        ? sourceChecksum(source)
        : source === activeBufferRef.current
          ? pageRevisionRef.current.value
          : pageRevisionRef.current.value + 1,
    [onEntry],
  );
  const commitPageMutation = useCallback(
    (source: string, plan: HtmlMutationPlan) => {
      const committed = commitHtmlMutation(source, plan, { revisionOf: revisionForSource });
      if (!onEntry) pageRevisionRef.current.value += 1;
      return committed;
    },
    [onEntry, revisionForSource],
  );
  // Entry edits update App's store without re-rendering App, so `dirtyPagePaths` lags them until the
  // next navigation; the locally parked commit is the immediate signal for the entry page.
  const activeDirty = onEntry
    ? committedSource !== null
      ? committedSource !== text
      : dirtyPagePaths.includes(activePath)
    : dirtyPagePaths.includes(activePath);
  const subLoaded = onEntry || !!pageBuffers[activePath];

  return {
    onEntry,
    activeBuffer,
    activeBufferRef,
    activeDirty,
    subLoaded,
    setCommittedSource,
    commitSource,
    revisionForSource,
    commitPageMutation,
  };
}
