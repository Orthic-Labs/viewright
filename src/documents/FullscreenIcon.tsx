/** Fullscreen enter/exit glyph — shared by the HTML, Markdown, and MDX source-drawer toggles. */
export function FullscreenIcon({ restore }: { restore: boolean }) {
  return restore ? (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5">
      <path d="M6.5 2.5v4h-4M9.5 13.5v-4h4M2.5 6.5 6.5 2.5M13.5 9.5l-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5">
      <path d="M6.5 2.5h-4v4M9.5 13.5h4v-4M2.5 2.5l4 4M13.5 13.5l-4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
