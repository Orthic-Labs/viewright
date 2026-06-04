mod app_lifecycle;
mod binary_stream;
mod commands;
mod documents;
mod path_broker;
mod persistence;
mod watcher;

use path_broker::PathBroker;
use persistence::Db;
use std::path::PathBuf;
use tauri::{DragDropEvent, Emitter, Manager, WebviewEvent};
use watcher::WatcherState;

#[cfg(target_os = "windows")]
fn configure_webview2_profile(app_name: &str) {
    if std::env::var("WEBVIEW2_USER_DATA_FOLDER")
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false)
    {
        return;
    }

    let base = dirs::data_local_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join(app_name);
    let dir = base.join("webview2");

    if std::fs::create_dir_all(&dir).is_ok() {
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", dir);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "windows")]
    configure_webview2_profile("ViewRight");

    tauri::Builder::default()
        .register_uri_scheme_protocol("viewright-stream", |ctx, request| {
            let broker = ctx.app_handle().state::<PathBroker>();
            binary_stream::serve_token_request(broker.inner(), &request)
        })
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            app_lifecycle::on_second_instance(app, argv, cwd);
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(Db::open().unwrap_or_else(|e| {
            // Don't hard-crash on a locked/unwritable data dir — fall back to an in-memory DB so the
            // app still opens (this session won't persist recents/pins/view-state).
            eprintln!("ViewRight: could not open the on-disk database ({e}); using an in-memory database for this session");
            Db::open_in_memory().expect("failed to open in-memory database")
        }))
        .manage(PathBroker::default())
        .manage(WatcherState::default())
        .on_webview_event(|webview, event| {
            if let WebviewEvent::DragDrop(drag) = event {
                let app = webview.app_handle();
                // Diagnostic logging (ISSUE: drops over the sidebar reportedly do not open files).
                // Logs to stderr (visible under `pnpm dev:tauri`) AND emits `drop-debug` so it shows in
                // the webview devtools console. If Enter fires but Drop never does, the OS drop is being
                // swallowed before Tauri delivers it.
                match drag {
                    DragDropEvent::Enter { paths, position } => {
                        eprintln!("[viewright][dragdrop] enter: {} path(s) at {position:?}", paths.len());
                        let _ = app.emit("drop-debug", format!("enter: {} path(s)", paths.len()));
                    }
                    DragDropEvent::Drop { paths, position } => {
                        eprintln!("[viewright][dragdrop] DROP: {} path(s) at {position:?}: {paths:?}", paths.len());
                        let _ = app.emit("drop-debug", format!("DROP: {} path(s): {paths:?}", paths.len()));
                        let Some(broker) = app.try_state::<PathBroker>() else {
                            return;
                        };
                        for path in grant_dropped_file_paths(&broker, paths) {
                            let _ = app.emit("open-file", path);
                        }
                    }
                    DragDropEvent::Leave => {
                        eprintln!("[viewright][dragdrop] leave");
                        let _ = app.emit("drop-debug", "leave".to_string());
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::initial_open_path,
            commands::open_file_dialog,
            commands::save_file_dialog,
            commands::open_known_file,
            commands::read_document,
            commands::write_document,
            commands::write_document_base64,
            commands::read_relative_asset,
            commands::read_relative_script,
            commands::grant_relative_file,
            commands::open_external,
            commands::edit_image_external,
            commands::reveal_in_file_explorer,
            commands::list_system_fonts,
            commands::list_pinned,
            commands::list_recent,
            commands::is_pinned_path,
            commands::toggle_pin,
            commands::record_recent,
            commands::save_view_state,
            commands::watch_file,
            commands::watch_files,
            commands::revoke_path,
            commands::file_fingerprint,
            commands::print_current_webview,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ViewRight");
}

fn grant_dropped_file_paths(broker: &PathBroker, paths: &[PathBuf]) -> Vec<String> {
    paths
        .iter()
        .filter_map(|path| broker.grant_existing_file_path(path).ok())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grants_every_file_in_a_multi_file_drop() {
        let dir = std::env::temp_dir().join(format!("viewright-drop-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let first = dir.join("first.md");
        let second = dir.join("second.txt");
        let subdir = dir.join("folder");
        std::fs::write(&first, "# first").unwrap();
        std::fs::write(&second, "second").unwrap();
        std::fs::create_dir_all(&subdir).unwrap();

        let broker = PathBroker::default();
        let granted = grant_dropped_file_paths(&broker, &[first.clone(), subdir, second.clone()]);

        assert_eq!(granted.len(), 2);
        assert!(granted.iter().any(|path| path.ends_with("first.md")));
        assert!(granted.iter().any(|path| path.ends_with("second.txt")));
        assert!(broker
            .require_existing_file(first.to_str().unwrap())
            .is_ok());
        assert!(broker
            .require_existing_file(second.to_str().unwrap())
            .is_ok());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
