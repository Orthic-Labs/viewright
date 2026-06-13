# Cloudflare Pages Deploy

ViewRight's public website lives in `site/`. The desktop app source, docs, vendor packages, and build artifacts are not deployed.

## Current Deploy Path

GitHub Actions deploys the static site to the existing Cloudflare Pages project:

```text
push to main
  -> .github/workflows/site-deploy.yml
  -> node site/preflight.mjs
  -> npx wrangler@4 pages deploy --branch main     # config-driven (reads wrangler.toml)
  -> Cloudflare Pages production deploy (static site/ + functions/ + LICENSES KV binding)
```

The deploy is **config-driven** via the root `wrangler.toml` (`pages_build_output_dir = "site"` plus the
`LICENSES` KV binding). That single command publishes the static `site/` assets AND the `functions/`
license Pages Functions with KV attached. Do not pass a positional directory or `--project-name` — they
come from `wrangler.toml`. The `CLOUDFLARE_API_TOKEN` must have **Pages:Edit + Workers KV Storage:Read**.
See [LICENSE-SERVER.md](LICENSE-SERVER.md).

The workflow also supports manual runs from GitHub Actions via `workflow_dispatch`.

## Required GitHub Secrets

Repository: `adrdsouza/viewright`

Required Actions secrets:

```text
CLOUDFLARE_API_TOKEN
CLOUDFLARE_ACCOUNT_ID
```

The account ID currently used for ViewRight Pages is:

```text
03ae77ccd7a07bcbb2dcfde47fa7ba3a
```

The Cloudflare token must be allowed to deploy Pages projects in that account. Keep it as a GitHub Actions secret, never in source.

## Setting The Secrets

Manual path:

```text
GitHub -> adrdsouza/viewright -> Settings -> Secrets and variables -> Actions -> New repository secret
```

Add both `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

Codex/API path:

To let Codex create or rotate these secrets through the GitHub REST API, the local `GH_TOKEN` must be a fine-grained GitHub token with:

```text
Repository access: Only select repositories -> adrdsouza/viewright
Repository permissions:
  Actions: Read and write
  Secrets: Read and write
  Contents: Read-only
  Metadata: Read-only
```

If the token can authenticate as the user but cannot see `adrdsouza/viewright`, GitHub returns `404` for private repo API calls and Codex cannot set secrets or trigger workflows.

Local agent access:

```powershell
$env:GH_TOKEN = [Environment]::GetEnvironmentVariable("GH_TOKEN", "User")
$env:GITHUB_TOKEN = $env:GH_TOKEN
```

Agents may use that token for GitHub REST API calls against `adrdsouza/viewright`, including workflow dispatch/status and encrypted Actions secret updates. Agents must never print or store the token value.

## What Gets Published

Only this directory is uploaded:

```text
site/
```

The workflow runs `site/preflight.mjs` first. It fails the deploy if served files contain local machine paths, localhost URLs, QA scratch folders, or temporary artifacts.

## What Is Separate

The waitlist API is a Cloudflare Worker at:

```text
https://api.viewright.cc/waitlist
```

That Worker is not deployed by the Pages workflow. Its source and KV setup are handled separately.

## Manual Fallback

From the repo root:

```powershell
node site/preflight.mjs
npx wrangler@4 pages deploy --branch main
```

Use the manual command only from a clean repo state. It uploads the local `site/` folder plus the
`functions/` Pages Functions exactly as they exist on disk, with the `LICENSES` KV binding from
`wrangler.toml`.
