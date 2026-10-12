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

    tauri_build::build()
}

/// Build-time aliases for the feature combinations that choose how the test surface and the
/// license/device/clock stores are compiled.
///
/// * `test_mode_enabled`: the run-time test mode (feature `dev-control`). The
///   legacy compile-time automation features (`qa-native`, `dev-native`, `bench-native`) keep their
///   own behaviour and switch it off, so the two mechanisms never overlap.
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
