import { FileIcon } from "react-file-icon";
import type { DocFormat } from "./types";

// Per-format styling for the file badge. Page stays near-white (reads on light + dark),
// the label band + glyph carry the tint — the classic file-explorer look.
const STYLE: Record<DocFormat, { ext: string; color: string }> = {
  pdf: { ext: "pdf", color: "#D64B3F" },
  md: { ext: "md", color: "#4C8CBF" },
  mdx: { ext: "mdx", color: "#8A6FBF" },
  html: { ext: "html", color: "#E0793B" },
  docx: { ext: "docx", color: "#2B7BD6" },
  txt: { ext: "txt", color: "#8C93A0" },
};

/** Standard file-type badge via react-file-icon (legible label, folded corner). */
export function FileTypeIcon({ format, size = 18 }: { format: DocFormat; size?: number }) {
  const s = STYLE[format] ?? STYLE.txt;
  return (
    <span style={{ display: "inline-block", width: size }}>
      <FileIcon
        extension={s.ext}
        color="#F2EFE9"
        labelColor={s.color}
        labelTextColor="#FFFFFF"
        glyphColor={s.color}
        foldColor={s.color}
        labelUppercase
        radius={2}
      />
    </span>
  );
}
