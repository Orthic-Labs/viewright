type BadgeTone = "blue" | "green" | "orange";

const tones: Record<BadgeTone, { background: string; color: string; border: string }> = {
  blue: { background: "#e7f0ff", color: "#174ea6", border: "#9ec3ff" },
  green: { background: "#e9f7ed", color: "#166534", border: "#9bd7aa" },
  orange: { background: "#fff1df", color: "#92400e", border: "#f2c27b" },
};

export function SignalBadge({ label, tone = "blue" }: { label: string; tone?: BadgeTone }) {
  const palette = tones[tone] ?? tones.blue;
  return (
    <span
      style={{
        ...palette,
        border: `1px solid ${palette.border}`,
        borderRadius: "999px",
        display: "inline-block",
        fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
        fontSize: "0.78em",
        fontWeight: 700,
        margin: "0 0.2rem",
        padding: "0.08rem 0.45rem",
        verticalAlign: "0.08em",
      }}
    >
      {label}
    </span>
  );
}

export default function ImportedCard({ title, children }: { title: string; children?: unknown }) {
  return (
    <section
      style={{
        border: "1px solid rgba(37, 33, 29, 0.18)",
        borderRadius: "8px",
        margin: "1rem 0",
        padding: "1rem",
      }}
    >
      <strong style={{ display: "block", marginBottom: "0.35rem" }}>{title}</strong>
      <div>{children}</div>
    </section>
  );
}
