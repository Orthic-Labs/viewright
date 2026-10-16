# site/ — Legacy static snapshot (NOT the live site)

**This directory is a legacy static snapshot.** It is **not** production authority and is **not** served to users. The live marketing site is the Qwik SSR app on Hetzner (`~/sites/viewright/qwik`, PM2 process `viewright-site`); its source lives in the RightApps repo (moved out of this repo on 2026-06-28 by commit `a1cd2e2e`).

If you're a future agent or human reading `AGENTS.md` (which still mentions this file):
- Do **not** edit files here to "fix the site".
- Do **not** wire any build, deploy, or release script to this directory.
- Treat the files here as a historical reference for what the site used to look like under the retired Pages/Wrangler deploy model.

For the live site, see `docs/GO-TO-MARKET.md` and `docs/LICENSE-SERVER.md`. For site audit history, see `../docs/audit/SITE_AUDIT_2026-06-28.md` (describes pre-move work in `qwik/`, which now lives in the RightApps repo).