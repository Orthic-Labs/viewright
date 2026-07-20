import type { ReactNode } from "react";
import { themeById } from "./themes";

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
    <div className="mb-5">
      <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">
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
  return (
    <div className="inline-flex items-center rounded-md border border-line p-0.5">
      {options.map((o) => (
        <button
          type="button"
          key={o.id}
          aria-label={o.ariaLabel}
          onClick={() => onChange(o.id)}
          className={`vr-press vr-focus min-h-7 rounded px-3 py-1 font-mono text-xs ${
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
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`vr-press vr-focus relative h-6 w-11 rounded-full border transition-colors ${
        checked ? "border-copper bg-copper" : "border-line bg-ink/40"
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

export function ThemeSwatch({
  themeId,
  auto,
  active,
  onClick,
}: {
  themeId?: string;
  auto?: boolean;
  active: boolean;
  onClick: () => void;
}) {
  const t = themeId ? themeById(themeId).tokens : null;
  const label = auto ? "Auto (system)" : themeById(themeId ?? "dark").name;
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`flex flex-col gap-1.5 rounded-lg border p-2 text-left transition-colors ${active ? "border-copper" : "border-line hover:border-muted-2"}`}
    >
      <div
        className="flex h-10 items-center gap-1 rounded px-2"
        style={{ background: auto ? "linear-gradient(90deg,#121417 50%,#F7F4EE 50%)" : t?.ink }}
      >
        {!auto && (
          <>
            <span className="h-3 w-3 rounded-full" style={{ background: t?.primary }} />
            <span className="h-3 w-3 rounded-full" style={{ background: t?.secondary }} />
            <span className="ml-auto h-2 w-6 rounded" style={{ background: t?.line }} />
          </>
        )}
      </div>
      <span className={`font-mono text-[10px] ${active ? "text-paper" : "text-muted"}`}>
        {label}
      </span>
    </button>
  );
}

export function ColorField({
  label,
  value,
  onChange,
  onReset,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onReset?: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${label} color`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-7 cursor-pointer rounded border border-line bg-transparent"
      />
      <div className="flex flex-col">
        <span className="font-mono text-xs text-paper">{label}</span>
        <span className="font-mono text-[10px] text-muted-2">
          {value}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              aria-label={`Reset ${label}`}
              className="vr-focus ml-2 rounded px-1 underline hover:text-paper"
            >
              reset
            </button>
          )}
        </span>
      </div>
    </div>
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
