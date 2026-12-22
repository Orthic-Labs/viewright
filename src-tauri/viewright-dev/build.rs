fn main() -> Result<(), &'static str> {
    println!("cargo:rerun-if-changed=windows/app.manifest");
    if viewright_env::var("CARGO_CFG_TARGET_OS").as_deref() == Some("windows") {
        let dir =
            viewright_env::var("CARGO_MANIFEST_DIR").ok_or("cargo sets CARGO_MANIFEST_DIR")?;
        println!("cargo:rustc-link-arg-bins=/MANIFEST:EMBED");
        println!("cargo:rustc-link-arg-bins=/MANIFESTINPUT:{dir}/windows/app.manifest");
    }
    Ok(())
}
