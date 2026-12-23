# RightKit exceptions

`.rightkit/ownership-exceptions.json` is the machine register. It is empty today (`"exceptions": []`, checked 2026-12-23).

Placement rule: app-specific means product domain logic and product presentation only. Code that a RightKit package also covers stays in ViewRight only when the owner lacks a capability the app needs. Otherwise the code moves to the owner.

Checked 2026-12-23 against the pins in `src-tauri/Cargo.toml` (`rightkit-tauri-shell =0.8.23`, `rightkit-logs =0.4.7`, `rightkit-device =0.5.3`, `rightkit-license =0.3.6`, `rightkit-qa =0.10.31`) and against RightKit main source at `/Volumes/D/claude/rightkit/crates` and `/Volumes/D/claude/rightkit/packages`.

## Live rows

| File and function | RightKit owner | Why it stays (owner gap, RightKit file:line) | Issue |
|---|---|---|---|
| `src-tauri/src/logs.rs` `install`, and the renderer clear that calls it | `rightkit-tauri-shell` (`logs_commands`) | Clear does not drain the writer first. `LogsRuntime::clear` calls `store.clear()` with no sink set (`rightkit-tauri-shell/src/logs_commands.rs:750-758`). `rightkit_logs_clear` adds no flush (`logs_commands.rs:1051-1059`). `flush` exists (`logs_commands.rs:642`) but is not called before clear. `logs.rs` sets no `LogsConfig::sink`. | bogusyogi/rightkit#1055 |
| `public/boot.js` (early show of the hidden main window; ink read) | `rightkit-tauri-shell` (window show), `@rightkit/theme` (`themeBootScript`) | Early show: the host profile turns show-on-ready off (`rightkit-tauri-shell/src/lib.rs:1051-1054`), so the app shows the window itself. Preset ink: `ThemeBootOptions` carries only light, dark and system choice (`rightkit/packages/theme/src/runtime.ts:91-107`). `boot.js` reads the ink that `@rightkit/document-core` stores (`packages/document-core/src/settings/settings.tsx:278`). | bogusyogi/rightkit#988 |

## Links from pages open as tabs

`src-tauri/src/context_menu.rs` `route_new_windows_to_tabs`. Not an exception. The routing is the shell's `windows::route_new_windows_with` (`rightkit-tauri-shell/src/windows.rs:338`), used by the app since the 0.8.x pin. The app keeps only its closure: http(s) URLs go to the `viewright:open-url` event, which opens a tab. That is product behaviour.

## Licence pre-release gates

`src-tauri/src/license_host.rs` configures `rightkit-tauri-shell` (`license`, `update`, `update-license`) and `rightkit-license` (`client`, `update-auth`). These gates must be proven before a release ships the licence and update changes. They are not provable without a compile or a real paid token.

1. Real paid token, end to end: manifest check, private artifact download and licence-bound install. Confirm the private artifact host and path match the contract's for viewright (`suite_api::artifact_hosts("viewright")`, `artifact_path_prefix("viewright")`: the public R2 host and `/viewright`) or fix them in the contract: `UpdateAuthConfig` allows a single prefix, and a host listed as both check and artifact is treated as a check host (Bearer = activation token, not the signed token). A mismatch fails closed (paid installs refused).
2. No redirect: the shell updater and the licence client refuse every redirect (`rightkit-tauri-shell/src/update/tauri_transport.rs:229-230`, `rightkit-license/src/client/types.rs:421`). Confirm neither `api.orthiclabs.com` nor the artifact route redirects.
3. Headers: the native check sends only `Authorization` (update_auth.rs:425, line not rechecked 2026-12-23). The retired renderer also sent `X-ViewRight-App` and `X-ViewRight-Device`. Confirm `api.orthiclabs.com` accepts a paid check without them.
4. Keychain prompts: the client reads the record and clock under its own lock through interactive stores, and a startup check reads the licence record (update.rs:901). Verify prompt behaviour on unsigned macOS dev builds and on a signed build; a prompt can hold the lock and callers then see `busy`.
5. One-way record upgrade: the first native write rewrites the item as `{"rkv":1,...}`. An older ViewRight cannot parse it ("stored update license is malformed"). Rollback of the app is key re-entry; the clock ledger stays readable by older builds. No safe backup exists (tokens). Server re-activation per device must be idempotent: unverified.
6. Compile: the shell `update` and `update-license` modules and `tauri-plugin-updater` under the pinned shell (`=0.8.23`) have not been compiled in ViewRight since the pin moved.
7. Relaunch after install: the shell offers `rightkit_update_relaunch` (`rightkit-tauri-shell/src/update.rs:379`). Confirm the renderer calls it, or keeps `@tauri-apps/plugin-process` `relaunch` with `process:allow-restart`.
8. Trial: `rightkit_license_request_trial` exists natively; the `/v1/licenses/trial` route for `app: viewright` is unverified. Add no UI before checking.
9. Behaviour change: a non-Pro token now activates and is stored; updates are refused as `tierIneligible`. The UI reads `view.tier`.

## Update and licence block

`src/settings/sections/UpdateLicenseBlock.tsx` renders `licenseSection()` from `@rightkit/settings-ui` (`rightkit/packages/settings-ui/src/sections.tsx:560`) over the native client. The package now covers the trimmed key, the loading gate and change re-read (`sections.tsx:486`), and a plan function that receives the licence state (`LicenseOptions.plan`, `sections.tsx:382`). What remains is ViewRight's label map, its disabled-build and failure notices, and its non-Pro wording. That is product presentation, so the file is not an exception.

## QA helpers

`src-tauri/qa-e2e/tests/common/mod.rs` is the journey helper module. The owner is `rightkit-qa`. `click_until` and `point_of_js` are re-exported from `rightkit_qa::journey` (`rightkit/crates/rightkit-qa/src/journey.rs:69, 84`), and `point_of_js` scrolls into view and matches a normalised suffix. `accept_legal_gate` has an owner helper, `Control::pass_legal_gate` (`rightkit/crates/rightkit-qa/src/control.rs:2254`). Neither is an exception. `active_tab_ends_with` is a predicate over ViewRight's own DOM (`data-vr-tab-path`) and stays as app test code.
