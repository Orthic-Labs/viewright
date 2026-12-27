# ViewRight state

Updated 27 December 2026. This page says what is true today. Open work lives in [GitHub issues](https://github.com/Orthic-Labs/viewright/issues). Older entries are in git: `git show 6d6e9262:state.md`.

## Now

- Source is `0.1.168` on `Orthic-Labs/viewright` `main` (Apache-2.0 open source, free, updates included; legacy licensing removed). Packaging and R2 dry-run sealing are next.
- Customers have macOS 0.1.123 and Windows 0.1.48 (read from the public update feed on 23 December 2026).
- The document workspace and most native logic now live in published RightKit packages (`rightkit-tauri-shell@0.9.6`, `@rightkit/document-workspace@0.4.4`, `rightkit-qa-host@0.1.5`, `@rightkit/release@0.6.120-rc.56`, `rightkit-pdf@0.4.0`, `rightkit-docs@0.1.11`, `rightkit-document-workspace@0.4.2`). This repository keeps what makes the app ViewRight: startup, settings pages, update wiring, file grants, native windows, installers and legal text. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **All 5 workspaces build and pass checks on Mac (`9d31f3ed`)**, `pnpm audit --prod` passes (0 vulns), `cargo-audit` passes (0 vulns, 11 allowed warnings), and `right-release doctor` passes on both Mac and Windows.
- **Journeys (`qa/go/journeys` via `rightctl.Suite` + `viewright-dev`):**
  - **Mac (`9d31f3ed`):** `62/62` non-clipboard journeys **pass** in one `Suite` run (`336.86 s`, zero failures, zero sleeps; 4 clipboard journeys `not run` without `VIEWRIGHT_QA_CLIPBOARD=1`), plus `SIGTERM` and macOS Dock Quit dirty-tab guard **pass**.
  - **Windows (`4a3c8760`–`9d31f3ed`):** `66/66` journeys (including all 4 clipboard journeys) **pass** cumulatively; `9d31f3ed` verified `WM_CLOSE` clean exit (`0.12 s`) and hidden QA window (`vis=False`). Upstream `right-ctl` Windows `EnumWindows` `WM_CLOSE` hang on `Tao Thread Event Target` reported to RightKit.

## Next, in this order

1. Build, package, sign and notarize `0.1.168` on Mac (Apple silicon `aarch64-apple-darwin` per Adrian's decision) and Windows (`x86_64-pc-windows-msvc`).
2. Run macOS old-to-new upgrade smoke (`0.1.165` -> `0.1.168`) and `right-release publish-update --tier patch --dry-run` on both hosts.
3. Present both sealed `0.1.168` release IDs and SHA-256 hashes to Adrian for explicit live R2 publish approval.

## Rules for the next release

- Run `pnpm audit --prod` and compare the Rust locks with the RustSec list. The gate checks neither.
- Do not open 0.1.166 on a computer whose `%APPDATA%\ViewRight` holds a signing key, such as the Dell: its first launch copies that whole folder. Keep updater keys outside `%APPDATA%\ViewRight`.
- An app version is sealed to one commit once it is packaged. 0.1.166 is used up.
- **Packaging scope (27 Dec 2026):** Apple silicon (`aarch64-apple-darwin`) only for this macOS release (Intel macOS deferred per Adrian's decision); Windows `x86_64-pc-windows-msvc` NSIS installer.
- **Journeys:** 66 Go tests in `qa/go/journeys` drive signed release-profile `viewright-dev` through `rightctl.Suite` (`docs/TESTING.md`).

## Known limits

- The 18 audit findings kept on purpose, with reasons: [docs/audit/2026-12-23-release-audit-leftovers.md](docs/audit/2026-12-23-release-audit-leftovers.md).
- What each format can and cannot do: [docs/FEATURES.md](docs/FEATURES.md).
- ViewRight is free, updates included (25 December 2026); legacy licensing code is removed on `main`.
- Installed PDF memory is not proven to stay below 1 GiB (#62).
- Files saved by the current Word editor have not been opened in Microsoft Word.

## Release records

| Version | Platform | Date | Commit | SHA-256 | Published |
|---|---|---|---|---|---|
| 0.1.166 | macOS DMG | 23 Dec 2026 | `9e87b043` | `93ae483d3b4ce7ee3ddd7df215fa8bca3ce8f9f9c252257af915a9f457e563df` | No |
| 0.1.166 | Windows installer | 23 Dec 2026 | `9e87b043` | `941d8f552c229ec43a68f3b269675cc0bcf60f74b838947b7edc18b856b179ef` | No |
| 0.1.123 | macOS | 19 Sep 2026 | `c9034ccb` | not recorded here | Yes, live now |
| 0.1.111 | macOS DMG | 28 Aug 2026 | `cfa7677c` | `5a2e93bbcbb0a5c6e5929a16a265407be7cffe41a0107101fca449f963b5513b` | Yes, replaced |
| 0.1.48 | Windows installer | 29 Jul 2026 | `8aec77b7` | in the old log | Yes, live now |

Releases before these are in the old log.
