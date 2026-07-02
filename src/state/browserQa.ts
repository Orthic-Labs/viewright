import { baseName, formatFromPath, type LoadedDocument, type ViewMeta } from "../documents/types";

const qaDocs: Record<
  string,
  { path: string; content: string; lastView?: LoadedDocument["lastView"]; viewMeta?: ViewMeta }
> = {
  md: {
    path: "D:\\ViewRight QA\\source-notes.md",
    lastView: "source",
    content: `# Source editor QA

This markdown file exists only in browser QA mode.

- The gutter should be subtle.
- Markdown source should remain readable.
- Find should navigate without leaving stale highlights.

\`\`\`ts
const product = "ViewRight";
console.log(product);
\`\`\`
`,
  },
  mdMermaid: {
    path: "D:\\ViewRight QA\\wide-mermaid.md",
    lastView: "preview",
    content: `# Media Console Mermaid QA

Visual Plan:

\`\`\`mermaid
flowchart LR
  ui["React/Vite UI"] --> shell["Tauri shell commands"]
  shell --> supervisor["Rust EngineSupervisor"]
  supervisor <--> protocol["media-console-protocol frames"]
  protocol <--> engine["media-console-engine sidecar"]
  engine --> core["media-console-core"]
  core --> store["manifest/job/artifact store"]
  engine --> runners["Rust-owned runner adapters"]
  runners --> providers["provider/runner boundaries"]
\`\`\`

The diagram above should scroll horizontally inside its card without clipping labels, nodes, or arrowheads.
`,
  },
  html: {
    path: "D:\\ViewRight QA\\local-preview.html",
    lastView: "interactive",
    content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>ViewRight HTML QA</title>
  <style>
    body { margin: 0; font-family: Inter, system-ui, sans-serif; color: #25221d; background: #faf7ef; }
    main { max-width: 760px; margin: 9vh auto; padding: 32px; border: 1px solid #ded4c2; background: white; }
    h1 { font-family: "Source Serif 4", Georgia, serif; font-size: 48px; margin: 0 0 12px; }
    code { color: #8f4d2e; }
  </style>
</head>
<body>
  <main>
    <h1>Local HTML preview</h1>
    <p>This page checks ViewRight's rendered preview and source drawer.</p>
    <p><code>data-mode="qa"</code> should be easy to read in source.</p>
  </main>
</body>
</html>
`,
  },
  txt: {
    path: "D:\\ViewRight QA\\scratch.txt",
    lastView: "preview",
    content:
      "Plain text QA\n\nThis surface should not show a source gutter.\nSpellcheck and find should still work.",
  },
  image: {
    path: "D:\\ViewRight QA\\sample.svg",
    content: `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#f7f3ec"/><circle cx="180" cy="180" r="96" fill="#1a6ed4"/><rect x="320" y="96" width="188" height="168" rx="18" fill="#16213f"/><text x="320" y="310" font-family="monospace" font-size="30" fill="#16213f">ViewRight image QA</text></svg>`,
    )}`,
  },
};

function qaDocKey(): keyof typeof qaDocs | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("doc") ?? "";
  return raw in qaDocs ? (raw as keyof typeof qaDocs) : null;
}

export function qaDialogPath(): string {
  return qaDocs[qaDocKey() ?? "md"].path;
}

export function qaInitialOpenPath(): string | null {
  const key = qaDocKey();
  return key ? qaDocs[key].path : null;
}

export function qaDocumentForPath(path: string): LoadedDocument | null {
  const doc = Object.values(qaDocs).find((entry) => entry.path === path);
  if (!doc) return null;
  return {
    path: doc.path,
    displayName: baseName(doc.path),
    format: formatFromPath(doc.path),
    content: doc.content,
    lastView: doc.lastView,
    viewMeta: doc.viewMeta,
    encoding: "UTF-8",
    fingerprint: { mtimeMs: 1, size: doc.content.length },
  };
}
