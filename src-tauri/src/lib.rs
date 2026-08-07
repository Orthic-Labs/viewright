// Single-instance launches and macOS native open-document events share this lifecycle router.
mod app_lifecycle;
mod binary_stream;
mod commands;
mod context_menu;
mod documents;
mod error;
mod license_clock;
pub mod logs;
mod native_license_adapter;
mod path_broker;
mod persistence;
mod setup_recovery;
mod setup_restore_flag;
mod traffic_lights;
mod watcher;
mod webview_idle;

use path_broker::PathBroker;
use persistence::Db;
use setup_restore_flag::SetupRestoreActive;
use std::path::PathBuf;
use tauri::{DragDropEvent, Emitter, Manager, WebviewEvent, WindowEvent};
use watcher::WatcherState;

#[cfg(all(not(debug_assertions), feature = "qa-native"))]
compile_error!("qa-native must never be enabled in release builds");

#[cfg(all(debug_assertions, feature = "qa-native"))]
fn rightkit_native_qa_enabled() -> bool {
    std::env::var("RIGHTKIT_QA_NATIVE").as_deref() == Ok("1")
}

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
        // SAFETY: called at the very start of `run()`, before Tauri spawns any threads.
        // `set_var` is UB only when called concurrently with readers on other threads.
        unsafe {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", dir);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Write panics into the structured log so they survive into the next launch's
    // diagnostics export. Release builds use `panic = "abort"`, so this hook is the
    // only chance to record the message before the process dies.
    std::panic::set_hook(Box::new(|info| {
        let message = if let Some(s) = info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "unknown panic payload".to_string()
        };
        let location = info
            .location()
            .map(|l| format!("{}:{}", l.file(), l.line()))
            .unwrap_or_default();
        logs::record_detail(
            "rust_panic",
            rightkit_logs::Level::Error,
            format!("{message} at {location}"),
        );
        eprintln!("ViewRight: PANIC: {message} at {location}");
    }));

    #[cfg(target_os = "windows")]
    {
        let profile = if cfg!(debug_assertions) {
            "ViewRightDev"
        } else {
            "ViewRight"
        };
        configure_webview2_profile(profile);
    }

    let pending_open_paths = commands::PendingOpenPaths::from_env();
    logs::record("app_started", rightkit_logs::Level::Info);

    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();
    #[cfg(all(debug_assertions, feature = "qa-native"))]
    if rightkit_native_qa_enabled() {
        builder = builder.plugin(tauri_plugin_wdio_webdriver::init());
    }

    // Async registration: `binary_stream::serve_token_request` only blocks the calling thread for the
    // cheap validation (token resolve, mime, stat, range parse); the actual file read runs on a
    // dedicated thread and calls `responder.respond(...)` when it's done, so a large PDF/DOCX/image
    // read never holds this callback's thread (see docs/PERF-AUDIT-2026-07-15.md T1-4).
    let builder = builder.register_asynchronous_uri_scheme_protocol(
        "viewright-stream",
        |ctx, request, responder| {
            let broker = ctx.app_handle().state::<PathBroker>();
            binary_stream::serve_token_request(broker.inner(), &request, move |response| {
                responder.respond(response);
            });
        },
    );

    // A native-QA build has to own its process. With single-instance active it hands the launch to
    // an already-installed ViewRight and exits 0, so the embedded WebDriver never comes up.
    #[cfg(not(feature = "qa-native"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
        app_lifecycle::on_second_instance(app, argv, cwd);
    }));

    let database = match Db::open() {
        Ok(db) => db,
        Err(err) => {
            let msg = format!("could not open the on-disk database ({err}); using an in-memory database for this session");
            eprintln!("ViewRight: {msg}");
            logs::record_detail("startup_db_fallback", rightkit_logs::Level::Warn, &msg);
            match Db::open_in_memory() {
                Ok(db) => db,
                Err(in_memory_err) => {
                    let msg = format!(
                        "could not open the in-memory database ({in_memory_err}); exiting safely"
                    );
                    eprintln!("ViewRight: {msg}");
                    logs::record_detail("startup_db_fatal", rightkit_logs::Level::Error, &msg);
                    return;
                }
            }
        }
    };

    let builder = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build());
    #[cfg(all(debug_assertions, feature = "qa-native"))]
    let builder = if rightkit_native_qa_enabled() {
        builder
    } else {
        builder.plugin(tauri_plugin_http::init())
    };
    #[cfg(not(all(debug_assertions, feature = "qa-native")))]
    let builder = builder.plugin(tauri_plugin_http::init());

    builder
        .manage(database)
        .manage(PathBroker::default())
        .manage(commands::MarkdownAssetTransactions::default())
        .manage(pending_open_paths)
        .manage(WatcherState::default())
        .manage(traffic_lights::TrafficLightState::default())
        .manage(webview_idle::WebviewIdleState::default())
        // Capture the installer's recovery-launch flag ONCE at process start. The webview polls
        // `is_setup_restore_active` (Tauri command) to decide whether to auto-show its window — it
        // must STAY hidden during the installer's Finish page; the second-instance launch from
        // `MUI_FINISHPAGE_RUN` brings the existing window up via app_lifecycle::on_second_instance.
        .manage(SetupRestoreActive(
            std::env::args().any(|arg| arg == "--restore-setup"),
        ))
        .setup(|app| {
            // Dev launches must be inspectable even when hot reload interrupts the renderer-owned
            // reveal path. Production keeps its first-paint hidden-window behavior unchanged.
            #[cfg(debug_assertions)]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
            #[cfg(all(debug_assertions, feature = "qa-native"))]
            if rightkit_native_qa_enabled() {
                app.add_capability(
                    r#"{"identifier":"qa-native","windows":["main"],"permissions":["wdio-webdriver:default"]}"#,
                )?;
            }
            // macOS: build a standard menu bar so Cmd+H (Hide), Cmd+Q (Quit), Cmd+M (Minimize),
            // and the Edit menu shortcuts (Cmd+Z undo, Cmd+C copy, etc.) work natively.
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::{MenuBuilder, SubmenuBuilder};
                let handle = app.handle();
                let edit_menu = SubmenuBuilder::new(handle, "Edit")
                    .undo()
                    .redo()
                    .cut()
                    .copy()
                    .paste()
                    .select_all()
                    .build()?;
                let file_menu = SubmenuBuilder::new(handle, "File").close_window().build()?;
                let window_menu = SubmenuBuilder::new(handle, "Window").minimize().build()?;
                let menu = MenuBuilder::new(handle)
                    .item(&file_menu)
                    .item(&edit_menu)
                    .item(&window_menu)
                    .build()?;
                app.set_menu(menu)?;
            }
            // Graft a "View source" item onto WebView2's native context menu (Windows) for the
            // interactive preview iframe, so native Inspect + VR's source-jump share one menu.
            let handle = app.handle().clone();
            for window in app.webview_windows().into_values() {
                context_menu::install_view_source_context_item(&window, handle.clone());
                context_menu::disable_browser_accelerator_keys(&window);
                context_menu::route_new_windows_to_tabs(&window, handle.clone());
            }
            // Pre-warm the macOS font cache on a background thread.
            commands::warm_font_cache();
            Ok(())
        })
        // Tauri v2 delivers OS file drops for a config-created WebviewWindow as a WindowEvent (NOT a
        // WebviewEvent) — registering only on_webview_event meant drops never reached the handler.
        // Handle BOTH; emitting "open-file" twice is harmless because the frontend open() is idempotent
        // by path (it replaces an already-open tab rather than duplicating it).
        .on_window_event(|window, event| {
            match event {
                WindowEvent::DragDrop(drag) => handle_drag_drop(window.app_handle(), drag),
                WindowEvent::Resized(_) => {
                    if let Some(state) = window.app_handle().try_state::<webview_idle::WebviewIdleState>() {
                        webview_idle::schedule_if_idle(window, &state);
                    }
                    #[cfg(target_os = "macos")]
                    {
                        let app = window.app_handle();
                        if let (Some(state), Some(webview)) = (
                            app.try_state::<traffic_lights::TrafficLightState>(),
                            app.get_webview_window(window.label()),
                        ) {
                            traffic_lights::reapply(&webview, &state);
                        }
                    }
                }
                WindowEvent::Focused(false) => {
                    if let Some(state) = window.app_handle().try_state::<webview_idle::WebviewIdleState>() {
                        webview_idle::schedule_if_idle(window, &state);
                    }
                }
                WindowEvent::Focused(true) => {
                    if let Some(state) = window.app_handle().try_state::<webview_idle::WebviewIdleState>() {
                        webview_idle::resume(window, &state);
                    }
                    // macOS clears manual traffic-light positions on resize / fullscreen-exit (which
                    // refocuses the window), so re-assert the last-applied inset from those events.
                    #[cfg(target_os = "macos")]
                    {
                        let app = window.app_handle();
                        if let (Some(state), Some(webview)) = (
                            app.try_state::<traffic_lights::TrafficLightState>(),
                            app.get_webview_window(window.label()),
                        ) {
                            traffic_lights::reapply(&webview, &state);
                        }
                    }
                }
                _ => {}
            }
        })
        .on_webview_event(|webview, event| {
            if let WebviewEvent::DragDrop(drag) = event {
                handle_drag_drop(webview.app_handle(), drag);
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::initial_open_paths,
            commands::open_file_dialog,
            commands::save_file_dialog,
            commands::grant_known_file_token,
            commands::open_linked_document,
            commands::regrant_saved_target,
            commands::read_document,
            commands::write_document,
            commands::write_document_base64,
            commands::read_relative_asset,
            commands::read_relative_script,
            commands::grant_relative_file,
            commands::open_external,
            commands::save_markdown_asset,
            commands::commit_markdown_asset,
            commands::rollback_markdown_asset,
            commands::index_markdown_folder,
            commands::inspect_markdown_resources,
            commands::read_clipboard_content,
            commands::open_devtools,
            commands::edit_image_external,
            commands::reveal_in_file_explorer,
            commands::list_system_fonts,
            commands::list_recent,
            commands::clear_recent,
            commands::is_pinned_path,
            commands::toggle_pin,
            commands::record_recent,
            commands::save_view_state,
            commands::save_session,
            commands::load_session,
            commands::clear_session,
            setup_recovery::save_setup_recovery,
            setup_recovery::load_setup_recovery,
            setup_recovery::clear_setup_recovery,
            commands::settings_get,
            commands::settings_set,
            commands::secure_update_license_get,
            commands::secure_update_license_set,
            commands::secure_update_license_delete,
            commands::secure_device_id_get_or_create,
            commands::license_lifecycle_snapshot,
            commands::license_refresh_and_reanchor,
            commands::watch_file,
            commands::watch_files,
            commands::revoke_path,
            commands::list_sibling_images,
            commands::file_fingerprint,
            commands::print_current_webview,
            commands::open_print_preview_window,
            commands::take_print_preview_payload,
            traffic_lights::set_window_collapsed,
            setup_restore_flag::is_setup_restore_active,
            logs::rightkit_logs_write,
            logs::rightkit_logs_collect,
            logs::rightkit_logs_clear,
            logs::collect_diagnostics,
            logs::clear_diagnostic_logs,
        ])
        .build(tauri::generate_context!())
        .map(|app| {
            app.run(|_app, _event| {
            #[cfg(target_os = "macos")]
                if let tauri::RunEvent::Opened { urls } = _event {
                    app_lifecycle::on_opened_urls(_app, urls);
                }
            });
        })
        .unwrap_or_else(|err| {
            let msg = format!("failed to initialize application ({err}); exiting safely");
            eprintln!("ViewRight: {msg}");
            logs::record_detail("startup_build_fatal", rightkit_logs::Level::Error, &msg);
        });
}

fn grant_dropped_file_paths(broker: &PathBroker, paths: &[PathBuf]) -> Vec<String> {
    paths
        .iter()
        .filter_map(|path| broker.grant_existing_file_path(path).ok())
        .collect()
}

// Shared OS drag-drop handler — called from BOTH on_window_event and on_webview_event so the drop is
// caught whichever way Tauri delivers it on this platform. `drop-debug` (devtools) + stderr logging
// stay until drag-drop is confirmed fixed in a shipped build.
fn handle_drag_drop(app: &tauri::AppHandle, drag: &DragDropEvent) {
    match drag {
        DragDropEvent::Enter { paths, .. } => {
            #[cfg(debug_assertions)]
            eprintln!("[viewright][dragdrop] enter: {} path(s)", paths.len());
            let _ = app.emit("drop-debug", format!("enter: {} path(s)", paths.len()));
        }
        DragDropEvent::Drop { paths, .. } => {
            // NOTE: full paths are NOT printed in release builds to avoid PII in logs.
            #[cfg(debug_assertions)]
            eprintln!(
                "[viewright][dragdrop] DROP: {} path(s): {paths:?}",
                paths.len()
            );
            #[cfg(not(debug_assertions))]
            eprintln!("[viewright][dragdrop] DROP: {} path(s)", paths.len());
            let _ = app.emit("drop-debug", format!("DROP: {} path(s)", paths.len()));
            if let Some(broker) = app.try_state::<PathBroker>() {
                for path in grant_dropped_file_paths(&broker, paths) {
                    let _ = app.emit("open-file", path);
                }
            }
        }
        DragDropEvent::Leave => {
            #[cfg(debug_assertions)]
            eprintln!("[viewright][dragdrop] leave");
            let _ = app.emit("drop-debug", "leave".to_string());
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn production_invoke_handler_exposes_only_native_device_identity_command() {
        let source = include_str!("lib.rs");
        let handler = source
            .split_once(".invoke_handler(tauri::generate_handler![")
            .and_then(|(_, rest)| rest.split_once("])"))
            .map(|(handler, _)| handler)
            .expect("production invoke handler should remain source-auditable");
        let device_commands: Vec<_> = handler
            .lines()
            .map(str::trim)
            .filter(|line| line.starts_with("commands::secure_device_id_"))
            .collect();

        assert_eq!(
            device_commands,
            ["commands::secure_device_id_get_or_create,"]
        );
    }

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
