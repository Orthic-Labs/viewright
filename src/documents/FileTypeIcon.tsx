import type { DocFormat } from "./types";

// Format badge — a solid colored file chip with the type stacked VERTICALLY, so it stays legible
// at small sizes (4 horizontal letters at 18px are unreadable). Labels capped at 3 chars.
// Colors are distinct per format: docx blue (Word convention, darkened), md green (Markdown has no
// canonical color — green keeps it clearly apart from docx-blue), txt grey, pdf red, html orange.
const STYLE: Record<DocFormat, { label: string; color: string }> = {
  pdf: { label: "PDF", color: "#D64B3F" },
  md: { label: "MD", color: "#3E9E57" },
  mdx: { label: "MDX", color: "#8A6FBF" },
  html: { label: "HTM", color: "#E0793B" },
  docx: { label: "DOC", color: "#1F5FAE" },
  image: { label: "IMG", color: "#A446A8" },
  web: { label: "WEB", color: "#168C94" },
  txt: { label: "TXT", color: "#8C93A0" },
};

export function FileTypeIcon({ format, size = 18 }: { format: DocFormat; size?: number }) {
  const s = STYLE[format] ?? STYLE.txt;
  const letters = s.label.split("");
  const w = size;
  const h = Math.round(size * 1.3); // a touch taller than wide — reads as a file/spine
  // Fit the stacked letters to the chip height, but never so big they crowd the width.
  const fontSize = Math.max(5, Math.min(((h - 3) / letters.length) * 0.86, w * 0.66));
  return (
    <span
      aria-label={`${s.label} file`}
      role="img"
      style={{
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        width: w,
        height: h,
        background: s.color,
        borderRadius: Math.max(2, size * 0.16),
        color: "#fff",
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontWeight: 700,
        lineHeight: 1.02,
        letterSpacing: "0.02em",
        userSelect: "none",
        flexShrink: 0,
      }}
    >
      {letters.map((c, i) => (
        <span key={i} style={{ fontSize }}>
          {c}
        </span>
      ))}
    </span>
  );
}
