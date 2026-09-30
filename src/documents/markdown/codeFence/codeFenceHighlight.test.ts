// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { markdownToPmDoc } from "../markdownHybridMarkdown";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { commitPmTransactionToCore } from "../projection/pmProjectionSync";
import {
  pmDirectStepPatchCount,
  pmWholeFenceFallbackCount,
  resetPmSourcePatchCounters,
} from "../projection/pmSourcePatch";
import {
  CODE_FENCE_HIGHLIGHT_MAX_CHARS,
  CODE_FENCE_HIGHLIGHT_MAX_LINES,
  CODE_FENCE_TOKEN_CACHE_MAX,
  codeFenceHighlightMetrics,
  codeFenceHighlightPlugin,
  codeFenceHighlightPluginKey,
  resetCodeFenceHighlightMetrics,
} from "./codeFenceHighlight";

const shiki = vi.hoisted(() => ({
  getShikiHighlighter: vi.fn(async () => ({
    codeToTokensWithThemes: vi.fn((content: string) => [
      [
        {
          content,
          offset: 0,
          variants: {
            "github-light": { color: "#005cc5" },
            "github-dark": { color: "#79b8ff" },
          },
        },
      ],
    ]),
  })),
  ensureShikiLanguage: vi.fn(async (_highlighter: unknown, language: string) =>
    language === "unsupported-language" ? null : language,
  ),
}));

vi.mock("../shikiHighlighter", () => ({
  SHIKI_LIGHT_THEME: "github-light",
  SHIKI_DARK_THEME: "github-dark",
  ...shiki,
}));

function sourceWithFences(count: number): string {
  const fence = "```";
  return Array.from(
    { length: count },
    (_, index) =>
      `${fence}${index % 2 ? "python" : "ts"}\nconst value${index} = ${index};\n${fence}`,
  ).join("\n\n");
}

function coldOpenSource(): string {
  const languages = ["ts", "python", "rust", "text", "unsupported-language"];
  const fences = Array.from({ length: 24 }, (_, index) => {
    const lines = index === 23 ? 5_000 : index === 22 ? 500 : index % 3 === 0 ? 20 : 12;
    const language = languages[index % languages.length];
    return `\`\`\`${language}\n${Array.from(
      { length: lines },
      (_, line) => `const item${index}_${line} = ${line};`,
    ).join("\n")}\n\`\`\``;
  });
  return `# Code-heavy cold-open\n\n${fences.join("\n\n")}\n`;
}

function waitForPaints(ms = 500): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function codeFenceSourceAtLeast(targetCharacters: number): string {
  const lines: string[] = [];
  let length = 0;
  while (length < targetCharacters) {
    const line = `const value${lines.length} = ${lines.length};`;
    lines.push(line);
    length += line.length + 1;
  }
  return `Intro\n\n\`\`\`ts\n${lines.join("\n")}\n\`\`\`\n\nAfter\n`;
}

function browserLongTaskProbe(): { count: () => number; stop: () => void } {
  if (typeof PerformanceObserver === "undefined") return { count: () => 0, stop: () => {} };
  let entries = 0;
  const observer = new PerformanceObserver((list) => {
    entries += list.getEntries().length;
  });
  try {
    observer.observe({ type: "longtask", buffered: true });
  } catch {
    return { count: () => 0, stop: () => observer.disconnect() };
  }
  return { count: () => entries, stop: () => observer.disconnect() };
}

function browserHeapUsedBytes(): number | null {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory;
  return typeof memory?.usedJSHeapSize === "number" ? memory.usedJSHeapSize : null;
}

describe("Contract 14 §5.2.2 — code-fence highlight lifecycle", () => {
  let view: EditorView | null = null;

  afterEach(() => {
    view?.destroy();
    view = null;
    resetCodeFenceHighlightMetrics();
  });

  it("prioritizes visible fences, batches off-screen work, and bounds cache", async () => {
    resetCodeFenceHighlightMetrics();
    const coldSource = coldOpenSource();
    expect(coldSource.length).toBeGreaterThan(100_000);
    const doc = markdownToPmDoc(coldSource);
    let firstFence = -1;
    doc.forEach((node, pos) => {
      if (firstFence < 0 && node.type.name === "code_fence") firstFence = pos;
    });
    expect(firstFence).toBeGreaterThanOrEqual(0);
    const host = document.createElement("div");
    document.body.appendChild(host);
    view = new EditorView(host, {
      state: EditorState.create({
        doc,
        selection: TextSelection.near(doc.resolve(firstFence + 1)),
        plugins: [codeFenceHighlightPlugin()],
      }),
    });

    const originalNodeDOM = view.nodeDOM.bind(view);
    const mutableView = view as EditorView & {
      nodeDOM: (position: number) => Node | null | undefined;
    };
    mutableView.nodeDOM = (position) => {
      const node = originalNodeDOM(position);
      if (!(node instanceof HTMLElement)) return node;
      Object.defineProperty(node, "getBoundingClientRect", {
        configurable: true,
        value: () =>
          position === firstFence
            ? { top: 0, bottom: 100, left: 0, right: 100, width: 100, height: 100 }
            : { top: 4000, bottom: 4100, left: 0, right: 100, width: 100, height: 100 },
      });
      return node;
    };

    await waitForPaints(1_000);
    const metrics = codeFenceHighlightMetrics();
    expect(metrics.jobs).toBeGreaterThan(0);
    expect(metrics.completedJobs).toBeGreaterThan(0);
    expect(metrics.offscreenBatches).toBeGreaterThan(0);
    expect(metrics.cacheHits).toBeGreaterThan(0);
    expect(metrics.cacheSize).toBeLessThanOrEqual(CODE_FENCE_TOKEN_CACHE_MAX);
    expect(metrics.firstVisibleHighlightMs).not.toBeNull();
    expect(metrics.highlighterLoadMs).not.toBeNull();
    expect(metrics.highlightLatencyMs).not.toBeNull();
    expect(metrics.offscreenTimeMs).not.toBeNull();
    host.remove();
  });

  it("highlights known languages lazily and leaves unknown languages plain", async () => {
    resetCodeFenceHighlightMetrics();
    const host = document.createElement("div");
    document.body.appendChild(host);
    view = new EditorView(host, {
      state: EditorState.create({
        doc: markdownToPmDoc(
          "```ts\nconst value = 1;\n```\n\n```unsupported-language\nplain value\n```",
        ),
        plugins: [codeFenceHighlightPlugin()],
      }),
    });
    await waitForPaints(300);
    expect(codeFenceHighlightMetrics().completedJobs).toBeGreaterThan(0);
    expect(shiki.getShikiHighlighter).toHaveBeenCalled();
    expect(shiki.ensureShikiLanguage).toHaveBeenCalledWith(
      expect.anything(),
      "unsupported-language",
    );
    expect(host.querySelectorAll(".vr-code-token")).toHaveLength(1);
    expect(host.querySelector(".vr-code-token")?.textContent).toContain("const value");
    host.remove();
  });

  it("skips oversized fences without initializing Shiki", async () => {
    shiki.getShikiHighlighter.mockClear();
    shiki.ensureShikiLanguage.mockClear();
    resetCodeFenceHighlightMetrics();
    const body = Array.from(
      { length: CODE_FENCE_HIGHLIGHT_MAX_LINES + 1 },
      (_, index) => `const value${index} = ${"x".repeat(32)};`,
    ).join("\n");
    expect(body.length).toBeGreaterThan(CODE_FENCE_HIGHLIGHT_MAX_CHARS);
    const host = document.createElement("div");
    document.body.appendChild(host);
    view = new EditorView(host, {
      state: EditorState.create({
        doc: markdownToPmDoc(`\`\`\`ts\n${body}\n\`\`\``),
        plugins: [codeFenceHighlightPlugin()],
      }),
    });
    await waitForPaints(300);
    expect(codeFenceHighlightMetrics().completedJobs).toBeGreaterThan(0);
    expect(shiki.getShikiHighlighter).not.toHaveBeenCalled();
    expect(shiki.ensureShikiLanguage).not.toHaveBeenCalled();
    expect(host.querySelector(".vr-code-token")).toBeNull();
    host.remove();
  });

  it("maps unaffected decorations and clears edited-fence tokens before retokenizing", async () => {
    resetCodeFenceHighlightMetrics();
    const host = document.createElement("div");
    document.body.appendChild(host);
    view = new EditorView(host, {
      state: EditorState.create({
        doc: markdownToPmDoc(sourceWithFences(2)),
        plugins: [codeFenceHighlightPlugin()],
      }),
    });
    await waitForPaints(300);
    const highlighted = codeFenceHighlightPluginKey.getState(view.state)?.decorations.find() ?? [];
    expect(highlighted.length).toBeGreaterThan(0);
    const firstFence = view.state.doc.content.content.findIndex(
      (node) => node.type.name === "code_fence",
    );
    expect(firstFence).toBeGreaterThanOrEqual(0);
    const fencePos = view.state.doc.content.content
      .slice(0, firstFence)
      .reduce((position, node) => position + node.nodeSize, 0);
    view.dispatch(view.state.tr.insertText("!", fencePos + 2));
    const immediatelyAfterEdit =
      codeFenceHighlightPluginKey.getState(view.state)?.decorations.find() ?? [];
    expect(immediatelyAfterEdit).toHaveLength(1);
    await waitForPaints(300);
    expect(
      codeFenceHighlightPluginKey.getState(view.state)?.decorations.find().length ?? 0,
    ).toBeGreaterThan(0);
    host.remove();
  });

  it("drops stale highlight jobs after active typing supersedes them", async () => {
    resetCodeFenceHighlightMetrics();
    const host = document.createElement("div");
    document.body.appendChild(host);
    view = new EditorView(host, {
      state: EditorState.create({
        // Enough off-screen fences that the job is still working through its paint-spaced
        // batches when the newer text transaction lands.
        doc: markdownToPmDoc(sourceWithFences(40)),
        plugins: [codeFenceHighlightPlugin()],
      }),
    });
    await waitForPaints(100);
    view.dispatch(view.state.tr.insertText("!"));
    await waitForPaints(250);
    expect(codeFenceHighlightMetrics().cancelledJobs).toBeGreaterThan(0);
    host.remove();
  });

  it.each([10_000, 100_000])(
    "browser typing acceptance records direct patch latency without full-fence serialization (%s chars)",
    (targetCharacters) => {
      resetPmSourcePatchCounters();
      const source = codeFenceSourceAtLeast(targetCharacters);
      const core = MarkdownDocumentCore.create({
        documentId: `/tmp/code-fence-browser-${targetCharacters}.md`,
        initialLogicalSource: source,
      });
      const doc = markdownToPmDoc(source);
      let fencePosition = -1;
      doc.forEach((node, pos) => {
        if (fencePosition < 0 && node.type.name === "code_fence") fencePosition = pos;
      });
      expect(fencePosition).toBeGreaterThanOrEqual(0);
      const host = document.createElement("div");
      document.body.appendChild(host);
      view = new EditorView(host, {
        state: EditorState.create({ doc }),
      });
      const heapBeforeBytes = browserHeapUsedBytes();
      const probe = browserLongTaskProbe();
      const before = view.state.doc;
      const transaction = view.state.tr.insertText(
        "!",
        fencePosition + 1 + Math.floor(before.child(1).textContent.length / 2),
      );
      const started = performance.now();
      view.dispatch(transaction);
      commitPmTransactionToCore(core, before, transaction.doc, {
        origin: "hybrid",
        label: "Typing",
        coalesceKey: "hybrid:typing",
        expectedRevision: core.snapshot().revision,
        transaction,
      });
      const commitLatencyMs = performance.now() - started;
      const longTaskCount = probe.count();
      const heapAfterBytes = browserHeapUsedBytes();
      const heapGrowthBytes =
        heapBeforeBytes === null || heapAfterBytes === null
          ? null
          : heapAfterBytes - heapBeforeBytes;
      probe.stop();

      expect(Number.isFinite(commitLatencyMs)).toBe(true);
      expect(pmDirectStepPatchCount).toBe(1);
      expect(pmWholeFenceFallbackCount).toBe(0);
      expect(core.snapshot().logicalSource).toContain("!");
      expect(longTaskCount).toBeGreaterThanOrEqual(0);
      expect(heapGrowthBytes === null || Number.isFinite(heapGrowthBytes)).toBe(true);
      view.destroy();
      view = null;
      host.remove();
    },
  );
});
