import { useMemo } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import { CommandPalette as ShellCommandPalette } from "@rightkit/react-shell/react";
import { useCommandPaletteModel, type PaletteEntry } from "@rightkit/document-workspace";
import { PALETTE_GROUPS, paletteRows } from "./paletteCommands";

/** Ctrl+Shift+P quick-open + command runner. Thin adapter over the shell's CommandPalette. */
export function CommandPalette({ items, onClose }: { items: PaletteEntry[]; onClose: () => void }) {
  const rows = useMemo(() => paletteRows(items), [items]);
  const { commands, rank } = useCommandPaletteModel(rows, PALETTE_GROUPS);

  return (
    <ShellCommandPalette
      commands={commands}
      onClose={onClose}
      rank={rank}
      limit={50}
      paletteWidth={680}
      enterDelayMs={80}
      labels={{
        placeholder: "Go to a file or run a command…",
        inputAriaLabel: "Search files and commands",
        title: "Command palette",
        results: "Results",
        empty: "No matches.",
      }}
      className="vr-pop vr-pop-modal vr-glass-panel max-w-[92vw] overflow-hidden rounded-[28px]"
      slots={{
        field: "h-[62px] gap-3 border-b border-line px-5",
        input: "vr-focus min-w-0 flex-1 bg-transparent font-sans text-[22px] text-paper placeholder:text-muted-2",
        list: "max-h-[min(56vh,520px)] overflow-auto px-2.5 pb-2.5 pt-1.5",
        group: "px-3 pb-1 pt-2.5 font-sans text-chrome-xs font-semibold text-muted-2",
        option:
          "vr-palette-opt vr-focus h-[42px] w-full gap-3 rounded-xl px-3 font-sans text-paper/85 hover:bg-ink/30 [&.is-active]:bg-copper/[0.16] [&.is-active]:text-paper",
        icon: "h-7 w-7 rounded-lg bg-ink/40 text-muted [.is-active_&]:bg-copper/20 [.is-active_&]:text-copper-hi",
        empty: "px-4 py-3 font-sans text-xs text-muted-2",
      }}
      searchIcon={<MagnifyingGlass size={20} weight="regular" aria-hidden="true" className="shrink-0 text-muted" />}
    />
  );
}
