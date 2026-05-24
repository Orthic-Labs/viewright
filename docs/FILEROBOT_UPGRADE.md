# Filerobot image-editor — currency tracking & upgrade

ReadRight's image editor is `react-filerobot-image-editor`, a **registry dependency** pinned to the
**React-18 line**: exactly `4.9.1` in [`package.json`](../package.json). (The 5.x line requires React
19; ReadRight is on React 18.)

## Why a custom check (it's not vendored like EigenPal)

Filerobot is a normal npm dependency, so Dependabot/Renovate *would* see it — but they'd propose the
npm `latest` dist-tag, which is currently a **5.x beta** that needs React 19. That's noise: it would
permanently report "behind." So the check tracks the latest **stable** version on the **pinned major
line (4.x)** instead, and reports a stable next-major (5.x) only as an informational React-19
migration note — never as "behind."

| Where | What runs | Effect |
|---|---|---|
| **Every PR / push** | `node scripts/check-filerobot-currency.mjs` in [CI](../.github/workflows/ci.yml) | Prints `pinned vs latest 4.x`. Informational — never fails the build. |
| **Weekly (Mon 09:00 UTC) + on-demand** | [`filerobot-currency.yml`](../.github/workflows/filerobot-currency.yml) | Opens/updates an issue if a newer **stable 4.x** is published. Idempotent. |

Run it yourself:

```bash
node scripts/check-filerobot-currency.mjs          # human summary
node scripts/check-filerobot-currency.mjs --json   # machine JSON
node scripts/check-filerobot-currency.mjs --check   # exit 1 if behind on the 4.x line
```

## Upgrading

- **Within 4.x:** bump the exact pin in `package.json`, then `pnpm install && pnpm test`, and dogfood
  the image editor (open/crop/rotate/filters/save).
- **To 5.x:** a deliberate migration — it requires upgrading the app to **React 19** first. Not
  auto-tracked; do it as its own project.

## The decision

Stay on the **pinned 4.x line** while ReadRight is on React 18. The check keeps us current on 4.x
without chasing the React-19 5.x line as false "behind" noise. Same detection-automated /
adoption-human-gated model as [EigenPal](EIGENPAL_UPGRADE.md).
