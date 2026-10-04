import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { BookOpen } from "@phosphor-icons/react/dist/icons/BookOpen";
import { PencilSimple } from "@phosphor-icons/react/dist/icons/PencilSimple";
import { capabilitiesFor } from "../../documents/capabilities";
import { type DocFormat, isUntitled, type ReadEditMode } from "../../documents/types";

/** Formats whose Edit mode adds tools (format bar, Markup, image editing). Plain text is always
 *  editable and has no switch. */
const READ_EDIT_FORMATS = new Set<DocFormat>(["md", "mdx", "html", "docx", "pdf", "image"]);
export function hasReadEditMode(format: DocFormat): boolean {
  return READ_EDIT_FORMATS.has(format);
}

/** The effective mode for a document: formats without a switch are editable when the format is
 *  (plain text), new untitled documents start in Edit, everything else opens in Read. */
export function effectiveReadEdit(
  doc: { path: string; format: DocFormat },
  chosen: ReadEditMode | undefined,
): ReadEditMode {
  if (!hasReadEditMode(doc.format)) return capabilitiesFor(doc.format).canEdit ? "edit" : "read";
  return chosen ?? (isUntitled(doc.path) ? "edit" : "read");
}

// Wave 2 Read | Edit segmented control — one 38px capsule in the title-bar centre with a sliding
// thumb under the active segment. PDF's edit segment is labelled "Markup" (its editing surface is
// annotation/markup tools). Rendered only for formats whose capabilities include canEdit; the mode
// itself is ephemeral per document ("read" on every open) and lives in App.tsx.
export function ReadEditControl({
  mode,
  format,
  onChange,
}: {
  mode: ReadEditMode;
  format: DocFormat;
  onChange: (mode: ReadEditMode) => void;
}) {
  const editLabel = format === "pdf" ? "Markup" : "Edit";
  const readRef = useRef<HTMLButtonElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  // Measure the active segment for the sliding thumb. Re-runs on mode + label changes (PDF's
  // "Markup" is wider than "Edit"); both segments keep stable widths for a given doc.
  // biome-ignore lint/correctness/useExhaustiveDependencies: editLabel changes segment width, so the thumb must re-measure.
  useEffect(() => {
    const el = mode === "read" ? readRef.current : editRef.current;
    if (!el) return;
    setThumb({ left: el.offsetLeft, width: el.offsetWidth });
  }, [mode, editLabel]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let next: ReadEditMode | null = null;
    if (e.key === "ArrowLeft" || e.key === "Home") next = "read";
    else if (e.key === "ArrowRight" || e.key === "End") next = "edit";
    if (!next) return;
    e.preventDefault();
    onChange(next);
    (next === "read" ? readRef : editRef).current?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Document mode"
      onKeyDown={onKeyDown}
      className="vr-capsule relative h-[38px] select-none p-1 font-sans text-[12px]"
    >
      <span
        aria-hidden
        className="absolute inset-y-1 rounded-full bg-copper/[0.14] transition-[left,width] duration-150"
        style={{ left: thumb?.left ?? 4, width: thumb?.width ?? 0 }}
      />
      <button
        ref={readRef}
        type="button"
        role="tab"
        aria-selected={mode === "read"}
        tabIndex={mode === "read" ? 0 : -1}
        title="Read — view the document"
        onClick={() => onChange("read")}
        className={`vr-press vr-focus relative z-10 flex h-full items-center gap-1.5 rounded-full px-3 ${
          mode === "read" ? "text-copper-hi" : "text-muted-2 hover:text-paper"
        }`}
      >
        <BookOpen size={14} weight="regular" aria-hidden />
        Read
      </button>
      <button
        ref={editRef}
        type="button"
        role="tab"
        aria-selected={mode === "edit"}
        tabIndex={mode === "edit" ? 0 : -1}
        title={
          format === "pdf" ? "Markup — annotate and edit the PDF" : "Edit — modify the document"
        }
        onClick={() => onChange("edit")}
        className={`vr-press vr-focus relative z-10 flex h-full items-center gap-1.5 rounded-full px-3 ${
          mode === "edit" ? "text-copper-hi" : "text-muted-2 hover:text-paper"
        }`}
      >
        <PencilSimple size={14} weight="regular" aria-hidden />
        {editLabel}
      </button>
    </div>
  );
}
