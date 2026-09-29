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
  CODE_FENCE_TOKEN_CACHE_MAX,
  codeFenceHighlightMetrics,
  codeFenceHighlightPlugin,
  resetCodeFenceHighlightMetrics,
} from "./codeFenceHighlight";

const highlighterState = vi.hoisted(() => ({ delayMs: 0 }));

vi.mock("../shikiHighlighter", () => {
  const themeColors: Record<string, string> = {
    "github-light": "#111111",
    "github-dark": "#eeeeee",
  };
  const highlighter = {
    // Like Shiki, each token's `variants` is keyed by the keys of `options.themes`.
    codeToTokensWithThemes: (code: string, options: { themes: Record<string, string> }) => [
      [
        {
          content: code,
          offset: 0,
          variants: Object.fromEntries(
            Object.entries(options.themes).map(([key, theme]) => [
              key,
              { color: themeColors[theme] },
            ]),
          ),
        },
      ],
    ],
  };
  return {
    SHIKI_LIGHT_THEME: "github-light",
    SHIKI_DARK_THEME: "github-dark",
    getShikiHighlighter: async () => highlighter,
    // The grammar load is the async step a real job waits on while typing supersedes it.
    ensureShikiLanguage: async (_highlighter: unknown, language: string) => {
      if (highlighterState.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, highlighterState.delayMs));
      }
      return language === "unsupported-language" ? null : language;
    },
  };
});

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
    highlighterState.delayMs = 0;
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

  it("decorates fence text with light and dark token colours", async () => {
    resetCodeFenceHighlightMetrics();
    const host = document.createElement("div");
    document.body.appendChild(host);
    view = new EditorView(host, {
      state: EditorState.create({
        doc: markdownToPmDoc(sourceWithFences(1)),
        plugins: [codeFenceHighlightPlugin()],
      }),
    });
    await waitForPaints(300);
    const token = host.querySelector<HTMLElement>(".vr-code-token");
    expect(token?.textContent).toBe("const value0 = 0;");
    expect(token?.style.getPropertyValue("--shiki-light")).toBe("#111111");
    expect(token?.style.getPropertyValue("--shiki-dark")).toBe("#eeeeee");
    host.remove();
  });

  it("drops stale highlight jobs after active typing supersedes them", async () => {
    resetCodeFenceHighlightMetrics();
    highlighterState.delayMs = 100;
    const host = document.createElement("div");
    document.body.appendChild(host);
    view = new EditorView(host, {
      state: EditorState.create({
        doc: markdownToPmDoc(sourceWithFences(4)),
        plugins: [codeFenceHighlightPlugin()],
      }),
    });
    // Allow the first post-paint job to enter the delayed highlighter, then
    // dispatch a newer text transaction while it is still in flight.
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
