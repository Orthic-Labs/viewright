export type IndentDirection = "indent" | "outdent";

export interface TextEditResult {
  value: string;
  start: number;
  end: number;
}

const INDENT = "  ";

function selectedLineBounds(value: string, start: number, end: number) {
  const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const selectionEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const nextNewline = value.indexOf("\n", selectionEnd);
  const lineEnd = nextNewline === -1 ? value.length : nextNewline;
  return { lineStart, lineEnd };
}

function outdentLine(line: string) {
  if (line.startsWith(INDENT)) return { line: line.slice(INDENT.length), delta: -INDENT.length };
  if (line.startsWith("\t")) return { line: line.slice(1), delta: -1 };
  if (line.startsWith(" ")) return { line: line.slice(1), delta: -1 };
  return { line, delta: 0 };
}

export function indentSelection(value: string, start: number, end: number, direction: IndentDirection): TextEditResult {
  const { lineStart, lineEnd } = selectedLineBounds(value, start, end);
  const before = value.slice(0, lineStart);
  const block = value.slice(lineStart, lineEnd);
  const after = value.slice(lineEnd);
  const lines = block.split("\n");

  let firstLineDelta = 0;
  let totalDelta = 0;
  const editedLines = lines.map((line, index) => {
    if (direction === "indent") {
      totalDelta += INDENT.length;
      if (index === 0) firstLineDelta = INDENT.length;
      return INDENT + line;
    }
    const edited = outdentLine(line);
    totalDelta += edited.delta;
    if (index === 0) firstLineDelta = edited.delta;
    return edited.line;
  });

  const collapsed = start === end;
  const startsAfterLineStart = start > lineStart;
  const nextStart = collapsed || startsAfterLineStart ? Math.max(lineStart, start + firstLineDelta) : start;
  const nextEnd = Math.max(nextStart, end + totalDelta);

  return {
    value: before + editedLines.join("\n") + after,
    start: nextStart,
    end: nextEnd,
  };
}

function percentile(sortedValues: number[], p: number) {
  if (!sortedValues.length) return 0;
  const index = Math.min(sortedValues.length - 1, Math.ceil((p / 100) * sortedValues.length) - 1);
  return sortedValues[index];
}

export function runEditorLargeFileBenchmark() {
  const targetBytes = 1024 * 1024;
  const line = "alpha beta gamma delta epsilon zeta eta theta\n";
  const openStart = performance.now();
  let value = line.repeat(Math.ceil(targetBytes / line.length)).slice(0, targetBytes);
  const openMs = performance.now() - openStart;

  const timings: number[] = [];
  let cursor = Math.floor(value.length / 2);
  for (let i = 0; i < 100; i += 1) {
    const t0 = performance.now();
    value = value.slice(0, cursor) + "x" + value.slice(cursor);
    cursor += 1;
    timings.push(performance.now() - t0);
  }
  const sorted = [...timings].sort((a, b) => a - b);

  return {
    bytes: new Blob([value]).size,
    openMs,
    typingP95Ms: percentile(sorted, 95),
    typingMaxMs: sorted[sorted.length - 1] ?? 0,
  };
}
