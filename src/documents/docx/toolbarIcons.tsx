// App-style line icons for the DOCX toolbar — 16px, currentColor stroke, no fill, so they inherit
// the button's muted/copper color. Replaces Unicode glyph labels (several of which — ⤙ ⤚ ⇥ ⇤ —
// don't render in the mono font and showed as blank boxes).
import type { ReactNode } from "react";

const S = ({ children, fill = false }: { children: ReactNode; fill?: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

export const IconUndo = () => (
  <S><path d="M3 8h7a3 3 0 1 1 0 6H6" /><path d="M6 5 3 8l3 3" /></S>
);
export const IconRedo = () => (
  <S><path d="M13 8H6a3 3 0 1 0 0 6h4" /><path d="M10 5l3 3-3 3" /></S>
);

export const IconAlignLeft = () => (
  <S><path d="M2.5 4h11M2.5 7h7M2.5 10h11M2.5 13h7" /></S>
);
export const IconAlignCenter = () => (
  <S><path d="M2.5 4h11M4.5 7h7M2.5 10h11M4.5 13h7" /></S>
);
export const IconAlignRight = () => (
  <S><path d="M2.5 4h11M6.5 7h7M2.5 10h11M6.5 13h7" /></S>
);
export const IconAlignJustify = () => (
  <S><path d="M2.5 4h11M2.5 7h11M2.5 10h11M2.5 13h11" /></S>
);

export const IconBullet = () => (
  <S><circle cx="3" cy="5" r="1" fill="currentColor" stroke="none" /><circle cx="3" cy="11" r="1" fill="currentColor" stroke="none" /><path d="M6.5 5h7M6.5 11h7" /></S>
);
export const IconNumbered = () => (
  <S><path d="M6.5 5h7M6.5 11h7" /><path d="M2 3.6v2.8M1.4 3.8 2 3.4M1.4 12.6h1.4l-1.4 1.6h1.4" /></S>
);
export const IconIndent = () => (
  <S><path d="M2.5 4h11M7 7h6.5M7 10h6.5M2.5 13h11" /><path d="m2.5 7 2 1.5-2 1.5z" fill="currentColor" stroke="none" /></S>
);
export const IconOutdent = () => (
  <S><path d="M2.5 4h11M7 7h6.5M7 10h6.5M2.5 13h11" /><path d="m4.5 7-2 1.5 2 1.5z" fill="currentColor" stroke="none" /></S>
);

export const IconHighlight = () => (
  <S><path d="M9.5 3.5 12.5 6.5 7 12H4v-3z" /><path d="M3 14h10" /></S>
);
export const IconImage = () => (
  <S><rect x="2.5" y="3.5" width="11" height="9" rx="1" /><circle cx="6" cy="6.5" r="1" /><path d="m4 11 3-2.5 2.5 2 2-1.5 2 2" /></S>
);
export const IconLink = () => (
  <S><path d="M6.5 9.5 9.5 6.5" /><path d="M7 4.5 8.5 3a2.5 2.5 0 0 1 3.5 3.5L10.5 8" /><path d="M9 11.5 7.5 13A2.5 2.5 0 0 1 4 9.5L5.5 8" /></S>
);
export const IconTable = () => (
  <S><rect x="2.5" y="3.5" width="11" height="9" rx="1" /><path d="M2.5 6.5h11M2.5 9.5h11M6 3.5v9M10 3.5v9" /></S>
);

// Outline / document navigation (matches the PDF "outline" toggle intent).
export const IconOutline = () => (
  <S><path d="M3 4h2M3 8h2M3 12h2" /><path d="M7 4h6.5M7 8h6.5M7 12h6.5" /></S>
);
