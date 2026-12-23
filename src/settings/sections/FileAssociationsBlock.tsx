import { hostAppName } from "@rightkit/document-core/host";
import type {
  FileAssociationFormatStatus,
  MarkdownUtiHandlerStatus,
} from "@rightkit/document-core/state/tauriBridge";
import {
  SUPPORTED_ASSOCIATION_FORMAT_IDS,
  formatExtensionPreview,
  formatOwnershipState,
  formatStatus,
  useFileAssociationsModel,
  type AssociationFormatId,
} from "@rightkit/document-workspace";

const FORMAT_LABELS: Record<AssociationFormatId, string> = {
  md: "Markdown",
  mdx: "MDX",
  txt: "Plain text & code",
  pdf: "PDF",
  html: "HTML",
  docx: "DOCX",
  image: "Images",
};

export const SUPPORTED_ASSOCIATION_FORMATS = SUPPORTED_ASSOCIATION_FORMAT_IDS.map((id) => ({
  id,
  label: FORMAT_LABELS[id],
}));

/** One UTI row: identifier → current preferred handler (verified from LaunchServices). */
export function describeHandler(handler: MarkdownUtiHandlerStatus): string {
  const target = handler.hostIsPreferred
    ? hostAppName()
    : (handler.preferredHandler ?? "no handler");
  return `${handler.uti} → ${target}`;
}

export function formatOwnership(status: FileAssociationFormatStatus): string {
  const ownership = formatOwnershipState(status);
  if (ownership.kind === "host") return hostAppName();
  if (ownership.kind === "partial") {
    return `${ownership.preferred}/${ownership.total} ${hostAppName()}`;
  }
  return "Other app";
}

export function FileAssociationsBlock() {
  const {
    mac,
    available,
    status,
    selected,
    busy,
    error,
    windowsSettingsOpened,
    allSelected,
    extensionCounts,
    extensionCount,
    verified,
    selectAll,
    toggleFormat,
    apply,
    openWindowsSettings,
  } = useFileAssociationsModel();

  if (!available) return null;

  const notice = windowsSettingsOpened
    ? `Windows Settings opened. Choose ${hostAppName()} for the file types you want it to open.`
    : "";
  const errorText =
    error === null
      ? ""
      : error.kind === "notApproved"
        ? "macOS did not approve every selected content type. Confirm each system prompt, then try remaining formats."
        : error.message;

  return (
    <section className="space-y-4">
      <h3 className="font-sans text-sm font-semibold text-paper">Open by default</h3>
      <p className="text-xs text-muted-2">
        {mac
          ? `Choose which supported formats ${hostAppName()} should open by default. Nothing changes until you apply your selection. macOS may ask once for each changed content type.`
          : `${hostAppName()} is registered for every supported format. Windows protects default-app choices, so review current ownership here, then confirm changes in Windows Settings.`}
      </p>
      {mac ? (
        <label className="flex items-center gap-2 text-sm text-paper">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(event) => selectAll(event.target.checked)}
            data-testid="file-association-select-all"
          />
          <span>Select all formats</span>
          <span className="ml-auto text-xs text-muted-2">{extensionCount} file types</span>
        </label>
      ) : (
        <div className="flex items-center justify-between rounded-md bg-panel/50 px-3 py-2 text-xs text-muted-2">
          <span>Supported by {hostAppName()}</span>
          <span>{extensionCount} file types</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {mac ? (
          <button
            type="button"
            onClick={() => void apply()}
            disabled={busy || selected.length === 0}
            className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30 disabled:opacity-50"
            data-testid="file-association-apply"
          >
            {busy
              ? "Applying..."
              : allSelected
                ? `Make ${hostAppName()} default`
                : "Apply selected defaults"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void openWindowsSettings()}
            disabled={busy}
            className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30 disabled:opacity-50"
            data-testid="file-association-open-windows"
          >
            {busy ? "Opening..." : "Open Windows Default Apps"}
          </button>
        )}
        {mac && verified && (
          <span className="text-copper-hi" data-testid="file-association-result">
            {hostAppName()} opens every selected format
          </span>
        )}
      </div>
      {notice && <p className="text-xs text-muted-2">{notice}</p>}
      {errorText && <p className="font-mono text-xs text-red-300">{errorText}</p>}
      <div
        className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-ink/30"
        data-testid="file-association-formats"
      >
        {SUPPORTED_ASSOCIATION_FORMATS.map((format) => {
          const current = formatStatus(status, format.id);
          const checked = selected.includes(format.id);
          return (
            <div
              key={format.id}
              className={`flex items-center gap-3 px-3 py-2.5 ${mac ? "hover:bg-line/15" : ""}`}
            >
              {mac ? (
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => toggleFormat(format.id, event.target.checked)}
                  aria-label={`Set ${format.label} defaults`}
                  data-testid={`file-association-format-${format.id}`}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${current?.allSet ? "bg-copper-hi" : "bg-muted-2/50"}`}
                />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-paper">{format.label}</span>
                <span className="block text-chrome-xs text-muted-2">
                  {extensionCounts.get(format.id)} file{" "}
                  {extensionCounts.get(format.id) === 1 ? "type" : "types"}
                </span>
              </span>
              {current && (
                <span className={`text-xs ${current.allSet ? "text-copper-hi" : "text-muted-2"}`}>
                  {formatOwnership(current)}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <details className="rounded border border-line px-3 py-2 text-xs text-muted-2">
        <summary className="cursor-pointer select-none text-paper">Technical details</summary>
        <div className="mt-3 space-y-3 font-mono text-chrome-xs leading-relaxed">
          {SUPPORTED_ASSOCIATION_FORMATS.map((format) => {
            const current = formatStatus(status, format.id);
            return (
              <div key={format.id}>
                <div className="font-semibold text-paper">{format.label}</div>
                <div className="break-words">{formatExtensionPreview(format.id)}</div>
                {current?.handlers.map((handler) => (
                  <div key={handler.uti}>{describeHandler(handler)}</div>
                ))}
              </div>
            );
          })}
        </div>
      </details>
    </section>
  );
}
