# ViewRight updates

ViewRight is free: every release is for everyone and no update request needs a key (25 December 2026).

## Where updates come from

The app reads `https://github.com/Orthic-Labs/viewright/releases/latest/download/latest.json` and downloads the installer from the same release (`src-tauri/src/update_host.rs`). It needs no server of ours. The manual download opens the newest release's page (`src/state/updates.ts`). A download is trusted for its signature by the suite's updater key, never for where it came from.

Builds up to 0.1.169 ask `api.orthiclabs.com` or older addresses instead, and do not see GitHub releases.

## Publication route

Adrian asks for each release by name. The app is then built, packaged and published from the Mac and the Dell. [Signing](SIGNING.md) has the packaging commands; `right-upload` then publishes the packed folder:

- `right-package.json` names the provider and repository. The tier is `patch`, because everything there is public.
- The release `v<version>` stays a draft, which nobody sees, until the Mac and Windows files are both in it.
- `right-upload` refuses a package with QA code in it.
- After publication, download the files from the release and compare their SHA-256 and signatures with the packed folders.
