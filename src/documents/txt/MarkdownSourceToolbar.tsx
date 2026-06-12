import { TBtn, Sep, Group, Dropdown, Item } from "../toolbarPrimitives";

const HEADINGS = [
  { label: "Paragraph", level: 0 },
  { label: "Heading 1", level: 1 },
  { label: "Heading 2", level: 2 },
  { label: "Heading 3", level: 3 },
  { label: "Heading 4", level: 4 },
  { label: "Heading 5", level: 5 },
  { label: "Heading 6", level: 6 },
];

const TABLE = "| Column | Column |\n| --- | --- |\n| Cell | Cell |\n";

export function MarkdownSourceToolbar({
  setHeading,
  wrapInline,
  linePrefix,
  openLink,
  insertBlock,
}: {
  setHeading: (level: number) => void;
  wrapInline: (before: string, after: string) => void;
  linePrefix: (prefix: string) => void;
  openLink: (prefix: "[" | "![") => void;
  insertBlock: (block: string, caretOffset?: number) => void;
}) {
  return (
    <div className="no-print vr-chrome flex min-h-11 flex-shrink-0 flex-wrap items-center gap-1 border-b border-line bg-panel px-2 py-1 font-mono text-[11px] text-muted">
      <Dropdown label="Heading" title="Paragraph style" minWidth={92} panelWidth={130}>
        {(close) =>
          HEADINGS.map((h) => (
            <Item
              key={h.level}
              onRun={() => {
                setHeading(h.level);
                close();
              }}
            >
              {h.label}
            </Item>
          ))
        }
      </Dropdown>
      <Sep />
      <Group>
        <TBtn label="B" title="Bold (Ctrl+B)" bold onRun={() => wrapInline("**", "**")} />
        <TBtn label="I" title="Italic (Ctrl+I)" italic onRun={() => wrapInline("*", "*")} />
        <TBtn label="S" title="Strikethrough" strike onRun={() => wrapInline("~~", "~~")} />
        <TBtn label="<" title="Inline code" width={32} onRun={() => wrapInline("`", "`")} />
      </Group>
      <Sep />
      <Group>
        <TBtn label="•" title="Bulleted list" onRun={() => linePrefix("- ")} />
        <TBtn label="1." title="Numbered list" onRun={() => linePrefix("1. ")} />
        <TBtn label="☑" title="Task list" onRun={() => linePrefix("- [ ] ")} />
        <TBtn label="❝" title="Blockquote" onRun={() => linePrefix("> ")} />
      </Group>
      <Sep />
      <Group>
        <TBtn label="link" title="Link (Ctrl+K)" width={40} onRun={() => openLink("[")} />
        <TBtn label="img" title="Image" width={36} onRun={() => openLink("![")} />
      </Group>
      <Sep />
      <Group>
        <TBtn label="▦" title="Table" onRun={() => insertBlock(TABLE, TABLE.length)} />
        <TBtn label="―" title="Horizontal rule" onRun={() => insertBlock("---\n")} />
        <TBtn label="{ }" title="Code block" width={32} onRun={() => insertBlock("```\n\n```\n", 4)} />
      </Group>
    </div>
  );
}
