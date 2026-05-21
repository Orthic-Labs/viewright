mod app_lifecycle;
mod commands;
mod documents;
mod persistence;
mod watcher;

use persistence::Db;
use watcher::WatcherState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            app_lifecycle::on_second_instance(app, argv, cwd);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .manage(Db::open().expect("failed to open ReadRight database"))
        .manage(WatcherState::default())
        .invoke_handler(tauri::generate_handler![
            commands::read_document,
            commands::list_pinned,
            commands::list_recent,
            commands::toggle_pin,
            commands::record_recent,
            commands::save_view_state,
            commands::watch_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ReadRight");
}
