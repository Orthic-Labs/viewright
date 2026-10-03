import type { DocFormat } from "./types";

// Format badge — a small rounded tile tinted with the format colour, the extension label set in
// the same colour (Wave 1 redesign; the old solid colour block is gone). Four-character labels
// keep the deliberate 2x2 stack. The STYLE colours are locked per format — they also drive the
// generated OS document icons (scripts/check-filetype-icons.mjs verifies this map stays aligned).
const STYLE: Record<DocFormat, { label: string; color: string }> = {
  pdf: { label: "PDF", color: "#B83A2F" },
  md: { label: "MD", color: "#2F7D45" },
  mdx: { label: "MDX", color: "#7A5CAE" },
  html: { label: "HTML", color: "#B45424" },
  docx: { label: "DOCX", color: "#1F5FAE" },
  image: { label: "IMG", color: "#8A3B8E" },
  web: { label: "WEB", color: "#0F737A" },
  txt: { label: "TXT", color: "#68707A" },
  unknown: { label: "?", color: "#68707A" },
};

const EXTENSION_LABEL_ALIASES: Record<string, string> = {
  jpeg: "JPG",
  markdown: "MD",
  text: "TXT",
};

const EXTENSIONLESS_LABELS: Record<string, string> = {
  dockerfile: "DOCK",
  makefile: "MAKE",
};

const DOTFILE_LABELS: Record<string, string> = {
  ".env": "ENV",
  ".npmrc": "NPM",
  ".gitignore": "GIT",
  ".gitattributes": "GIT",
  ".editorconfig": "EDIT",
};

function badgeLabelFor(format: DocFormat, path?: string): string {
  if (!path || format === "web" || path.startsWith("untitled:"))
    return STYLE[format]?.label ?? STYLE.txt.label;
  const name = path.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const dotfile = DOTFILE_LABELS[name];
  if (dotfile) return dotfile;
  const extensionless = EXTENSIONLESS_LABELS[name];
  if (extensionless) return extensionless;
  const ext = name.includes(".") ? (name.split(".").pop() ?? "") : "";
  if (!ext) return STYLE[format]?.label ?? STYLE.txt.label;
  return (EXTENSION_LABEL_ALIASES[ext] ?? ext.toUpperCase()).slice(0, 4);
}

export function FileTypeIcon({
  format,
  path,
  size = 18,
}: {
  format: DocFormat;
  path?: string;
  size?: number;
}) {
  const s = STYLE[format] ?? STYLE.txt;
  const label = badgeLabelFor(format, path);
  const letters = label.split("");
  const w = size;
  const h = size + 1; // a hair taller than wide — reads as a file tile
  // Tinted tile: ~24% of the format colour over the panel, a hairline format-colour ring, and the
  // label mixed toward --paper so it stays readable on the (always dark) chrome surface in both
  // light and dark document themes. Spline Sans Mono is the accent face (see font rules).
  const tile = {
    width: w,
    height: h,
    background: `color-mix(in srgb, ${s.color} 24%, var(--panel))`,
    boxShadow: `inset 0 0 0 0.5px color-mix(in srgb, ${s.color} 36%, transparent)`,
    borderRadius: 5.5,
    color: `color-mix(in srgb, ${s.color} 52%, var(--paper))`,
    fontFamily: '"Spline Sans Mono", ui-monospace, monospace',
    fontWeight: 700,
    lineHeight: 1,
    letterSpacing: "0.02em",
    userSelect: "none",
    flexShrink: 0,
  } as const;
  if (letters.length === 4) {
    return (
      <span
        aria-label={`${label} file`}
        role="img"
        style={{
          ...tile,
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          alignItems: "center",
          justifyItems: "center",
          fontSize: Math.max(5.5, size * 0.31),
          padding: 2,
        }}
      >
        {letters.map((c, i) => (
          <span key={i}>{c}</span>
        ))}
      </span>
    );
  }
  return (
    <span
      aria-label={`${label} file`}
      role="img"
      style={{
        ...tile,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.max(6.5, size * 0.38),
      }}
    >
      {label}
    </span>
  );
}
