// Prevents an extra console window on Windows in every build profile.
#![windows_subsystem = "windows"]

fn main() {
    #[cfg(target_os = "macos")]
    if viewright_lib::run_ocr_worker_if_requested() {
        return;
    }
    viewright_lib::run();
}
