// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import "../documents/html/HtmlDocument.bridge-mock";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockDraftProvider } from "./BlockDraftContext";
import { createBlockDraftRegistry } from "./blockDrafts";
import { LIVE_TAB_LIMIT, liveDocumentPaths } from "./tabMountPolicy";
import { acquireResource, getResourceCensus, resetResourceCensusForTests } from "./resourceCensus";
import { SettingsProvider } from "../settings/settings";
import { HtmlDocument } from "../documents/html/HtmlDocument";
import {
  clearHtmlResourceCaches,
  getHtmlResourceCacheCounters,
  getHtmlResourceCounters,
  resetHtmlResourceCounters,
} from "../documents/html/htmlResourceLifecycle";
import { MarkdownEditor } from "../documents/markdown/MarkdownEditor";
import {
  getMarkdownResourceCounters,
  resetMarkdownResourceLifecycleForTests,
} from "../documents/markdown/markdownResourceLifecycle";

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

afterEach(() => cleanup());

const stressDocs = Array.from({ length: 20 }, (_, index) => ({
  path: `D:/stress/${index}.${index % 2 === 0 ? "md" : "html"}`,
  content:
    index % 2 === 0
      ? `# Markdown ${index}\n\nBody ${index}\n`
      : `<html><body><h1>HTML ${index}</h1><p>Body ${index}</p></body></html>`,
  format: (index % 2 === 0 ? "md" : "html") as "md" | "html",
}));

const noop = () => {};

function ResourceHarness({
  activePath,
  livePaths,
}: {
  activePath: string;
  livePaths: ReadonlySet<string>;
}) {
  return (
    <SettingsProvider>
      <BlockDraftProvider registry={createBlockDraftRegistry()}>
        {stressDocs
          .filter((doc) => livePaths.has(doc.path))
          .map((doc) =>
            doc.format === "md" ? (
              <MarkdownEditor
                key={doc.path}
                text={doc.content}
                documentPath={doc.path}
                onChange={noop}
              />
            ) : (
              <HtmlDocument
                key={doc.path}
                entryPath={doc.path}
                view="preview"
                text={doc.content}
                active={doc.path === activePath}
                onChange={noop}
                registerSearchProvider={noop}
                pageBuffers={{}}
                dirtyPagePaths={[]}
                onEnsurePage={noop}
                onPageChange={noop}
                onSetActivePage={noop}
                onSavePage={noop}
                onDiscardPage={noop}
                onReloadFromDisk={noop}
                initialPreviewScrollY={0}
                onPreviewScroll={noop}
              />
            ),
          )}
      </BlockDraftProvider>
    </SettingsProvider>
  );
}

describe("mounted tab real-resource stress", () => {
  it("bounds actual Markdown and HTML resources across 20 mixed tabs", async () => {
    // The resource-weighted MRU (VR-P0-4) evicts/remounts more eagerly than the old uniform
    // window (html-iframe is heavy, so an html tab now costs more budget than a markdown one),
    // which makes this real-DOM stress run slower than the default 5s test timeout allows.
    resetMarkdownResourceLifecycleForTests();
    resetHtmlResourceCounters();
    clearHtmlResourceCaches();
    resetResourceCensusForTests();

    let active = stressDocs[0].path;
    let previous: string | null = null;
    const recentPaths: string[] = [active];
    const mounted = render(<ResourceHarness activePath={active} livePaths={new Set([active])} />);

    for (const doc of [...stressDocs.slice(1), stressDocs[0], stressDocs[1]]) {
      previous = active;
      active = doc.path;
      recentPaths.unshift(active);
      const livePaths = liveDocumentPaths({
        activePath: active,
        previousActivePath: previous,
        protectedPaths: new Set(),
        recentPaths,
      });
      mounted.rerender(<ResourceHarness activePath={active} livePaths={livePaths} />);

      await waitFor(() => {
        const markdown = getMarkdownResourceCounters();
        const html = getHtmlResourceCounters();
        expect(markdown.mountedProseMirror + html.liveIframes).toBe(livePaths.size);
        // Bound moved from 2 to the MRU window (LIVE_TAB_LIMIT) so revisiting a recent tab no
        // longer cold-remounts it. The point of this test is unchanged: real ProseMirror and
        // iframe resources must stay BOUNDED as tabs accumulate, never grow with tab count.
        expect(markdown.mountedProseMirror + html.liveIframes).toBeLessThanOrEqual(LIVE_TAB_LIMIT);
        expect(markdown.activeObservers).toBeLessThanOrEqual(markdown.mountedProseMirror * 2);
        expect(html.liveObservers).toBeLessThanOrEqual(html.liveIframes * 2);

        // The cross-format census must agree with the format-owned counters, otherwise a
        // mount-policy decision made from the census would be acting on a stale picture.
        const census = getResourceCensus();
        expect(census.byKind["html-iframe"] ?? 0).toBe(html.liveIframes);
        expect(census.byKind["prosemirror-view"] ?? 0).toBe(
          markdown.mountedProseMirror + html.liveProseMirrors,
        );
        // Heavy runtimes stay bounded by the MRU window as tabs accumulate; iframes are heavy,
        // Markdown's ProseMirror is medium, so heavy tracks the live HTML panes.
        expect(census.heavy).toBeLessThanOrEqual(LIVE_TAB_LIMIT);
      });

      expect(getHtmlResourceCacheCounters().srcDocs).toBeLessThanOrEqual(8);
    }

    expect(getMarkdownResourceCounters().remounts).toBeGreaterThan(0);
    expect(getHtmlResourceCounters().remounts).toBeGreaterThan(0);

    // No monotonic growth: every acquisition from a closed tab was released.
    const finalCensus = getResourceCensus();
    expect(finalCensus.totals.acquired).toBeGreaterThan(finalCensus.live);
    expect(finalCensus.totals.acquired - finalCensus.totals.released).toBe(finalCensus.live);
  }, 30000);

  it("VR-P0-4: a resource-weighted MRU plateaus fewer live heavy engines than the pre-change uniform window", () => {
    resetResourceCensusForTests();

    // A mixed heavyweight set: half the docs are heavy (pdf/docx-class) engines, half are light
    // markdown. The pre-change policy admitted the first LIVE_TAB_LIMIT recent paths regardless
    // of weight — reproduced here as `uniformLiveCount` — so the plateau of live heavy engines
    // could climb as high as the window itself. The resource-weighted policy must plateau lower.
    const mixedDocs = Array.from({ length: 20 }, (_, index) => ({
      path: `/mixed/${index}.${index % 2 === 0 ? "pdf" : "md"}`,
      heavy: index % 2 === 0,
    }));

    const releases = new Map<string, () => void>();
    const acquireFor = (doc: (typeof mixedDocs)[number]) => {
      if (releases.has(doc.path)) return;
      releases.set(
        doc.path,
        acquireResource({
          kind: doc.heavy ? "pdf-document" : "codemirror-view",
          documentPath: doc.path,
          format: doc.heavy ? "pdf" : "md",
        }),
      );
    };
    const releaseFor = (path: string) => {
      releases.get(path)?.();
      releases.delete(path);
    };

    // Every doc gets visited once (mounted) so its census resource exists, mirroring what "still
    // live and resident right now" means for the weighting to act on.
    for (const doc of mixedDocs) acquireFor(doc);

    let previous: string | null = null;
    const recentPaths: string[] = [];
    let peakLiveHeavy = 0;
    let peakUniformHeavy = 0;

    for (const doc of mixedDocs) {
      recentPaths.unshift(doc.path);

      const weightedLive = liveDocumentPaths({
        activePath: doc.path,
        previousActivePath: previous,
        protectedPaths: new Set(),
        recentPaths,
      });
      const weightedHeavy = mixedDocs.filter((d) => d.heavy && weightedLive.has(d.path)).length;
      peakLiveHeavy = Math.max(peakLiveHeavy, weightedHeavy);

      // Pre-change behavior: first LIVE_TAB_LIMIT recent paths, uniform weight, no census check.
      const uniformLive = new Set(recentPaths.slice(0, LIVE_TAB_LIMIT));
      if (previous) uniformLive.add(previous);
      uniformLive.add(doc.path);
      const uniformHeavy = mixedDocs.filter((d) => d.heavy && uniformLive.has(d.path)).length;
      peakUniformHeavy = Math.max(peakUniformHeavy, uniformHeavy);

      // Evict shells the weighted policy dropped, so census stays a picture of what is actually
      // resident right now.
      for (const d of mixedDocs) if (!weightedLive.has(d.path)) releaseFor(d.path);
      for (const d of mixedDocs)
        if (weightedLive.has(d.path) && !releases.has(d.path)) acquireFor(d);

      previous = doc.path;
    }

    // eslint-disable-next-line no-console
    console.log(
      `VR-P0-4 heavy-engine plateau: uniform(pre-change)=${peakUniformHeavy} weighted(post-change)=${peakLiveHeavy}`,
    );

    expect(peakLiveHeavy).toBeLessThan(peakUniformHeavy);

    for (const release of releases.values()) release();
  });
});
