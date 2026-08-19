/**
 * Emits `dist/format-module-graph.json`: for every output chunk, the first-party modules it
 * contains plus its static and dynamic import edges.
 *
 * This exists because a chunk-NAME guard cannot prove format isolation. `packageChunk()` in
 * vite.config.ts returns undefined for ordinary first-party modules, and Rollup then splits them
 * automatically — so a Markdown module reaching the TXT path lands in some auto-named chunk that
 * no `format-*` check would ever look at. Reachability over the real graph is the only guard that
 * holds. See docs/format-architecture/01-PERFORMANCE-AND-RESOURCE-CONTRACT.md R2.
 */
export function formatModuleGraph({ fileName = "format-module-graph.json" } = {}) {
  return {
    name: "viewright-format-module-graph",
    apply: "build",
    generateBundle(_options, bundle) {
      const chunks = {};
      for (const [chunkFileName, output] of Object.entries(bundle)) {
        if (output.type !== "chunk") continue;
        chunks[chunkFileName] = {
          name: output.name,
          isEntry: output.isEntry,
          // Repo-relative first-party modules only; node_modules paths are noise for ownership
          // questions and bloat the artifact.
          modules: Object.keys(output.modules)
            .map((id) => id.replace(/\\/g, "/"))
            .map((id) => {
              const marker = id.lastIndexOf("/node_modules/");
              return marker === -1 ? id : id.slice(marker + 1);
            })
            .map((id) => {
              const cwd = process.cwd().replace(/\\/g, "/");
              return id.startsWith(cwd) ? id.slice(cwd.length + 1) : id;
            })
            .sort(),
          imports: [...output.imports].sort(),
          dynamicImports: [...output.dynamicImports].sort(),
        };
      }
      this.emitFile({ type: "asset", fileName, source: JSON.stringify({ chunks }, null, 2) });
    },
  };
}
