fn main() {
    const ACTIVE_DEV_CONFIG: &str = "../.cache/tauri-dev/tauri.dev.active.json";

    println!("cargo:rerun-if-changed=tauri.conf.json");
    println!("cargo:rerun-if-changed=tauri.windows.conf.json");
    println!("cargo:rerun-if-changed=tauri.macos.conf.json");
    println!("cargo:rerun-if-changed=tauri.linux.conf.json");
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!("cargo:rerun-if-changed=icons/icon.icns");
    println!("cargo:rerun-if-changed=icons/icon.png");
    println!("cargo:rerun-if-changed=../shared/document_formats.tsv");
    println!("cargo:rerun-if-changed={ACTIVE_DEV_CONFIG}");

    // Managed RightKit builds do not inherit TAURI_CONFIG from Tauri CLI. Restore the selected
    // per-run dev URL from a watched file so cached builds cannot silently connect to an old Vite.
    if std::env::var_os("CARGO_FEATURE_DEV_NATIVE").is_some() {
        if let Ok(config) = std::fs::read_to_string(ACTIVE_DEV_CONFIG) {
            let compact_config = config.replace(['\r', '\n'], "");
            std::env::set_var("TAURI_CONFIG", &compact_config);
            println!("cargo:rustc-env=TAURI_CONFIG={compact_config}");
        }
    }

    emit_feature_cfgs();

    // Declare the application ACL manifest: every app command (ViewRight's and the shell's
    // `rk_shell_*`) needs an `allow-<command>` permission from a capability, so a webview that no
    // capability names (the HTML DevTools content window) can invoke none of them. The shell's
    // DevTools gate refuses content webviews unless the app declares this. Keep in sync with
    // `invoke_handler` in src/lib.rs and with capabilities/default.json.
    // The PDF benchmark commands exist only in the debug `bench-native` build; a release build
    // declares, registers and grants none of them.
    let commands: &'static [&'static str] =
        if std::env::var_os("CARGO_FEATURE_BENCH_NATIVE").is_some() {
            Box::leak(
                APP_COMMANDS
                    .iter()
                    .chain(BENCH_COMMANDS)
                    .copied()
                    .collect::<Vec<_>>()
                    .into_boxed_slice(),
            )
        } else {
            APP_COMMANDS
        };
    let attributes = tauri_build::Attributes::new()
        .app_manifest(tauri_build::AppManifest::new().commands(commands));
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}

/// Commands compiled and granted only with the debug `bench-native` feature (see
/// `src/pdf_bench.rs`, `src/lib.rs`).
const BENCH_COMMANDS: &[&str] = &[
    "pdf_bench_reset",
    "pdf_bench_stop",
    "pdf_bench_activate_foreground",
    "pdf_bench_stream_stats",
    "pdf_bench_process_memory",
    "pdf_bench_write_result",
    "pdf_bench_clear_results",
];

const APP_COMMANDS: &[&str] = &[
    "rk_shell_open_external",
    "rk_shell_ready",
    "rk_shell_status",
    "rk_shell_window",
    "rk_shell_open_window",
    "rk_shell_set_tray",
    "rk_shell_set_menu_item_enabled",
    "rk_shell_autostart",
    "rk_shell_open_login_items_settings",
    "rk_shell_clipboard_read",
    "rk_shell_clipboard_write",
    "rk_shell_engine_call",
    "rk_shell_engine_call_tagged",
    "rk_shell_engine_status",
    "rk_shell_traffic_lights",
    "rk_shell_quit",
    "rk_shell_finish_quit",
    "rk_shell_capabilities",
    "rk_shell_set_theme",
    "rk_shell_notify",
    "rk_shell_notify_status",
    "rk_shell_notify_clear",
    "rk_shell_badge",
    "rk_shell_set_dnd",
    "rk_shell_presence",
    "rk_shell_presence_prefs",
    "rk_shell_presence_probe",
    "rk_shell_presence_evaluate",
    "rk_shell_idle_status",
    "rk_shell_idle_note",
    "rk_shell_path_require",
    "rk_shell_path_revoke",
    "rk_shell_path_grant_recent",
    "rk_shell_path_regrant_saved",
    "rk_shell_stream_grant",
    "rk_shell_recovery_save",
    "rk_shell_recovery_load",
    "rk_shell_recovery_clear",
    "rk_shell_clipboard_item",
    "rk_shell_site_grant",
    "rk_shell_site_revoke",
    "rightkit_preview_register",
    "rightkit_preview_revoke",
    "rightkit_preview_revoke_all",
    "rk_shell_open_paths_ready",
    "rk_shell_associations_status",
    "rk_shell_associations_set",
    "rk_shell_open_default_apps",
    "rightkit_license_status",
    "rightkit_license_activate",
    "rightkit_license_refresh",
    "rightkit_license_deactivate",
    "rightkit_license_request_trial",
    "rightkit_update_check",
    "rightkit_update_status",
    "rightkit_update_download",
    "rightkit_update_install",
    "rightkit_update_cancel",
    "set_native_menu_state",
    "persistence_status",
    "open_file_dialog",
    "save_file_dialog",
    "grant_known_file_token",
    "open_linked_document",
    "regrant_saved_target",
    "read_document",
    "write_document",
    "write_document_base64",
    "copy_document",
    "read_relative_asset",
    "read_relative_script",
    "grant_relative_file",
    "grant_site_root",
    "revoke_site_root",
    "choose_site_root",
    "save_markdown_asset",
    "commit_markdown_asset",
    "rollback_markdown_asset",
    "index_markdown_folder",
    "inspect_markdown_resources",
    "edit_image_external",
    "reveal_in_file_explorer",
    "list_system_fonts",
    "list_recent",
    "clear_recent",
    "is_pinned_path",
    "toggle_pin",
    "list_pins",
    "toggle_pin_dir",
    "record_recent",
    "save_view_state",
    "save_session",
    "load_session",
    "clear_session",
    "purge_user_paths",
    "settings_get",
    "settings_set",
    "watch_file",
    "watch_files",
    "revoke_path",
    "list_sibling_images",
    "explorer_locations",
    "explorer_list_dir",
    "explorer_watch_dir",
    "explorer_unwatch_dir",
    "explorer_reveal",
    "file_fingerprint",
    "inspect_pdf_page",
    "ocr_page",
    "ocr_available",
    "list_pdf_fonts",
    "compose_pdf_preview",
    "prepare_pdf_save",
    "commit_pdf_save",
    "rightkit_pdf_open",
    "rightkit_pdf_update",
    "rightkit_pdf_state",
    "rightkit_pdf_close",
    "rightkit_pdf_suspend",
    "rightkit_pdf_find",
    "rightkit_pdf_print",
    "rk_shell_print",
    "open_print_preview_window",
    "take_print_preview_payload",
    "rightkit_logs_write",
    "rightkit_logs_collect",
    "rightkit_logs_clear",
    "rightkit_crash_window_error",
    "open_html_devtools",
];

/// Build-time aliases for the feature combinations that choose how the test surface and the
/// license/device/clock stores are compiled.
///
/// * `test_mode_enabled`: the run-time test mode (feature `dev-control`). The legacy compile-time
///   automation features (`qa-native`, `dev-native`, `bench-native`) keep their own behaviour and
///   switch it off, so the two mechanisms never overlap. `lib.rs` refuses the legacy features in
///   release builds with `compile_error!`; `dev-control` is proven absent from release binaries by
///   the right-release releaseSwitches scan, so no build-time release guard is applied here.
/// * `vr_control_plugin`: the control plugin and its control commands are compiled
///   (`qa-native` debug builds, or run-time test mode builds).
/// * `vr_stores_keychain` / `vr_stores_ephemeral`: which license-store back ends are compiled.
///   Keychain only: release builds. Ephemeral only: debug and legacy automation builds. Both:
///   `dev-control` builds, which choose at run time.
fn emit_feature_cfgs() {
    for name in [
        "test_mode_enabled",
        "vr_control_plugin",
        "vr_stores_keychain",
        "vr_stores_ephemeral",
    ] {
        println!("cargo:rustc-check-cfg=cfg({name})");
    }
    let feature = |name: &str| std::env::var_os(format!("CARGO_FEATURE_{name}")).is_some();
    let debug_assertions = std::env::var_os("CARGO_CFG_DEBUG_ASSERTIONS").is_some();
    let qa_native = feature("QA_NATIVE");
    let legacy_automation = qa_native || feature("DEV_NATIVE") || feature("BENCH_NATIVE");
    let test_mode = feature("DEV_CONTROL") && !legacy_automation;
    let legacy_ephemeral = debug_assertions || qa_native || feature("DEV_NATIVE");

    if test_mode {
        println!("cargo:rustc-cfg=test_mode_enabled");
    }
    if test_mode || (debug_assertions && qa_native) {
        println!("cargo:rustc-cfg=vr_control_plugin");
    }
    if test_mode || !legacy_ephemeral {
        println!("cargo:rustc-cfg=vr_stores_keychain");
    }
    if test_mode || legacy_ephemeral {
        println!("cargo:rustc-cfg=vr_stores_ephemeral");
    }
}
