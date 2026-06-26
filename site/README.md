# ViewRight Site Handoff

Static marketing site for ViewRight. This directory is the public web root.

## Current Site

- Root: `D:\Claude\viewright\site`
- Entry: `index.html`
- Public pages:
  - `/`
  - `/formats/`
  - `/markdown-reader/`
  - `/pdf-reader/`
  - `/docx-editor/`
  - `/local-first/`
  - `/blog/`
  - `/blog/*/`
  - `/downloads/`
  - `/privacy/`
  - `/terms/`
- Assets:
  - `assets/site.css`
  - `assets/site.js`
  - `assets/fonts/*`
  - `assets/hero-reading-atmosphere.webp`
  - `blog/blog.css`
  - `llms.txt`
  - `robots.txt`
  - `sitemap.xml`

This is a plain static HTML/CSS/JS site. No build step is required.

## Important Before Deploy

1. Do not expose the whole `D:\Claude\viewright` repo. Only publish `site/`.
2. Do not upload generated QA screenshots or scratch folders such as `_qa/` if present locally.
3. Confirm the production domain. The HTML currently uses `https://viewright.cc/` in canonical URLs and sitemap.
4. The newsletter forms POST to the Cloudflare Worker at `https://api.viewright.cc/waitlist` (source in `workers/waitlist/`), which stores signups in KV. A `mailto:hello@viewright.cc` fallback fires only if JS is disabled or the Worker is unreachable. Read signups with `cd workers/waitlist && npm run kv:list`. Confirmation emails are wired via Resend but stay inert until `RESEND_API_KEY` is set as a Worker secret.

## Cloudflare Pages Deploy

Use Cloudflare Pages, not Workers, unless Adrian explicitly asks to mirror HeardRight's `wrangler.toml` Workers-static setup.

There is no GitHub Actions deploy workflow in this repo. Direct deploy from the repo root with a
Pages-capable Cloudflare token; the R2 upload token is not enough.

```powershell
$env:CLOUDFLARE_API_TOKEN = [Environment]::GetEnvironmentVariable("CLOUDFLARE_PAGES_API_TOKEN", "User")
$env:CLOUDFLARE_ACCOUNT_ID = "03ae77ccd7a07bcbb2dcfde47fa7ba3a"
pnpm preflight:site
npx wrangler@4 pages deploy --branch main --commit-dirty=true
```

Smoke the token first with `npx wrangler@4 pages deployment list --project-name viewright`. Launch and
revenue context lives in `../docs/GO-TO-MARKET.md`.

## Cloudflare Pages Project Settings

Recommended Pages settings:

```text
Project name: viewright
Production branch: main
Framework preset: None
Build command: (empty)
Build output directory: site
Root directory: repo root
Environment variables: none
```

Do not configure this as a single-page app. This is a real multi-page static site with directory `index.html` files.

## Commerce Route Ownership

Pricing and checkout/cart are not owned by this static site in production.

Live commerce routes:

```text
https://viewright.cc/pricing/  -> Qwik RightApps store
https://viewright.cc/checkout/ -> Qwik RightApps checkout/cart
https://viewright.cc/cart/     -> no standalone route as of 2026-06-24
canonical commerce host        -> https://store.viewright.cc/
```

Files under `site/pricing/` and `site/checkout/` are legacy/fallback copies. They are not production authority while the Cloudflare commerce route is active.

Run `pnpm verify:launch` or, after a local `pnpm verify`, at least `pnpm verify:live-commerce` before launch smoke claims.

## Direct Upload Fallback

If GitHub Actions is unavailable, deploy from the repo root so Wrangler reads `wrangler.toml` and includes Pages Functions:

```powershell
npx wrangler@4 pages deploy --branch main --commit-dirty=true
```

Do not upload `site/` directly. All Right Suite Pages sites deploy from the repo root through `wrangler.toml`.

## Preflight Checks

Run the automated deploy preflight from `D:\Claude\viewright`:

```powershell
node site/preflight.mjs
# or: pnpm preflight:site
```

It scans the whole `site/` tree and exits non-zero if it finds QA artifacts (`_qa/`,
`.chrome*/`, `*.tmp`) or local-machine references (`D:\…`, `file://`, Unix home paths,
`localhost`/`127.0.0.1`) in any served asset. README and other markdown docs are not
served and are skipped.

Because `_qa/` is git-ignored and kept locally for QA, the preflight will fail against
the working tree. Deploy from a clean source — either a GitHub-connected Pages build
(which only sees committed files) or `git archive`, or pass `--exclude _qa --exclude '.chrome*'`
to rsync/wrangler. Run the preflight against that clean payload; it must pass before upload.

Manual browser checks before deploy:

- `site/index.html`
- `site/formats/index.html`
- `site/markdown-reader/index.html`
- `site/pdf-reader/index.html`
- `site/docx-editor/index.html`
- `site/local-first/index.html`
- `site/downloads/index.html`
- `site/privacy/index.html`
- `site/terms/index.html`

Check desktop and mobile widths. The hero comparison is the fragile part.

## Post-Deploy Checks

Open these URLs on the Cloudflare Pages preview and then on the custom domain:

```text
/
/formats/
/markdown-reader/
/pdf-reader/
/docx-editor/
/local-first/
/downloads/
/privacy/
/terms/
/robots.txt
/sitemap.xml
```

Confirm:

- Navigation works across every page.
- Fonts load from `/assets/fonts/`.
- The hero image loads from `/assets/hero-reading-atmosphere.webp`.
- The Markdown/HTML source switcher works.
- Mobile hero uses the source switcher without horizontal overflow.
- Canonical URLs match the final domain.
- Newsletter CTA behavior is intentional.
- `https://viewright.cc/pricing/` and `/checkout/` resolve to the Qwik RightApps store, not the static fallback files.

## Notes For Claude

Adrian asked for this to be similar to HeardRight in spirit: a small static public site, with private product docs kept out of the deployed web root.

Do not move app docs, product plans, screenshots, or internal notes into `site/`.

If you need to change copy or design, edit the static files directly. There is no bundler and no framework here.
