import type { DocFormat } from "./types";

// Format badge — a solid colored file chip with the type stacked VERTICALLY, so it stays legible
// at small sizes (4 horizontal letters at 18px are unreadable). HTML uses a deliberate 2x2 stack.
// Colors are distinct per format and dark enough for white badge text at small task/sidebar sizes.
const STYLE: Record<DocFormat, { label: string; color: string }> = {
  pdf: { label: "PDF", color: "#B83A2F" },
  md: { label: "MD", color: "#2F7D45" },
  mdx: { label: "MDX", color: "#7A5CAE" },
  html: { label: "HTML", color: "#B45424" },
  docx: { label: "DOC", color: "#1F5FAE" },
  image: { label: "IMG", color: "#8A3B8E" },
  web: { label: "WEB", color: "#0F737A" },
  txt: { label: "TXT", color: "#68707A" },
  unknown: { label: "?", color: "#68707A" },
};

export function FileTypeIcon({ format, size = 18 }: { format: DocFormat; size?: number }) {
  const s = STYLE[format] ?? STYLE.txt;
  const letters = s.label.split("");
  const w = size;
  const h = Math.round(size * 1.3); // a touch taller than wide — reads as a file/spine
  if (format === "html") {
    const fontSize = Math.max(5, Math.min(size * 0.42, 8));
    return (
      <span
        aria-label="HTML file"
        role="img"
        style={{
          display: "inline-grid",
          gridTemplateColumns: "1fr 1fr",
          alignItems: "center",
          justifyItems: "center",
          width: w,
          height: h,
          background: s.color,
          borderRadius: Math.max(2, size * 0.16),
          color: "#fff",
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          fontWeight: 800,
          lineHeight: 1,
          letterSpacing: 0,
          userSelect: "none",
          flexShrink: 0,
          padding: Math.max(1, Math.round(size * 0.12)),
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
