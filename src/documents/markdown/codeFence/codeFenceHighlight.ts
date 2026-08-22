import { Plugin, PluginKey, type EditorState } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { Node as ProseMirrorNode } from "prosemirror-model";
import { scheduleAfterPaint } from "../../../app/deferredMount";

/**
 * Contract 14 §5.2.2 — native `code_fence` syntax highlighting.
 *
 * Highlighting is presentation-only decoration over the node's text:
 *  - lazy: Shiki loads only when a fence needs a token pass,
 *  - bounded: an LRU token cache keyed by language + content hash,
 *  - asynchronous relative to the text commit: the text transaction lands first
 *    and highlight work runs after paint, so typing is never blocked,
 *  - priority: the active (selection-containing) fence is tokenized first, then
 *    the remaining fences in document order,
 *  - stale-job-safe: a job recomputes decorations from the current doc at
 *    completion time and carries a monotonic job id.
 *
 * It never creates a second editor state and never mutates the document — it
 * only refreshes the plugin's decoration set via a metadata-only transaction.
 */

const HIGHLIGHT_META = "viewright:code-fence-highlight";

interface TokenSpec {
  /** Content text of the token. */
  content: string;
  /** Start offset in the code string. */
  offset: number;
  /** Light/dark theme colors (CSS hex). */
  light: string;
  dark: string;
}

interface CodeFenceHighlightState {
  docSignature: string;
  decorations: DecorationSet;
}

function docSignature(state: EditorState): string {
  // Cheap structural fingerprint; per-fence content is covered by the token cache key.
  return `${state.doc.childCount}:${state.doc.content.size}`;
}

export const codeFenceHighlightPluginKey = new PluginKey<CodeFenceHighlightState>(
  "viewright-code-fence-highlight",
);

interface HighlighterLike {
  codeToTokensWithThemes(
    code: string,
    options: {
      lang: string;
      themes: readonly string[];
      defaultColor?: boolean;
    },
  ): Promise<
    Array<
      Array<{
        content: string;
        offset: number;
        variants: Record<string, { color?: string }>;
      }>
    >
  >;
}

let highlighterPromise: Promise<HighlighterLike> | null = null;

/** Lazy singleton — Shiki + grammars load only when a fence needs highlighting. */
function getHighlighter(): Promise<HighlighterLike> {
  if (!highlighterPromise) {
    highlighterPromise = import("shiki/bundle/web").then(
      (s) => s.createHighlighter({ themes: ["github-dark", "github-light"], langs: [] }) as unknown as HighlighterLike,
    );
  }
  return highlighterPromise;
}

// ── Bounded token cache (language + content hash → token spec list) ─────────
const TOKEN_CACHE = new Map<string, readonly TokenSpec[]>();
const TOKEN_CACHE_MAX = 96;

function tokenKey(lang: string, content: string): string {
  return `${lang}::${content.length}::${contentHash(content)}`;
}

function contentHash(content: string): string {
  // FNV-1a 32-bit — compact and deterministic for a cache key.
  let hash = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    hash ^= content.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

function rememberTokens(key: string, specs: readonly TokenSpec[]): void {
  TOKEN_CACHE.set(key, specs);
  if (TOKEN_CACHE.size > TOKEN_CACHE_MAX) {
    const oldest = TOKEN_CACHE.keys().next().value;
    if (oldest !== undefined) TOKEN_CACHE.delete(oldest);
  }
}

function tokensFromLines(
  lines: ReadonlyArray<ReadonlyArray<{ content: string; offset: number; variants: Record<string, { color?: string }> }>>,
): readonly TokenSpec[] {
  const out: TokenSpec[] = [];
  for (const line of lines) {
    for (const token of line) {
      const light = token.variants["github-light"]?.color;
      const dark = token.variants["github-dark"]?.color;
      if (!light && !dark) continue;
      out.push({
        content: token.content,
        offset: token.offset,
        light: light ?? "inherit",
        dark: dark ?? "inherit",
      });
    }
  }
  return out;
}

/** Render one fence's token specs as decorations at absolute positions. */
function fenceDecorations(pos: number, specs: readonly TokenSpec[]): Decoration[] {
  const decos: Decoration[] = [];
  for (const spec of specs) {
    const from = pos + 1 + spec.offset;
    const to = from + spec.content.length;
    if (to <= from) continue;
    decos.push(
      Decoration.inline(from, to, {
        class: "vr-code-token",
        style: `--shiki-light:${spec.light};--shiki-dark:${spec.dark};`,
      }),
    );
  }
  return decos;
}

interface FenceSite {
  node: ProseMirrorNode;
  pos: number;
  key: string;
  language: string;
  content: string;
}

/** Collect fence sites; the active (selection-containing) one comes first. */
function collectFenceSites(state: EditorState): FenceSite[] {
  const sites: FenceSite[] = [];
  const active = state.selection.$from.pos;
  state.doc.descendants((node, pos) => {
    if (node.type.name !== "code_fence") return true;
    const language = String(node.attrs.language ?? "");
    const content = node.textContent;
    sites.push({ node, pos, key: tokenKey(language || "text", content), language, content });
    return true;
  });
  const activeSite = sites.find((s) => s.pos <= active && active < s.pos + s.node.nodeSize);
  if (activeSite && sites.length > 1) {
    return [
      activeSite,
      ...sites.filter((s) => s !== activeSite),
    ];
  }
  return sites;
}

function isFenceInViewport(view: { nodeDOM: (pos: number) => Node | null | undefined }, pos: number): boolean {
  try {
    const dom = view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement)) return true;
    const rect = dom.getBoundingClientRect();
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    // Visible plus 400px prefetch — near-viewport fences highlight next.
    return rect.bottom >= -400 && rect.top <= vh + 400;
  } catch {
    return true;
  }
}

/** Build the full decoration set for the current doc, warming the cache for every fence. */
function buildDecorations(state: EditorState): DecorationSet {
  const decos: Decoration[] = [];
  for (const site of collectFenceSites(state)) {
    const cached = TOKEN_CACHE.get(site.key);
    if (cached) decos.push(...fenceDecorations(site.pos, cached));
  }
  return DecorationSet.create(state.doc, decos);
}

export function codeFenceHighlightPlugin(): Plugin<CodeFenceHighlightState> {
  let jobCounter = 0;
  return new Plugin<CodeFenceHighlightState>({
    key: codeFenceHighlightPluginKey,
    state: {
      init: (_config, state) => ({
        docSignature: docSignature(state),
        decorations: DecorationSet.empty,
      }),
      apply: (tr, value, _oldState, newState) => {
        const meta = tr.getMeta(HIGHLIGHT_META) as
          | { docSignature: string; decorations: DecorationSet }
          | undefined;
        if (meta && meta.docSignature === docSignature(newState)) {
          return { docSignature: meta.docSignature, decorations: meta.decorations };
        }
        if (tr.docChanged) return { ...value, docSignature: docSignature(newState) };
        return value;
      },
    },
    props: {
      decorations: (state) => {
        const value = codeFenceHighlightPluginKey.getState(state);
        if (value && value.docSignature === docSignature(state)) return value.decorations;
        return buildDecorations(state);
      },
    },
    view: (view) => {
      let cancelScheduled = () => {};
      const schedule = () => {
        cancelScheduled();
        const capturedState = view.state;
        const jobId = ++jobCounter;
        cancelScheduled = scheduleAfterPaint(() => {
          void (async () => {
            // Contract 14 §5.2.2 — viewport-gated highlighting. The active
            // fence and viewport/near-viewport fences are tokenized first;
            // off-screen fences are deferred to a later paint so cold mount
            // and typing are never blocked by off-screen work. One shared
            // viewport check (not one observer per block) is sufficient for
            // the current scale; an IntersectionObserver registry can replace
            // the rect check if per-frame cost grows.
            const sites = collectFenceSites(capturedState);
            const visibleSites: FenceSite[] = [];
            const offscreenSites: FenceSite[] = [];
            for (const site of sites) {
              if (TOKEN_CACHE.has(site.key)) continue;
              const active = capturedState.selection.$from.pos;
              const isActive = site.pos <= active && active < site.pos + site.node.nodeSize;
              if (isActive || isFenceInViewport(view, site.pos)) visibleSites.push(site);
              else offscreenSites.push(site);
            }
            if (visibleSites.length === 0 && offscreenSites.length === 0) return;
            const hl = await getHighlighter();
            // Visible / active first — this is the first useful paint.
            for (const site of visibleSites) {
              if (TOKEN_CACHE.has(site.key)) continue;
              if (jobId !== jobCounter) return;
              try {
                const lines = await hl.codeToTokensWithThemes(site.content, {
                  lang: site.language || "text",
                  themes: ["github-light", "github-dark"],
                  defaultColor: false,
                });
                const specs = tokensFromLines(
                  lines as unknown as Array<
                    Array<{ content: string; offset: number; variants: Record<string, { color?: string }> }>
                  >,
                );
                rememberTokens(site.key, specs);
              } catch {
                rememberTokens(site.key, []);
              }
            }
            // Publish visible decorations before touching off-screen work.
            if (jobId !== jobCounter) return;
            {
              const current = view.state;
              const decorations = buildDecorations(current);
              const tr = current.tr.setMeta(HIGHLIGHT_META, {
                docSignature: docSignature(current),
                decorations,
              });
              if (tr.docChanged === false) view.dispatch(tr);
            }
            // Off-screen fences only when spare scheduled work exists — they
            // must not delay the visible batch above.
            if (offscreenSites.length === 0) return;
            // Defer off-screen to next paint.
            await new Promise<void>((resolve) => {
              scheduleAfterPaint(() => resolve())();
            });
            for (const site of offscreenSites) {
              if (TOKEN_CACHE.has(site.key)) continue;
              if (jobId !== jobCounter) return;
              try {
                const lines = await hl.codeToTokensWithThemes(site.content, {
                  lang: site.language || "text",
                  themes: ["github-light", "github-dark"],
                  defaultColor: false,
                });
                const specs = tokensFromLines(
                  lines as unknown as Array<
                    Array<{ content: string; offset: number; variants: Record<string, { color?: string }> }>
                  >,
                );
                rememberTokens(site.key, specs);
              } catch {
                rememberTokens(site.key, []);
              }
            }
            if (jobId !== jobCounter) return;
            const current = view.state;
            const decorations = buildDecorations(current);
            const tr = current.tr.setMeta(HIGHLIGHT_META, {
              docSignature: docSignature(current),
              decorations,
            });
            if (tr.docChanged === false) view.dispatch(tr);
          })();
        });
      };
      return {
        update: (view, prevState) => {
          if (view.state.doc === prevState.doc) return;
          schedule();
        },
        destroy: () => {
          cancelScheduled();
        },
      };
    },
  });
}