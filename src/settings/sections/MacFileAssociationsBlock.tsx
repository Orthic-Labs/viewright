import { useEffect, useMemo, useState } from "react";
import { documentFormatEntries } from "../../documents/documentFormats";
import {
  fileAssociationStatus,
  inTauri,
  setFileAssociationDefaults,
} from "../../state/tauriBridge";
import type {
  FileAssociationFormatStatus,
  FileAssociationStatus,
  MarkdownAssociationStatus,
  MarkdownUtiHandlerStatus,
} from "../../state/tauriBridge";
import { isMac } from "../../platform";

export const SUPPORTED_ASSOCIATION_FORMATS = [
  { id: "md", label: "Markdown" },
  { id: "mdx", label: "MDX" },
  { id: "txt", label: "Plain text & code" },
  { id: "pdf", label: "PDF" },
  { id: "html", label: "HTML" },
  { id: "docx", label: "DOCX" },
  { id: "image", label: "Images" },
] as const;

const supportedFormatIds = SUPPORTED_ASSOCIATION_FORMATS.map(({ id }) => id);

/** Extensions come exclusively from shared/document_formats.tsv via canonical entries. */
export function extensionsForFormat(formatId: string): string[] {
  return documentFormatEntries
    .filter((entry) => entry.format === formatId)
    .map((entry) => `.${entry.extension}`);
}

export function formatExtensionPreview(formatId: string): string {
  return extensionsForFormat(formatId).join(", ");
}

export function toggleFormatSelection(
  selected: string[],
  formatId: string,
  checked: boolean,
): string[] {
  const next = new Set(selected);
  if (checked) next.add(formatId);
  else next.delete(formatId);
  return supportedFormatIds.filter((id) => next.has(id));
}

export function allFormatsSelected(selected: string[]): boolean {
  return supportedFormatIds.every((id) => selected.includes(id));
}

export function selectedFormatsVerified(
  status: FileAssociationStatus | null,
  selected: string[],
): boolean {
  if (!status || selected.length === 0) return false;
  const byId = new Map(status.formats.map((format) => [format.formatId, format]));
  return selected.every((id) => byId.get(id)?.allSet === true);
}

/** One UTI row: identifier → current preferred handler (verified from LaunchServices). */
export function describeHandler(handler: MarkdownUtiHandlerStatus): string {
  const target = handler.viewrightIsPreferred
    ? "ViewRight"
    : (handler.preferredHandler ?? "no handler");
  return `${handler.uti} → ${target}`;
}

/** Legacy Markdown helper retained for existing diagnostics/tests. */
export function allHandlersPreferred(status: MarkdownAssociationStatus | null): boolean {
  if (!status || status.handlers.length === 0) return false;
  const markdownUtis = new Set([
    "net.daringfireball.markdown",
    "io.typora.markdown",
    ...(status.mdResolvedUti ? [status.mdResolvedUti] : []),
  ]);
  const relevant = status.handlers.filter((h) => markdownUtis.has(h.uti));
  return relevant.length > 0 && relevant.every((h) => h.viewrightIsPreferred);
}

function formatStatus(
  status: FileAssociationStatus | null,
  formatId: string,
): FileAssociationFormatStatus | undefined {
  return status?.formats.find((format) => format.formatId === formatId);
}

export function MacFileAssociationsBlock() {
  const [status, setStatus] = useState<FileAssociationStatus | null>(null);
  const [selected, setSelected] = useState<string[]>(() => [...supportedFormatIds]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const allSelected = allFormatsSelected(selected);
  const extensionCount = useMemo(
    () =>
      SUPPORTED_ASSOCIATION_FORMATS.reduce(
        (sum, format) => sum + extensionsForFormat(format.id).length,
        0,
      ),
    [],
  );

  useEffect(() => {
    if (!isMac() || !inTauri()) return;
    let cancelled = false;
    fileAssociationStatus()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => {
        /* surfaced by explicit action */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!isMac() || !inTauri()) return null;

  const apply = async () => {
    if (selected.length === 0) return;
    setBusy(true);
    setError("");
    try {
      await setFileAssociationDefaults(selected);
      // Re-query source of truth rather than trusting write result.
      const next = await fileAssociationStatus();
      setStatus(next);
      if (!selectedFormatsVerified(next, selected)) {
        setError(
          "macOS did not approve every selected content type. Confirm each system prompt, then try remaining formats.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const verified = selectedFormatsVerified(status, selected);

  return (
    <section className="space-y-3 border-b border-line pb-4">
      <h3 className="font-sans text-sm font-semibold text-paper">macOS file associations</h3>
      <p className="text-xs text-muted-2">
        Choose which supported formats ViewRight should open by default. Nothing changes until you
        press the button below. macOS may ask once for each changed content type.
      </p>
      <label className="flex items-center gap-2 font-mono text-xs text-paper">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={(event) => setSelected(event.target.checked ? [...supportedFormatIds] : [])}
          data-testid="mac-association-select-all"
        />
        <span>All supported formats ({extensionCount} extensions)</span>
      </label>
      <div
        className="space-y-1 rounded border border-line bg-ink/40 p-2"
        data-testid="mac-association-formats"
      >
        {SUPPORTED_ASSOCIATION_FORMATS.map((format) => {
          const current = formatStatus(status, format.id);
          const checked = selected.includes(format.id);
          return (
            <label
              key={format.id}
              className="block rounded px-1 py-1 font-mono text-[11px] text-muted-2 hover:bg-line/20"
            >
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) =>
                    setSelected(toggleFormatSelection(selected, format.id, event.target.checked))
                  }
                  data-testid={`mac-association-format-${format.id}`}
                />
                <span className="font-semibold text-paper">{format.label}</span>
                {current && (
                  <span className={current.allSet ? "text-copper-hi" : "text-red-300"}>
                    {current.allSet ? "verified" : "not ViewRight default"}
                  </span>
                )}
              </span>
              <span className="ml-6 break-words text-muted-2">
                {formatExtensionPreview(format.id)}
              </span>
              {current?.handlers.map((handler) => (
                <span key={handler.uti} className="ml-6 block text-[10px] text-muted-2">
                  {describeHandler(handler)}
                </span>
              ))}
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
        <button
          type="button"
          onClick={() => void apply()}
          disabled={busy || selected.length === 0}
          className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30 disabled:opacity-50"
          data-testid="mac-make-default-selected"
        >
          {busy
            ? "Applying..."
            : allSelected
              ? "Make ViewRight Default for All Supported Formats"
              : "Make ViewRight Default for Selected Formats"}
        </button>
        {status && (
          <span
            className={verified ? "text-copper-hi" : "text-red-300"}
            data-testid="mac-association-result"
          >
            {verified ? "Selected formats verified" : "Selected formats are not all verified"}
          </span>
        )}
      </div>
      {error && <p className="font-mono text-xs text-red-300">{error}</p>}
    </section>
  );
}
