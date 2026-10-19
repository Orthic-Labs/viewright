import type { ReactNode } from "react";
import { useSegmentedControl, useToggle } from "@rightkit/react-shell/headless";

export function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="mb-4">
      <div className="mb-2 font-sans text-chrome-xs font-semibold uppercase tracking-[0.2em] text-muted-2">
        {title}
      </div>
      {hint && <div className="mb-2 -mt-1 text-xs text-muted-2">{hint}</div>}
      {children}
    </div>
  );
}

export function Segmented({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: string; label: string; ariaLabel?: string }>;
  value: string;
  onChange: (v: string) => void;
}) {
  const { groupProps, getOptionProps } = useSegmentedControl<string>({
    value,
    options: options.map((o) => ({ value: o.id })),
    onChange,
    mode: "toggle",
  });
  return (
    <div className="inline-flex items-center rounded-md border border-line p-0.5" {...groupProps}>
      {options.map((o) => (
        <button
          type="button"
          key={o.id}
          aria-label={o.ariaLabel}
          {...getOptionProps(o.id)}
          className={`vr-press vr-focus min-h-7 rounded px-3 py-1 font-sans text-xs ${
            value === o.id
              ? "bg-panel-2 text-paper ring-1 ring-copper/60"
              : "text-muted hover:text-paper"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  const toggleProps = useToggle({ checked, onChange, label });
  return (
    <button
      type="button"
      {...toggleProps}
      className={`vr-press vr-focus relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
        checked ? "border-copper bg-copper" : "border-line bg-ink/40"
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={typeof children === "string" ? children : undefined}
      className={`rounded-full border px-3 py-1 text-xs transition-colors ${active ? "border-copper text-paper" : "border-line text-muted hover:border-muted-2 hover:text-paper"}`}
    >
      {children}
    </button>
  );
}
