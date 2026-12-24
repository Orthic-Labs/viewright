fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Every step below is OS-specific or Tauri-bundle work: a build script run for a foreign
    // target OS does none of it.
    let target_os = viewright_env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if !matches!(target_os.as_str(), "windows" | "macos" | "linux") {
        return Ok(());
    }

    println!("cargo:rerun-if-changed=tauri.conf.json");
    println!("cargo:rerun-if-changed=../package.json");
    println!("cargo:rerun-if-changed=tauri.windows.conf.json");
    println!("cargo:rerun-if-changed=tauri.macos.conf.json");
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!("cargo:rerun-if-changed=icons/icon.icns");
    println!("cargo:rerun-if-changed=icons/icon.png");

    // Declare the application ACL manifest: every app command needs an `allow-<command>` permission
    // from a capability, so a webview that no capability names (the HTML DevTools content window)
    // can invoke none of them. The shell's DevTools gate refuses content webviews unless the app
    // declares this. The shared packages publish their command names; capabilities/default.json
    // says which ones the main window gets.
    let acl = rightkit_build_script::acl::app_acl(
        &["rightkit_tauri_shell", "rightkit_document_workspace"],
        OWN_COMMANDS,
    )?;
    let attributes = tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new()
            .commands(acl.commands)
            .permissions_path_pattern(acl.permissions),
    );
    tauri_build::try_build(attributes)?;
    Ok(())
}

/// The commands this crate registers itself (`invoke_handler` in src/lib.rs).
const OWN_COMMANDS: &[&str] = &[
    "open_html_devtools",
    "close_html_devtools",
    "open_print_preview_window",
    "take_print_preview_payload",
];
