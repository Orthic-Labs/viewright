import type { FileEntry } from "../state/library";

interface Props {
  pinned: FileEntry[];
  recent: FileEntry[];
  activePath: string | null;
  onOpen: (path: string) => void;
  onPin: (entry: FileEntry) => void;
  onOpenDialog: () => void;
}

export function Sidebar({ pinned, recent, activePath, onOpen, onPin, onOpenDialog }: Props) {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex items-center justify-between px-4 py-3">
        <span className="font-mono text-sm tracking-wide text-paper">
          Read<span className="text-copper">.</span>Right
        </span>
        <button
          onClick={onOpenDialog}
          title="Open file"
          className="rounded border border-line px-2 py-0.5 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          +
        </button>
      </div>

      <Section title="Pinned" empty="Pin files to keep them here.">
        {pinned.map((f) => (
          <Row key={f.path} entry={f} active={f.path === activePath} pinned onOpen={onOpen} onPin={onPin} />
        ))}
      </Section>

      <Section title="Recent" empty="No recent files.">
        {recent.map((f) => (
          <Row key={f.path} entry={f} active={f.path === activePath} onOpen={onOpen} onPin={onPin} />
        ))}
      </Section>
    </aside>
  );
}

function Section({ title, empty, children }: { title: string; empty: string; children: React.ReactNode }) {
  const has = Array.isArray(children) && children.length > 0;
  return (
    <div className="mt-2 min-h-0 flex-1 overflow-auto">
      <div className="px-4 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">{title}</div>
      {has ? children : <div className="px-4 py-1 font-mono text-xs text-muted-2">{empty}</div>}
    </div>
  );
}

function Row({
  entry,
  active,
  pinned,
  onOpen,
  onPin,
}: {
  entry: FileEntry;
  active: boolean;
  pinned?: boolean;
  onOpen: (path: string) => void;
  onPin: (entry: FileEntry) => void;
}) {
  return (
    <div
      className={`group flex items-center gap-2 px-4 py-1.5 ${active ? "bg-ink/60 text-copper-hi" : "text-paper/80 hover:bg-ink/40"}`}
    >
      <button onClick={() => onOpen(entry.path)} className="min-w-0 flex-1 truncate text-left font-sans text-sm" title={entry.path}>
        <span className="mr-2 font-mono text-[10px] text-muted-2">{entry.format}</span>
        {entry.displayName}
      </button>
      <button
        onClick={() => onPin(entry)}
        title={pinned ? "Unpin" : "Pin"}
        className={`font-mono text-xs ${pinned ? "text-copper" : "text-muted-2 opacity-0 group-hover:opacity-100"}`}
      >
        {pinned ? "★" : "☆"}
      </button>
    </div>
  );
}
