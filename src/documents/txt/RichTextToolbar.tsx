import { TBtn, Sep, Group, Dropdown, Item } from "../docx/ui";

const HEADINGS = [
  { label: "Paragraph", tag: "<p>" },
  { label: "Heading 1", tag: "<h1>" },
  { label: "Heading 2", tag: "<h2>" },
  { label: "Heading 3", tag: "<h3>" },
  { label: "Heading 4", tag: "<h4>" },
  { label: "Heading 5", tag: "<h5>" },
  { label: "Heading 6", tag: "<h6>" },
];

const TABLE_HTML =
  "<table><thead><tr><th>Column</th><th>Column</th></tr></thead><tbody><tr><td>Cell</td><td>Cell</td></tr></tbody></table><p><br></p>";

export function RichTextToolbar({
  exec,
  block,
  openLink,
  clearFormatting,
}: {
  exec: (cmd: string, val?: string) => () => void;
  block: (tag: string) => () => void;
  openLink: () => void;
  clearFormatting: () => void;
}) {
  return (
    <div className="no-print flex min-h-11 flex-shrink-0 flex-wrap items-center gap-1 border-b border-line bg-panel px-2 py-1 font-mono text-[11px] text-muted">
      <Dropdown label="Heading" title="Paragraph style" minWidth={92} panelWidth={130}>
        {(close) =>
          HEADINGS.map((h) => (
            <Item
              key={h.tag}
              onRun={() => {
                block(h.tag)();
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
        <TBtn label="B" title="Bold (Ctrl+B)" bold onRun={exec("bold")} />
        <TBtn label="I" title="Italic (Ctrl+I)" italic onRun={exec("italic")} />
        <TBtn label="S" title="Strikethrough" strike onRun={exec("strikeThrough")} />
      </Group>
      <Sep />
      <Group>
        <TBtn label="•" title="Bulleted list" onRun={exec("insertUnorderedList")} />
        <TBtn label="1." title="Numbered list" onRun={exec("insertOrderedList")} />
        <TBtn label="❝" title="Blockquote" onRun={block("<blockquote>")} />
      </Group>
      <Sep />
      <Group>
        <TBtn label="link" title="Link" width={40} onRun={openLink} />
        <TBtn label="▦" title="Table" onRun={exec("insertHTML", TABLE_HTML)} />
        <TBtn label="―" title="Horizontal rule" onRun={exec("insertHorizontalRule")} />
        <TBtn label="⌫fmt" title="Clear formatting" width={44} onRun={clearFormatting} />
      </Group>
    </div>
  );
}

