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
