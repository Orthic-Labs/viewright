const TAB_FUSE_PATH = "M12 0V12H0A12 12 0 0 0 12 0Z";

type SidebarTabFuseCurvesProps = {
  size: 9 | 12;
};

/**
 * Owns the antialiased reader-surface curves that bridge an active tab into the reader.
 * Keeping curves as active-row children makes their paint lifecycle follow selection.
 */
export function SidebarTabFuseCurves({ size }: SidebarTabFuseCurvesProps) {
  const curves = [
    { edge: "top", position: { top: -size }, transform: undefined },
    { edge: "bottom", position: { bottom: -size }, transform: "scaleY(-1)" },
  ] as const;

  return (
    <>
      {curves.map(({ edge, position, transform }) => (
        <svg
          key={edge}
          data-vr-tab-fuse-curve={edge}
          aria-hidden="true"
          focusable="false"
          width={size}
          height={size}
          viewBox="0 0 12 12"
          preserveAspectRatio="none"
          className="pointer-events-none absolute right-0"
          style={{ ...position, transform, fill: "var(--reader-surface)" }}
        >
          <path d={TAB_FUSE_PATH} />
        </svg>
      ))}
    </>
  );
}
