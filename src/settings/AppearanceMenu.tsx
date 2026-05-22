import { useSettings } from "./settings";
import { THEMES, themeById } from "./themes";
import { BUNDLED_FONTS } from "./fonts";

/** Compact appearance popover (theme + font), Claude/VS-Code style. "More…" opens the full panel. */
export function AppearanceMenu({ onClose, onMore }: { onClose: () => void; onMore: () => void }) {
  const { settings, update } = useSettings();

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div className="absolute bottom-12 left-2 z-40 w-60 rounded-lg border border-line bg-panel-2 p-3 shadow-2xl">
        <Label>Theme</Label>
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Dot active={settings.themeId === "auto"} onClick={() => update({ themeId: "auto" })} auto title="Auto" />
          {THEMES.map((t) => (
            <Dot
              key={t.id}
              active={settings.themeId === t.id}
              onClick={() => update({ themeId: t.id })}
              color={t.tokens.primary}
              bg={t.tokens.ink}
              title={t.name}
            />
          ))}
        </div>

        <Label>Font</Label>
        <div className="mb-3 flex flex-wrap gap-1">
          {BUNDLED_FONTS.map((f) => (
            <button
              key={f.id}
              onClick={() => update({ fontFamily: f.id })}
              title={f.name}
              style={{ fontFamily: f.stack }}
              className={`rounded border px-2 py-0.5 text-xs ${
                settings.fontFamily === f.id ? "border-copper text-copper-hi" : "border-line text-muted hover:text-paper"
              }`}
            >
              {f.name.split(" ")[0]}
            </button>
          ))}
        </div>

        <button
          onClick={() => {
            onMore();
            onClose();
          }}
          className="w-full rounded border border-line px-2 py-1 text-center font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          More settings…
        </button>
      </div>
    </>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">{children}</div>;
}

function Dot({
  active,
  auto,
  color,
  bg,
  title,
  onClick,
}: {
  active: boolean;
  auto?: boolean;
  color?: string;
  bg?: string;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`h-6 w-6 rounded-full border-2 ${active ? "border-copper" : "border-transparent"}`}
      style={{
        background: auto ? "linear-gradient(90deg,#0F0F0E 50%,#FAF8F4 50%)" : bg,
      }}
    >
      {!auto && <span className="mx-auto block h-2.5 w-2.5 rounded-full" style={{ background: color }} />}
    </button>
  );
}
