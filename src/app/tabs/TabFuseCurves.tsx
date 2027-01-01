/**
 * Concave bottom-corner curves that fuse the ACTIVE titlebar tab into the reader
 * surface — the horizontal-strip counterpart of @rightkit/react-shell FuseCurves
 * (which bridges an active sidebar ROW's right edge). The strip fuses at both
 * bottom corners instead: left piece = the same square-minus-quarter-disc path
 * verbatim; right piece = the same path mirrored with scaleX(-1). Kept as SVG
 * (not the mockup's radial-gradient pseudo-elements) because SVG antialiases the
 * arc edge identically to the sidebar fuse and never depends on the tab's
 * ::before/::after slots (the inactive-tab separator already uses ::before).
 * The arc is also stroked so the tab's 1px outline runs on round the corner. Each piece reaches 1px
 * into the tab, over its straight side line, which would otherwise run on down beside the arc.
 * `left={false}` drops the left curve for the first tab while the sidebar is open.
 */
const TAB_FUSE_PATH = "M11.5 0H12V12H0V11.5A11.5 11.5 0 0 0 11.5 0Z";
const TAB_FUSE_EDGE = "M0 11.5A11.5 11.5 0 0 0 11.5 0";

export function TabFuseCurves({ size = 12, left = true }: { size?: number; left?: boolean }) {
  return (
    <>
      {left && (
        <svg
          data-vr-tab-fuse-curve="left"
          aria-hidden="true"
          focusable="false"
          width={size}
          height={size}
          viewBox="0 0 12 12"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0"
          style={{ left: 1 - size, fill: "var(--tab-tint)" }}
        >
          <path d={TAB_FUSE_PATH} stroke="none" />
          <path d={TAB_FUSE_EDGE} fill="none" stroke="var(--line)" strokeWidth={1} />
        </svg>
      )}
      <svg
        data-vr-tab-fuse-curve="right"
        aria-hidden="true"
        focusable="false"
        width={size}
        height={size}
        viewBox="0 0 12 12"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0"
        style={{ right: 1 - size, transform: "scaleX(-1)", fill: "var(--tab-tint)" }}
      >
        <path d={TAB_FUSE_PATH} stroke="none" />
        <path d={TAB_FUSE_EDGE} fill="none" stroke="var(--line)" strokeWidth={1} />
      </svg>
    </>
  );
}
