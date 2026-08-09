// Small icons used across the sidebar shell (collapsed rail + expanded header/footer).
// Now backed by Phosphor React icons (see docs/agent-rules.md chrome modernization) instead of
// hand-rolled inline SVG — kept as named wrapper exports so call sites (SidebarExpandedPanel,
// SidebarCollapsedRail, SidebarRow) don't need to change.
import { Clock } from "@phosphor-icons/react/dist/icons/Clock";
import { Plus } from "@phosphor-icons/react/dist/icons/Plus";
import { SidebarSimple } from "@phosphor-icons/react/dist/icons/SidebarSimple";
import { Star } from "@phosphor-icons/react/dist/icons/Star";

export function ClockIcon() {
  return <Clock size={14} weight="regular" />;
}

export function PlusIcon() {
  return <Plus size={14} weight="regular" />;
}

// Standard "toggle sidebar" glyph — used for both open and collapse.
export function PanelIcon() {
  return <SidebarSimple size={14} weight="regular" />;
}

export function StarIcon({ filled }: { filled: boolean }) {
  return <Star size={13} weight={filled ? "fill" : "regular"} aria-hidden="true" />;
}
