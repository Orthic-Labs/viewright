import { useMemo, useState, type ReactNode } from "react";
import type { RootContent } from "mdast";
import type { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { buildBlocks } from "../../detectors";
import { parseToTree } from "../../parseMarkdown";
import type { FaqData } from "../../detectors/faq";
import type { StepperData } from "../../detectors/stepper";
import type { ComparisonData } from "../../detectors/comparison";
import type { RichTableData } from "../../detectors/richTable";

interface SemanticEditorProps {
  core: MarkdownDocumentCore;
  range: { from: number; to: number };
}

type BlockModel<T> = T | null;

function useBlockModel<T>(
  core: MarkdownDocumentCore,
  range: { from: number; to: number },
  kind: string,
): BlockModel<T> {
  return useMemo(() => {
    const snap = core.snapshot();
    const source = snap.logicalSource.slice(range.from, range.to);
    const tree = parseToTree(source);
    const blocks = buildBlocks(tree.children);
    for (const block of blocks) {
      if (block.kind === "semantic" && block.hit.kind === kind) {
        return block.hit.data as T;
      }
    }
    return null;
  }, [core, range.from, range.to, kind]);
}

function applyEdit(
  core: MarkdownDocumentCore,
  range: { from: number; to: number },
  insert: string,
): void {
  core.applyCommand({
    edits: [{ from: range.from, to: range.to, insert, inheritMode: "preserve" }],
    origin: "block-editor",
    label: "BlockEdit",
    isolateHistory: true,
    timestampMs: Math.round(performance.now()),
  });
}

function textFromRootContent(nodes: RootContent[]): string {
  return nodes
    .map((node) => {
      if ("children" in node && Array.isArray(node.children)) {
        return node.children.map((child) => ("value" in child ? child.value : "")).join("");
      }
      return "";
    })
    .join("\n");
}

export function MarkdownFaqEditor({ core, range }: SemanticEditorProps): ReactNode {
  const initial = useBlockModel<FaqData>(core, range, "faq");
  const [items, setItems] = useState<{ question: string; answer: string }[]>(
    () =>
      initial?.items.map((item) => ({
        question: item.question,
        answer: textFromRootContent(item.answer),
      })) ?? [],
  );

  const commit = (next: { question: string; answer: string }[]) => {
    setItems(next);
    applyEdit(
      core,
      range,
      serializeFaq({
        items: next.map((item) => ({
          question: item.question,
          answer: [paragraphNode(item.answer)],
        })),
      }),
    );
  };

  return (
    <div data-testid="markdown-faq-editor" className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="rounded border border-line p-2">
          <input
            type="text"
            value={item.question}
            placeholder="Question"
            onChange={(e) =>
              commit(items.map((it, j) => (j === i ? { ...it, question: e.target.value } : it)))
            }
            className="mb-1 w-full bg-transparent"
          />
          <textarea
            value={item.answer}
            placeholder="Answer"
            onChange={(e) =>
              commit(items.map((it, j) => (j === i ? { ...it, answer: e.target.value } : it)))
            }
            rows={3}
            className="w-full bg-transparent"
          />
        </div>
      ))}
    </div>
  );
}

export function MarkdownStepperEditor({ core, range }: SemanticEditorProps): ReactNode {
  const initial = useBlockModel<StepperData>(core, range, "stepper");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [steps, setSteps] = useState(initial?.steps ?? []);

  const commit = (nextTitle: string, nextSteps: string[]) => {
    setTitle(nextTitle);
    setSteps(nextSteps);
    applyEdit(core, range, serializeStepper({ title: nextTitle || null, steps: nextSteps }));
  };

  return (
    <div data-testid="markdown-stepper-editor" className="space-y-2">
      <input
        type="text"
        value={title}
        placeholder="Title"
        onChange={(e) => commit(e.target.value, steps)}
        className="w-full bg-transparent font-semibold"
      />
      {steps.map((step, i) => (
        <input
          key={i}
          type="text"
          value={step}
          placeholder={`Step ${i + 1}`}
          onChange={(e) =>
            commit(
              title,
              steps.map((s, j) => (j === i ? e.target.value : s)),
            )
          }
          className="w-full bg-transparent"
        />
      ))}
    </div>
  );
}

export function MarkdownComparisonEditor({ core, range }: SemanticEditorProps): ReactNode {
  const initial = useBlockModel<ComparisonData>(core, range, "comparison");
  const [leftTitle, setLeftTitle] = useState(initial?.left.title ?? "");
  const [rightTitle, setRightTitle] = useState(initial?.right.title ?? "");
  const [leftItems, setLeftItems] = useState(initial?.left.items ?? []);
  const [rightItems, setRightItems] = useState(initial?.right.items ?? []);

  const commit = (next: {
    leftTitle: string;
    rightTitle: string;
    leftItems: string[];
    rightItems: string[];
  }) => {
    setLeftTitle(next.leftTitle);
    setRightTitle(next.rightTitle);
    setLeftItems(next.leftItems);
    setRightItems(next.rightItems);
    applyEdit(
      core,
      range,
      serializeComparison({
        left: { title: next.leftTitle, items: next.leftItems },
        right: { title: next.rightTitle, items: next.rightItems },
        tone: initial?.tone ?? "neutral",
      }),
    );
  };

  return (
    <div data-testid="markdown-comparison-editor" className="grid grid-cols-2 gap-2">
      <div>
        <input
          type="text"
          value={leftTitle}
          onChange={(e) => commit({ leftTitle: e.target.value, rightTitle, leftItems, rightItems })}
          className="w-full bg-transparent font-semibold"
        />
        {leftItems.map((item, i) => (
          <input
            key={i}
            type="text"
            value={item}
            onChange={(e) =>
              commit({
                leftTitle,
                rightTitle,
                leftItems: leftItems.map((it, j) => (j === i ? e.target.value : it)),
                rightItems,
              })
            }
            className="w-full bg-transparent"
          />
        ))}
      </div>
      <div>
        <input
          type="text"
          value={rightTitle}
          onChange={(e) => commit({ leftTitle, rightTitle: e.target.value, leftItems, rightItems })}
          className="w-full bg-transparent font-semibold"
        />
        {rightItems.map((item, i) => (
          <input
            key={i}
            type="text"
            value={item}
            onChange={(e) =>
              commit({
                leftTitle,
                rightTitle,
                leftItems,
                rightItems: rightItems.map((it, j) => (j === i ? e.target.value : it)),
              })
            }
            className="w-full bg-transparent"
          />
        ))}
      </div>
    </div>
  );
}

export function MarkdownRichTableEditor({ core, range }: SemanticEditorProps): ReactNode {
  const initial = useBlockModel<RichTableData>(core, range, "richTable");
  const [headers, setHeaders] = useState(initial?.headers ?? []);
  const [rows, setRows] = useState(initial?.rows ?? []);

  const commit = (nextHeaders: string[], nextRows: string[][]) => {
    setHeaders(nextHeaders);
    setRows(nextRows);
    applyEdit(
      core,
      range,
      serializeRichTable({
        headers: nextHeaders,
        rows: nextRows,
        numericColumns: [],
        align: [],
      }),
    );
  };

  return (
    <div data-testid="markdown-rich-table-editor">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>
                <input
                  type="text"
                  value={h}
                  onChange={(e) =>
                    commit(
                      headers.map((h2, j) => (j === i ? e.target.value : h2)),
                      rows,
                    )
                  }
                  className="w-full bg-transparent"
                />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci}>
                  <input
                    type="text"
                    value={cell}
                    onChange={(e) =>
                      commit(
                        headers,
                        rows.map((r, rj) =>
                          rj === ri ? r.map((c, ck) => (ck === ci ? e.target.value : c)) : r,
                        ),
                      )
                    }
                    className="w-full bg-transparent"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function paragraphNode(text: string): {
  type: "paragraph";
  children: { type: "text"; value: string }[];
} {
  return { type: "paragraph", children: [{ type: "text", value: text }] };
}

function serializeFaq(data: FaqData): string {
  return data.items
    .map((item) => `### Q: ${item.question}\n\n${textFromRootContent(item.answer)}`)
    .join("\n\n");
}

function serializeStepper(data: StepperData): string {
  const lines: string[] = data.title ? [`# ${data.title}`] : [];
  data.steps.forEach((step, i) => lines.push(`${i + 1}. ${step}`));
  return lines.join("\n");
}

function serializeComparison(data: ComparisonData): string {
  const lines: string[] = [];
  lines.push(`# ${data.left.title}`, "");
  data.left.items.forEach((item) => lines.push(`- ${item}`));
  lines.push("", `# ${data.right.title}`, "");
  data.right.items.forEach((item) => lines.push(`- ${item}`));
  return lines.join("\n");
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function serializeRichTable(data: RichTableData): string {
  const rows: string[] = [];
  rows.push(`| ${data.headers.map(escapeMarkdownCell).join(" | ")} |`);
  rows.push(`| ${data.headers.map(() => "---").join(" | ")} |`);
  data.rows.forEach((row) => {
    rows.push(`| ${row.map(escapeMarkdownCell).join(" | ")} |`);
  });
  return rows.join("\n");
}
