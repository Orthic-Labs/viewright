# ViewRight state

Updated 23 December 2026. This page says what is true today. Open work lives in [GitHub issues](https://github.com/bogusyogi/viewright/issues). Older entries are in git: `git show 6d6e9262:state.md`.

## Now

- Source is 0.1.167 on `main`. It is not packaged or published.
- Customers have macOS 0.1.123 and Windows 0.1.48 (read from the public update feed on 23 December 2026).
- The document workspace and most native logic now live in RightKit packages. This repository keeps what makes the app ViewRight: startup, settings pages, licence and update wiring, file grants, native windows, installers and legal text. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **The app cannot build yet.** `package.json` and `src-tauri/Cargo.toml` name RightKit versions that are merged but not published, so both lockfiles are out of date and `gate preflight .` fails on them. No other check fails.

## Next, in this order

1. RightKit publishes the named versions. This belongs to the RightKit chat.
2. Refresh `pnpm-lock.yaml` and both Cargo locks once RightKit has published the versions the manifests pin; the last to move, on 23 December, were `rightkit-daemon` 0.9.11, `rightkit-child-process` 0.5.20, `rightkit-control` 0.6.13, `rightkit-qa-host` 0.1.1, `@rightkit/app-update` 0.4.12, `@rightkit/react-shell` 0.9.4 and `@rightkit/platform-ui` 0.4.7.
3. Run `gate build . --workspace src-tauri`, then the journeys on the built app.
4. Run the checks marked "not run" in [docs/qa/ACCEPTANCE.md](docs/qa/ACCEPTANCE.md): all of Windows, the upgrade from the published versions, printing and native menus.
5. Package and publish when Adrian asks for the release.

## Rules for the next release

- Run `pnpm audit --prod` and compare the Rust locks with the RustSec list. The gate checks neither.
- Do not open 0.1.166 on a computer whose `%APPDATA%\ViewRight` holds a signing key, such as the Dell: its first launch copies that whole folder. Not yet checked in 0.1.167, where RightKit's `legacy_import` does this copy.
- An app version is sealed to one commit once it is packaged. 0.1.166 is used up.
- **Release condition:** the everyday macOS build is Apple silicon only, but the live feed serves Intel Macs (`darwin-x86_64`, 0.1.123). The next macOS release therefore also needs a separate Intel build, with its own updater entry, and a download at `ViewRight_universal.dmg` that runs on Intel: the website and installed apps link to it.
- **Moving the journeys to `viewright-dev`:** 31 Rust journey files (65 tests) still launch a `qa-native` build. The pages in `docs/qa/journeys/` replace them, run as `docs/qa/README.md` says. The pages now stand alone, with their sample files in `docs/qa/fixtures/`. Left: a way to restart the app inside a session (RightKit; steps on seven pages wait for it), run each page on the Mac and on Windows (#393), then delete `src-tauri/qa-e2e`, `qa-native` and its app code.
- `qa-native` and `src-tauri/qa-e2e` stay until `viewright-dev` is qualified on both platforms (#393). Windows journeys also wait on the credential snapshot (bogusyogi/rightkit#1552).

## Known limits

- The 18 audit findings kept on purpose, with reasons: [docs/audit/2026-12-23-release-audit-leftovers.md](docs/audit/2026-12-23-release-audit-leftovers.md).
- What each format can and cannot do: [docs/FEATURES.md](docs/FEATURES.md).
- A licence decides updates only; every feature is free. Renewal of a real paid licence has not been tested and needs Adrian's test licence.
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
