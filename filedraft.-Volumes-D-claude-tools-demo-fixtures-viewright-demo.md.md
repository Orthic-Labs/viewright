
One local app for Markdown, PDF, DOCX, HTML, text, and images.
Windows and Mac. Free, all features, forever.

> [!NOTE] Local-first by design
> Files are read from disk and stay on your machine. No account, no upload,
> no remote telemetry.

## The app zoo it collapses

| You'd normally open | ViewRight does |
| --- | --- |
| A Markdown editor | Rendered view you type directly into |
| A PDF viewer | Pages, thumbnails, rotate, fit, searchable text |
| Word, just to read a file | DOCX with styles and tables kept as written |
| A browser tab for local HTML | Renders it, links and assets and all |
| An image viewer | Crop, rotate, flip, adjust, text overlay, export |

Two honest limits: **PDF viewing is read-only**, and **DOCX editing is
experimental**.

## Measured on this machine

Each app quit, relaunched with one document, measured only once it had actually
rendered. Resident memory summed across every helper process.

| Opening | ViewRight | The usual tool |
| --- | --- | --- |
| A local HTML page | 84 MB | Chrome 1,122 MB · Safari 447 MB |
| This Markdown file | 74 MB | VS Code 1,105 MB · Obsidian 439 MB |
| A PDF | 100 MB | Adobe Acrobat 816 MB |

> [!TIP] Where the numbers came from
> HTML figures are the median of three runs. Resident memory counts shared pages
> once per helper process, so multi-process browsers and Electron apps are charged
> twice for some framework memory — read those figures as an upper bound. VS Code
> was measured showing source only, the cheaper of the two things it can do.

## Getting around

1. Open a folder or drop files onto the window.
2. Switch tabs with `Ctrl+Tab`, or jump straight to one with `Ctrl+1`–`Ctrl+9`.
3. Click `source` in the action bar to open the drawer beside the render.
4. Type in either side — they stay in sync.

## What it renders

Mermaid diagrams, inline and block maths, and syntax-highlighted code all render
in the same document.

```mermaid
flowchart LR
  A[Open a file] --> B{Format?}
  B -->|Markdown| C[Render + edit in place]
  B -->|PDF| D[Pages + thumbnails]
  B -->|DOCX| E[Styles preserved]
  B -->|HTML| F[Sandboxed render]
  B -->|Image| G[Crop, rotate, text]
```

Inline maths like $E = mc^2$ sits in the sentence, and a display block stands
on its own:

$$
\int_{0}^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

```ts
// Themes are plain tokens — swap the preset, the whole app follows.
const theme = themeById("obsidian-iris");
document.documentElement.dataset.theme = theme.mode;
```

## Find across everything

Search runs over every open tab at once, not just the front document. Match case
and whole-word are supported. Regex and filesystem-wide search are not built yet.
