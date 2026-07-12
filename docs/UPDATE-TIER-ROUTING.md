# Right Suite update-tier routing

The studio-level source of truth is `../docs/RIGHT-SUITE-UPDATE-TIER-ROUTING.md` from the `claude` workspace root. Do not fork the contract in this repo.

ViewRight uses the shared updater key and these canonical endpoints:

```json
"endpoints": [
  "https://api.spoares.com/v1/apps/viewright/releases/latest.json?platform={{target}}"
]
```

- Without eligible Pro authorization the endpoint returns the newest `patch` manifest.
- With eligible Pro authorization it returns the newest `patch` or `update` manifest.
- Do not split these into two Tauri endpoints: a `204` from the first endpoint stops lookup.
- Both tiers reference the same cumulative updater payload at the stable public R2 key.
- Publish only through `pnpm publish:<os> -- --tier patch|update` and the shared `tools/right-release` pipeline.
- Existing builds that still call `viewright.cc/releases/latest.json` remain supported by the legacy proxy until they age out.
