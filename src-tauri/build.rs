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

    tauri_build::build()
}
