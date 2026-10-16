> Historical (2026-06-28). Current state: docs/GO-TO-MARKET.md.

# ViewRight Content, SEO, And Deployment Audit

Date: 2026-06-28
Site: https://viewright.cc/
Source audited at the time: `D:\Claude\viewright\qwik\src\routes\`
Production deploy target: Hetzner `~/sites/viewright/qwik`, pm2 process `viewright-site`

> **Status note (2026-07-02):** the Qwik site source (`qwik/`) was moved out of this repo to the
> RightApps repo on 2026-06-28 (commit `a1cd2e2e` "chore: remove marketing site from repo
> (moved to rightapps)"). The fixes described below were deployed to Hetzner and are now
> maintained in the RightApps repo, not here. This doc remains as the historical record of
> what was deployed on 2026-06-28 — the file paths under "Files Changed For Audit Fixes"
> refer to the pre-move locations. The referenced `site/README.md` was lost in the move and
> restored as a minimal legacy-snapshot stub on 2026-07-02.

## Executive Summary

ViewRight's Qwik SSR site is live on Hetzner and now matches the current launch model:

- the app is free with every feature forever
- paid licenses buy lifetime update access
- Personal is $39 standard / $29 founders / 3 devices
- Household is $59 standard / $39 founders / 5 devices
- checkout lives on `store.viewright.cc`
- RightApps owns commerce, license, update entitlement, release registration, and paid update delivery
- `site/` is a legacy static snapshot, not production authority

The stale version of this audit claimed the sitemap was empty and that `/docs/`, `/changelog/`, and
comparison pages were missing. Current Qwik SSR source and live checks show those claims are obsolete:
`sitemap.xml` has 30 URLs, and all of those routes exist.

The real launch risks were drift and thinness: old deployment docs still referenced the retired Pages
deploy path, `/checkout/` still rendered a TODO fallback, comparison pages were too thin, the blog index
had placeholder schema, and some public copy still used old pricing or old image-editing claims.

All audit changes listed below were implemented in this pass and deployed where they affect the live
Qwik site.

## Evidence Snapshot

- Working tip at start: `33d3bf50 docs: record windows installer r2 upload`
- Existing worktree was already dirty before this pass; unrelated user/agent changes were preserved.
- Current Qwik build: 30 SSG pages generated; public and built sitemap preflights passed.
- Live post-deploy smoke:
  - `/`, `/pricing/`, `/blog/`, `/compare/`, `/compare/viewright-vs-typora/`,
    `/compare/viewright-vs-adobe-acrobat/`, `/compare/viewright-vs-obsidian/`, `/sitemap.xml`: `200`
  - `/checkout/?plan=personal`: `302` to `https://store.viewright.cc/checkout?sku=VR-PERSONAL`
  - `/pricing/?utm=test` canonical: `https://viewright.cc/pricing/`
  - `/blog/` includes Blog JSON-LD
  - `/sitemap.xml`: 30 `<loc>` entries

Local SSG content measurements after fixes:

| Route | Words | Meta description | JSON-LD blocks |
|---|---:|---:|---:|
| `/` | 578 | 159 chars | 3 |
| `/pricing/` | 601 | 140 chars | 3 |
| `/blog/` | 463 | 118 chars | 2 |
| `/compare/` | 487 | 119 chars | 3 |
| `/compare/viewright-vs-typora/` | 481 | 133 chars | 2 |
| `/compare/viewright-vs-adobe-acrobat/` | 483 | 149 chars | 2 |
| `/compare/viewright-vs-obsidian/` | 458 | 143 chars | 2 |

## Priority Findings And Fixes

| Priority | Finding | Evidence | Fix |
|---|---|---|---|
| P0 | `/checkout/` was a 200 TODO fallback instead of the real buying path. | `qwik/src/routes/checkout/index.tsx` rendered a placeholder and comment to wire checkout later. | Added SSR `onGet` redirect to `store.viewright.cc/checkout`, preserving `sku` or mapping `plan=personal|household` to `VR-PERSONAL|VR-HOUSEHOLD`. |
| P0 | Deployment and license docs still described the retired Pages/Wrangler model. | `AGENTS.md`, `CLAUDE.md`, `docs/*`, `site/README.md`, scripts and nested waitlist package still contained old references. | Removed the top-level config, removed nested Wrangler tooling, rewrote the license/server and static-site docs, and documented Qwik SSR on Hetzner + RightApps authority. |
| P0 | Manual support/license tooling still wrote to the old KV path. | `scripts/mint-license.mjs` called `npx ... kv key put` and still said Personal = 2 devices. | Replaced with RightApps admin API client, 3-device Personal, 5-device Household, dry-run output, and `RIGHTAPPS_ADMIN_TOKEN`. |
| P0 | R2 upload script still depended on Wrangler. | `scripts/publish-r2-release.mjs` spawned an external R2 CLI command and required the old token. | Replaced upload path with direct S3-compatible R2 SigV4 requests using `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. |
| P1 | Comparison pages were too thin for competitor/search intent. | Live pre-fix probes showed ~219-231 words per comparison page. | Expanded compare hub and Typora/Acrobat/Obsidian pages with methodology, last-reviewed dates, decision guides, honest boundaries, and pricing/model context. |
| P1 | Blog index metadata/schema was weak. | Title was generic, description was short, and JSON-LD was `{}`. | Replaced title/meta and added Blog JSON-LD with post list. |
| P1 | Canonical URLs could include tracking/query parameters. | `RouterHead` used `loc.url.href`. | Canonical now uses origin + pathname only. |
| P1 | Pricing description was too long. | `/pricing/` meta description was 189 chars. | Shortened to 140 chars while preserving free app / one-time lifetime update model. |
| P1 | Public content still had stale product claims. | One blog said image editing was not supported; another FAQ avoided locked pricing. | Updated article body and FAQ schema to match current image editing and pricing model. |
| P1 | Live commerce verifier encoded the old route split. | It expected homepage not to be Qwik and checkout to render a page. | Updated it to expect Qwik SSR and a real checkout redirect. |
| P2 | `llms.txt` omitted new docs/changelog/comparison surfaces. | The file listed only core pages. | Added docs, changelog, compare hub, and individual comparison pages. |

## Competitor Research Notes

The public comparison pages intentionally avoid fake victory claims:

- Typora remains the sharper pure Markdown writing/editor environment.
- Adobe Acrobat remains the right product for PDF production, OCR, signatures, forms, conversion, and redaction.
- Obsidian remains the stronger knowledge-base/vault tool with backlinks, graph thinking, and plugins.
- ViewRight's differentiated job is mixed local files: Markdown, TXT, HTML, DOCX, images, and PDF reading in one local app.

Competitor/source pages checked:

- https://typora.io/
- https://support.typora.io/
- https://typora.io/releases/all
- https://store.typora.io/
- https://obsidian.md/
- https://obsidian.md/pricing
- https://obsidian.md/plugins
- https://help.obsidian.md/
- https://obsidian.md/changelog
- https://www.adobe.com/acrobat.html
- https://www.adobe.com/acrobat/pricing.html
- https://www.foxit.com/pdf-editor/
- https://www.gonitro.com/pdf-pro
- https://ia.net/writer

## Files Changed For Audit Fixes

Primary Qwik/site files:

- `qwik/src/components/router-head.tsx`
- `qwik/src/routes/checkout/index.tsx`
- `qwik/src/routes/pricing/index.tsx`
- `qwik/src/routes/blog/index.tsx`
- `qwik/src/routes/blog/what-to-look-for-document-app-windows/index.tsx`
- `qwik/src/routes/blog/one-app-for-all-document-formats-windows/index.tsx`
- `qwik/src/routes/compare/index.tsx`
- `qwik/src/routes/compare/viewright-vs-typora/index.tsx`
- `qwik/src/routes/compare/viewright-vs-adobe-acrobat/index.tsx`
- `qwik/src/routes/compare/viewright-vs-obsidian/index.tsx`
- `qwik/src/routes/privacy/index.tsx`
- `qwik/public/llms.txt`

Deployment/docs/tooling:

- `AGENTS.md`
- `CLAUDE.md`
- `docs/ARCHITECTURE.md`
- `docs/GO-TO-MARKET.md`
- `docs/LICENSE-SERVER.md`
- `docs/README.md`
- `docs/RIGHTAPPS-INTEGRATION.md`
- `site/README.md`
- `site/privacy/index.html`
- `state.md`
- `ROADMAP.md`
- `functions/api/licenses/issue.ts`
- `scripts/check-live-commerce-routes.mjs`
- `scripts/mint-license.mjs`
- `scripts/publish-r2-release.mjs`
- `workers/waitlist/package.json`
- `workers/waitlist/src/index.ts`
- deleted the top-level legacy deploy config
- deleted the nested waitlist legacy deploy config
- deleted stale `workers/waitlist/pnpm-lock.yaml`

## Verification

Passed locally:

- removed-deploy-term sweep -> no matches
- stale pricing/routing sweep for old founder price, old device-count, old store-pricing URL, and old cart wording -> no matches
- `pnpm --dir qwik typecheck`
- `pnpm --dir qwik build`
- `node --check scripts/publish-r2-release.mjs`
- `node --check scripts/mint-license.mjs`
- `node --check scripts/check-live-commerce-routes.mjs`
- `node scripts/mint-license.mjs --tier personal --email test@example.com --dry-run`
- `pnpm --dir workers/waitlist run typecheck`
- local built SSR smoke:
  - `/checkout/?plan=personal` -> `302 https://store.viewright.cc/checkout?sku=VR-PERSONAL`
  - `/pricing/?utm=test` canonical -> `https://viewright.cc/pricing/`
  - `/blog/` Blog schema -> present

Deployment:

- Built Qwik bundle uploaded to Hetzner as a compressed archive.
- Extracted into `~/sites/viewright/qwik` after guarded removal of only `dist/` and `server/`.
- Restarted pm2 process `viewright-site`.
- Updated the remote `~/sites/nginx/viewright.conf` comment to reflect Qwik SSR on Hetzner. No nginx reload was needed.

Passed live:

- `pnpm verify:live-commerce`
- Direct live probe: `/checkout/?plan=personal` -> `302 https://store.viewright.cc/checkout?sku=VR-PERSONAL`
- Direct live probe: comparison routes -> `200`
- Direct live probe: sitemap -> 30 URLs

Build warnings still present and unchanged:

- Qwik warns that `@qwik-client-manifest` import is deprecated.
- Vite warns that local font URLs remain runtime-resolved. This matches the existing known caveat about replacing temporary font mirrors/offline kits before public release.

## Remaining Non-Blocking Opportunities

These are not blockers for this audit pass:

- Add deeper platform pages such as `local document app for Windows`, `Markdown editor with PDF reader`, and `DOCX editor without Word`.
- Add a theme/gallery page once launch screenshots are final.
- Add more comparison pages only where there is real search intent and an honest product boundary.
- Keep installed/native desktop dogfood separate from site SEO; do not claim release readiness from this site pass alone.
