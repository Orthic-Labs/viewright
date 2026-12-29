# ViewRight state

Updated 29 December 2026. This page says what is true today. Open work lives in [GitHub issues](https://github.com/Orthic-Labs/viewright/issues). Older entries are in git: `git show 6d6e9262:state.md`.

## Now

- Source and live release are `0.1.170` (`5700c759`, PR `#411`) on `Orthic-Labs/viewright` `main` (Apache-2.0 open source, free, updates included; legacy licensing removed).
- Public installers and updater manifest live on [GitHub Releases (`v0.1.170`)](https://github.com/Orthic-Labs/viewright/releases/tag/v0.1.170) (`ViewRight_aarch64.dmg`, `ViewRight.app.tar.gz`, `ViewRight_x64-setup.exe`, `latest.json` with `darwin-aarch64` and `windows-x86_64` minisign signatures) and on Homebrew (`brew install --cask orthic-labs/tap/viewright`, `Orthic-Labs/homebrew-tap`).
- **Two CI workflows are live on `Orthic-Labs/viewright`:**
  - `.github/workflows/dev-qa.yml` (`pull_request` / `workflow_dispatch`): builds unsigned `viewright-dev` + `right-ctl` + Go journeys on `macos-26` and `windows-2025`, runs frontend checks/tests, `go vet`, `go test ./functions ./fixture`, all E2E journeys + RSS memory soak (`TestMemorySoakDoesNotLeakAcrossDocumentCycles`), and uploads workflow artifacts only (never Releases).
  - `.github/workflows/build-release.yml` (`workflow_dispatch` on `main`): builds shipped `viewright` + `viewright-cli` without the QA harness, scans binaries for QA markers, and uploads `built-mac.tar.gz` / `built-windows.tar.gz` to draft release `built-<full-sha>` for `bogusyogi/rightkit/.github/workflows/release-app.yml`.
- **CI & release verification (`v0.1.170`, `5700c759`):**
  - `Dev QA` CI run `52454324334`: `mac` `66/66` pass (`2` AppKit non-key-window `Cmd+C/V` clipboard tests reported `not run` on headless `macos-26`), `windows` `68/68` pass.
  - Memory soak receipts (`Dev QA` run `52438006645` / `498b3ec3`): Mac peak PDF RSS `134.0 MiB` (`-1.1 MiB` growth); Windows peak PDF RSS `747.0 MiB` (host `+0.1 MiB`, tree `+18.6 MiB`); both under the `1 GiB` ceiling.
  - `Build Clean Release` run `52461600107`: pass (`mac` + `windows`). RightKit macOS sign/notarize/upload run `52465124181`: pass; Windows signed and uploaded on Dell.
  - **Installed end-to-end verification (`v0.1.169 -> v0.1.170`):**
    - **macOS:** clean remove, direct DMG install (`0.1.169`), `brew install --cask orthic-labs/tap/viewright`, `brew upgrade --cask viewright` (`0.1.170`), `codesign` / `spctl` (`Notarized Developer ID`, `6KLGD3LLKF`), `viewright-cli --version` (`0.1.170`) all pass. Automated UI click of `Install & relaunch` inside shipped macOS app was blocked by macOS Accessibility TCC (`AXIsProcessTrusted: false`).
    - **Windows (Dell):** clean remove, fresh `v0.1.169` install, live in-app update (`0.1.169 -> 0.1.170` via GitHub Releases `latest.json`, `18s`), `Authenticode: Valid`, `viewright-cli --version` (`0.1.170`) on user `PATH` in fresh `cmd`/PowerShell, clean uninstall removing both binaries and `%LOCALAPPDATA%\ViewRight` from user `PATH`, clean reinstall from public `ViewRight_x64-setup.exe`, and `winget validate` on `OrthicLabs.ViewRight` `0.1.170` manifests all pass (`winget-pkgs` submission blocked on Microsoft CLA).

## Next, in this order

1. Complete RightKit suite-QA migration (Slice S12, coordinated with `qaboss`) and shared RightKit pin refresh (`rightkit-tauri-shell 0.10.0`, `rightkit-qa-host 0.2.0`).
2. Fix `#410` (Windows `<5s` `localStorage` draft flush loss on hard stop) and `#412` (PDF restored page drift `7 -> 4` across startup resize) in `@rightkit/document-workspace`.
3. Submit validated `OrthicLabs.ViewRight` winget manifests after Adrian signs Microsoft's `winget-pkgs` CLA (`#386`).

## Rules for the next release

- Run `pnpm audit --prod` and compare the Rust locks with the RustSec list. The gate checks neither.
- Do not open 0.1.166 on a computer whose `%APPDATA%\ViewRight` holds a signing key, such as the Dell: its first launch copies that whole folder. Keep updater keys outside `%APPDATA%\ViewRight`.
- An app version is sealed to one commit once it is packaged. 0.1.166 is used up.
- **Packaging scope (27 Dec 2026):** Apple silicon (`aarch64-apple-darwin`) only for this macOS release (Intel macOS deferred per Adrian's decision); Windows `x86_64-pc-windows-msvc` NSIS installer.
- **Journeys:** 68 Go tests in `qa/go/journeys` (including `TestMemorySoakDoesNotLeakAcrossDocumentCycles`) drive `viewright-dev` through `rightctl.Suite` (`docs/TESTING.md`).

## Known limits

- The 18 audit findings kept on purpose, with reasons: [docs/audit/2026-12-23-release-audit-leftovers.md](docs/audit/2026-12-23-release-audit-leftovers.md).
- What each format can and cannot do: [docs/FEATURES.md](docs/FEATURES.md).
- ViewRight is free, updates included (25 December 2026); legacy licensing code is removed on `main`.
- Installed PDF memory is not yet re-measured on the signed release binary with heavy real PDFs + accurate Vision OCR (`#62`; CI dev-build 50-page soak peaks at `134.0 MiB` Mac / `747.0 MiB` Windows).
- Files saved by the current Word editor have not been opened in Microsoft Word.

## Release records

| Version | Platform | Date | Commit | SHA-256 | Published |
|---|---|---|---|---|---|
| 0.1.170 | macOS DMG (`aarch64`) | 29 Dec 2026 | `5700c759` | `5e5f7ef7fd632de1f738f7469fe8748a17a8662d77e33a3f764a0dc177c5556f` | Yes, live now (GitHub Releases + Homebrew) |
| 0.1.170 | Windows installer (`x64`) | 29 Dec 2026 | `5700c759` | `0246d16ef3c0abe930f48af44f319e5faeef219fc733f1641bc1550f0c45b9b8` | Yes, live now (GitHub Releases) |
| 0.1.169 | macOS DMG (`aarch64`) | 29 Dec 2026 | `8334d7f3` | GitHub Releases `v0.1.169` | Yes, replaced by `0.1.170` |
| 0.1.169 | Windows installer (`x64`) | 29 Dec 2026 | `8334d7f3` | GitHub Releases `v0.1.169` | Yes, replaced by `0.1.170` |
| 0.1.166 | macOS DMG | 23 Dec 2026 | `9e87b043` | `93ae483d3b4ce7ee3ddd7df215fa8bca3ce8f9f9c252257af915a9f457e563df` | No |
| 0.1.166 | Windows installer | 23 Dec 2026 | `9e87b043` | `941d8f552c229ec43a68f3b269675cc0bcf60f74b838947b7edc18b856b179ef` | No |
| 0.1.123 | macOS | 19 Sep 2026 | `c9034ccb` | not recorded here | Yes, live now |
| 0.1.111 | macOS DMG | 28 Aug 2026 | `cfa7677c` | `5a2e93bbcbb0a5c6e5929a16a265407be7cffe41a0107101fca449f963b5513b` | Yes, replaced |
| 0.1.48 | Windows installer | 29 Jul 2026 | `8aec77b7` | in the old log | Yes, live now |

Releases before these are in the old log.
