// Single-instance launches and macOS native open-document events share this lifecycle router.
mod app_lifecycle;
mod app_paths;
mod binary_stream;
mod commands;
mod context_menu;
mod documents;
mod error;
mod external_navigation;
mod html_devtools;
mod license_host;
pub mod logs;
mod native_license_adapter;
mod native_menu;
mod native_pdf;
mod ocr_backend;
#[cfg(target_os = "macos")]
mod ocr_worker;
mod path_broker;
mod pdf_bench;
mod persistence;
mod preview_protocol;
mod site_root;
mod traffic_lights;
mod watcher;
#[cfg(target_os = "windows")]
mod webview2_env;

use path_broker::PathBroker;
use persistence::Db;
use rightkit_daemon::mode;
use rightkit_tauri_shell::clipboard::{ClipboardOptions, ImagePreference};
use rightkit_tauri_shell::devtools::{ContentWebview, DevToolsPolicy};
use rightkit_tauri_shell::nav::NavPolicy;
use rightkit_tauri_shell::open_paths::{self, PendingOpenPaths};
use rightkit_tauri_shell::recovery::RecoverySpec;
use rightkit_tauri_shell::startup_cache::{ensure_http_cache_dir_with, CacheDirOutcome};
use serde::Serialize;
use std::path::PathBuf;
use tauri::{DragDropEvent, Emitter, Manager, PhysicalPosition, Window, WindowEvent};
use watcher::{ExplorerWatchState, WatcherState};

/// Run the one-shot OCR worker before Tauri initializes any UI or single-instance machinery.
/// The worker is intentionally a private CLI protocol used by the macOS command bridge.
#[cfg(target_os = "macos")]
pub fn run_ocr_worker_if_requested() -> bool {
    ocr_worker::run_if_requested()
}
#[cfg(all(not(debug_assertions), feature = "qa-native"))]
compile_error!("feature `qa-native` must not be enabled in a release build");
#[cfg(all(not(debug_assertions), feature = "dev-native"))]
compile_error!("feature `dev-native` must not be enabled in a release build");
#[cfg(all(not(debug_assertions), feature = "bench-native"))]
compile_error!("feature `bench-native` must not be enabled in a release build");

// Feature `dev-control` compiles the run-time test surface into DEV builds of any Cargo profile.
// Nothing in it is active unless the process is launched under test (see `app_paths::is_test_run`); the
// guarantee that release binaries lack it is checked on the built artifact by
// the right-release releaseSwitches scan (right-release.config.mjs), so there is deliberately no `compile_error!` here.

/// True when the QA control surface (control plugin, QA open key, hidden launches) may be active:
/// always in a debug `qa-native` build, and only in test mode in a `dev-control` build.
#[cfg(vr_control_plugin)]
pub(crate) fn qa_surface_enabled() -> bool {
    #[cfg(test_mode_enabled)]
    {
        app_paths::is_test_run()
    }
    #[cfg(not(test_mode_enabled))]
    {
        true
    }
}

/// Single-instance forwarding is on for every build except the automation builds, and in a
/// `dev-control` build it is off only while in test mode.
#[cfg(any(
    feature = "qa-native",
    feature = "bench-native",
    feature = "dev-native"
))]
fn single_instance_enabled() -> bool {
    false
}

/// See the automation-build variant above.
#[cfg(not(any(
    feature = "qa-native",
    feature = "bench-native",
    feature = "dev-native"
)))]
fn single_instance_enabled() -> bool {
    #[cfg(test_mode_enabled)]
    {
        !app_paths::is_test_run()
    }
    #[cfg(not(test_mode_enabled))]
    {
        true
    }
}

#[cfg(feature = "qa-native")]
fn rightkit_native_qa_enabled() -> bool {
    // A rightkit-qa launch sets RIGHTKIT_CONTROL_SERVICE and drives the app through the embedded
    // control plugin; the WebDriver endpoint is then not wanted (and not started).
    std::env::var("RIGHTKIT_QA_NATIVE").as_deref() == Ok("1")
        && std::env::var_os("RIGHTKIT_CONTROL_SERVICE").is_none()
}

/// Hidden rightkit-qa launch: the window may show, but the app must never take focus.
#[cfg(vr_control_plugin)]
fn rightkit_qa_hidden() -> bool {
    qa_surface_enabled() && std::env::var("RIGHTKIT_QA_HIDDEN").as_deref() == Ok("1")
}

/// The one startup line: `test mode: on, root <path>` or `test mode: off`. Printed only by builds
/// that carry the test mode.
#[cfg(any(test_mode_enabled, feature = "qa-native"))]
fn test_mode_status_line(mode: &mode::Mode) -> String {
    match mode.test_root() {
        Some(root) => format!("test mode: on, root {}", root.path().display()),
        None => "test mode: off".to_string(),
    }
}

/// Tell the user why ViewRight cannot start, before any window exists. The text always goes to
/// stderr; a native alert is added with no new dependency (osascript on macOS, a WScript popup on
/// Windows, zenity where present). The alert is an owned child of `rightkit-child-process`,
/// waited on without a deadline of ours (a deadline would close the dialog under the user); each
/// alert carries its own two-minute timeout, so an unattended launch cannot hang on it, and any
/// failure to show it is ignored: the caller exits either way.
fn report_fatal_startup(message: &str) {
    eprintln!("ViewRight: {message}");
    let mut alert;
    #[cfg(target_os = "macos")]
    {
        alert = rightkit_child_process::OwnedCommand::new("osascript");
        alert.command_mut().args([
            "-e",
            "on run argv",
            "-e",
            "display alert (item 1 of argv) message (item 2 of argv) as critical giving up after 120",
            "-e",
            "end run",
            "--",
            "ViewRight cannot start",
            message,
        ]);
    }
    #[cfg(target_os = "windows")]
    {
        // The text travels in the environment, never in the command line, so it needs no quoting.
        alert = rightkit_child_process::OwnedCommand::new("powershell.exe");
        alert.windows_hide();
        alert
            .command_mut()
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "(New-Object -ComObject WScript.Shell).Popup($env:VIEWRIGHT_FATAL_MESSAGE, 120, 'ViewRight cannot start', 16) | Out-Null",
            ])
            .env("VIEWRIGHT_FATAL_MESSAGE", message);
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        alert = rightkit_child_process::OwnedCommand::new("zenity");
        alert.command_mut().args([
            "--error",
            "--no-markup",
            "--title=ViewRight cannot start",
            "--timeout=120",
            "--text",
            message,
        ]);
    }
    let _ = alert.spawn().and_then(|mut child| child.wait());
}

/// The open-path queue the shell delivers to the renderer (`open_paths`): existing regular files on
/// this process's command line.
///
/// rightkit-qa cannot pass argv to the app it launches (macOS `open` carries only `RIGHTKIT_*`
/// environment), so a debug `qa-native` build, or a `dev-control` build running in test mode, also
/// takes one path from `RIGHTKIT_VIEWRIGHT_QA_OPEN`. A `dev-control` build outside test mode, and
/// every release build, ignore the key: the read is compiled only with the control plugin and
/// gated on `qa_surface_enabled()`. The QA path goes through the same filter, queue and broker grant
/// as a real launch path.
fn seeded_open_paths() -> PendingOpenPaths {
    #[allow(unused_mut)]
    let mut paths = open_paths::file_paths_from_launch();
    #[cfg(vr_control_plugin)]
    if qa_surface_enabled() {
        if let Some(qa_path) = std::env::var_os("RIGHTKIT_VIEWRIGHT_QA_OPEN") {
            let base = std::env::current_dir().ok();
            for path in open_paths::file_paths_from_args([qa_path], base.as_deref()) {
                if !paths.contains(&path) {
                    paths.push(path);
                }
            }
        }
    }
    PendingOpenPaths::from_paths(paths)
}

/// ViewRight's invoke handler: the shell commands plus the app's own. Extra commands (the debug
/// `bench-native` PDF benchmark commands) are passed in, so a release build lists none of them.
macro_rules! app_handler {
    ($($extra:tt)*) => {
        rightkit_tauri_shell::handler![
            html_devtools::open_html_devtools,
            native_menu::set_native_menu_state,
            commands::persistence_status,
            commands::open_file_dialog,
            commands::save_file_dialog,
            commands::grant_known_file_token,
            commands::open_linked_document,
            commands::regrant_saved_target,
            commands::read_document,
            commands::write_document,
            commands::write_document_base64,
            commands::copy_document,
            commands::read_relative_asset,
            commands::read_relative_script,
            commands::grant_relative_file,
            commands::grant_site_root,
            commands::revoke_site_root,
            commands::choose_site_root,
            commands::save_markdown_asset,
            commands::commit_markdown_asset,
            commands::rollback_markdown_asset,
            commands::index_markdown_folder,
            commands::inspect_markdown_resources,
            commands::edit_image_external,
            commands::reveal_in_file_explorer,
            commands::list_system_fonts,
            commands::list_recent,
            commands::clear_recent,
            commands::is_pinned_path,
            commands::toggle_pin,
            commands::list_pins,
            commands::toggle_pin_dir,
            commands::record_recent,
            commands::save_view_state,
            commands::save_session,
            commands::load_session,
            commands::clear_session,
            commands::purge_user_paths,
            commands::settings_get,
            commands::settings_set,
            commands::watch_file,
            commands::watch_files,
            commands::revoke_path,
            commands::list_sibling_images,
            commands::explorer_locations,
            commands::explorer_list_dir,
            commands::explorer_watch_dir,
            commands::explorer_unwatch_dir,
            commands::explorer_reveal,
            commands::file_fingerprint,
            commands::inspect_pdf_page,
            commands::ocr_page,
            commands::ocr_available,
            commands::list_pdf_fonts,
            commands::compose_pdf_preview,
            commands::prepare_pdf_save,
            commands::commit_pdf_save,
            commands::open_print_preview_window,
            commands::take_print_preview_payload,
            $($extra)*
        ]
    };
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Settle the app root first: decide test mode (a refused launch exits inside), then move an
    // older install's data in. Nothing may write before this returns Ok: not the panic hook, the
    // log file, the database, a window, a plugin or a credential. On any error no store is opened.
    if let Err(error) = app_paths::prepare() {
        report_fatal_startup(&error.to_string());
        std::process::exit(1);
    }
    let run_mode = mode::init_or_exit(&app_paths::APP);
    if run_mode.is_test() {
        if let Some(home) = app_paths::home_dir() {
            let _ = std::fs::create_dir_all(home);
        }
    }
    #[cfg(any(test_mode_enabled, feature = "qa-native"))]
    eprintln!("ViewRight: {}", test_mode_status_line(run_mode));

    // Write panics into the structured log so they survive into the next launch's
    // diagnostics export. Every profile uses `panic = "unwind"`; this hook still records the
    // message before unwinding starts, whatever catches or ends the panic. The crate chains to the
    // previous (default) hook last, so the panic still prints to stderr for local debugging.
    // Only the message and location reach the log: no backtrace, thread or process id.
    rightkit_crash::install_panic_hook(logs::crash_config());

    // Refuse a debugging launch argument or a machine/user WebView2 policy that injects a debugging
    // switch or redirects the browser runtime, before any webview or WebView2 environment exists.
    // The shell plugin repeats this check (idempotent) when it is built.
    if let Err(error) = rightkit_tauri_shell::devtools::guard_process_start() {
        let message = format!("refusing to start ({error})");
        eprintln!("ViewRight: {message}");
        logs::record_detail(
            "webview_process_start_refused",
            rightkit_logs::Level::Error,
            &message,
        );
        std::process::exit(1);
    }
    // WebView2 reads its environment variables once, while its first controller is created.
    #[cfg(target_os = "windows")]
    webview2_env::configure_profile(app_paths::app_data_namespace());

    match ensure_http_cache_dir_with("app.viewright", app_paths::cache_dir) {
        Ok(CacheDirOutcome::Created) => {
            eprintln!("ViewRight: created application cache directory");
            logs::record("startup_cache_created", rightkit_logs::Level::Info);
        }
        Ok(CacheDirOutcome::Repaired) => {
            eprintln!("ViewRight: repaired application cache directory");
            logs::record("startup_cache_repaired", rightkit_logs::Level::Warn);
        }
        Ok(CacheDirOutcome::Existing) => {}
        Err(error) => {
            let message = format!("could not prepare application cache directory ({error})");
            eprintln!("ViewRight: {message}");
            logs::record_detail(
                "startup_cache_repair_failed",
                rightkit_logs::Level::Error,
                &message,
            );
        }
    }

    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();
    // The shell lifecycle comes first so its single-instance arbitration runs before any other plugin
    // does work. Automation builds (and a `dev-control` build in test mode) must own their process
    // instead of forwarding the launch, so arbitration is off for them. The shell queues file paths
    // from the launch argv, from second launches and from macOS open-document events is the shell's
    // `open_paths` queue (seeded by `seeded_open_paths`); the macOS menu is built in
    // `native_menu::install`.
    // The preview documents' store: ViewRight's two kinds and their response policies (see
    // `preview_protocol`); the shell serves it on the preview scheme below.
    let preview_store = preview_protocol::new_store().unwrap_or_else(|error| {
        report_fatal_startup(&format!("the preview policy is invalid ({error})"));
        std::process::exit(1);
    });
    let app_id = crate::app_paths::app_data_namespace().to_ascii_lowercase();
    #[allow(unused_mut)]
    let mut shell = rightkit_tauri_shell::Shell::builder(&app_id)
        .app_name("ViewRight")
        // The HTML preview protocol is the app's own content: a content window may load it in
        // place. Windows serves it as `http://viewright-preview.localhost`.
        .internal_scheme(preview_protocol::SCHEME)
        // MDX and interactive-HTML previews: in-memory documents served by the shell under their own
        // per-kind CSP (`http://viewright-preview.localhost/<token>` on Windows).
        .preview_protocol(preview_protocol::SCHEME, preview_store.clone())
        .nav_policy(NavPolicy {
            internal_hosts: vec!["viewright-preview.localhost".to_string()],
            ..NavPolicy::default()
        })
        // Decision D2: DevTools only for the opened HTML document, in its own content window that no
        // capability names. The main webview is never inspectable (the shell denies it natively).
        .devtools_policy(DevToolsPolicy::ContentOnly)
        .content_webview(
            ContentWebview::new(html_devtools::CONTENT_LABEL, html_devtools::CONTENT_LABEL)
                .capability(include_str!("../capabilities/default.json"))
                .capability(include_str!("../capabilities/print-preview.json"))
                .app_acl_manifest(true),
        )
        .single_instance(single_instance_enabled())
        .recovery(
            RecoverySpec::documents().at_path(
                std::env::temp_dir()
                    .join(app_paths::app_data_namespace())
                    .join("setup-recovery-v1.json"),
            ),
        )
        .clipboard_options(ClipboardOptions {
            image_preference: ImagePreference::DibFirst,
            ..ClipboardOptions::default()
        });
    #[cfg(not(any(
        feature = "qa-native",
        feature = "bench-native",
        feature = "dev-native"
    )))]
    {
        shell = shell
            .on_second_instance(|app, argv, cwd| app_lifecycle::on_second_instance(app, argv, cwd));
    }
    builder = builder.plugin(shell.build().lifecycle_plugin());
    builder = builder.plugin(external_navigation::plugin());
    // rightkit-qa in-app control server: inert unless the launcher sets RIGHTKIT_CONTROL_SERVICE,
    // and compiled out of every build without the debug-only `qa-native` feature or the `dev-control`
    // feature. A `dev-control` build registers it only in test mode (service variable set AND a valid
    // isolated data dir); otherwise there is no plugin and no listener.
    #[cfg(vr_control_plugin)]
    if qa_surface_enabled() {
        let control = rightkit_qa::embedded::Control::<tauri::Wry>::new();
        // Read-only frames of the native window buttons (tests/shell.rs checks the sidebar inset).
        #[cfg(target_os = "macos")]
        let control = control.command("viewright.traffic_lights", |app, _args| {
            traffic_lights::qa_button_frames(app)
        });
        // Paste from a PRIVATE named pasteboard (tests/clipboard_board.rs). Control commands only; the
        // general clipboard is never read or written by either command.
        #[cfg(all(target_os = "macos", debug_assertions))]
        let control = control
            .command("viewright.stage_board", |_app, args| {
                commands::qa_stage_board(args)
            })
            .command("viewright.paste_from_board", |app, args| {
                commands::qa_paste_from_board(app, args)
            });
        if let Some(plugin) = control.build_if_enabled() {
            builder = builder.plugin(plugin);
        }
    }
    #[cfg(all(debug_assertions, feature = "dev-native"))]
    {
        builder = builder.plugin(tauri_plugin_wdio_webdriver::init_with_port(4445));
    }
    #[cfg(all(debug_assertions, feature = "qa-native", not(feature = "dev-native")))]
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

    // Site subresources for HTML previews. Same async shape and reasoning as `viewright-stream`
    // above: validation is cheap and synchronous, the body read moves to its own thread so a large
    // video never blocks this callback. See `site_root` for the containment and MIME rules.
    let builder = builder.register_asynchronous_uri_scheme_protocol(
        "viewright-site",
        |ctx, request, responder| {
            let broker = ctx.app_handle().state::<PathBroker>();
            site_root::serve_site_request(broker.inner(), &request, move |response| {
                responder.respond(response);
            });
        },
    );

    let (database, db_state) = match Db::open() {
        Ok(opened) => opened,
        Err(err) => {
            let msg = format!("could not open the database ({err}); exiting safely");
            logs::record_detail("startup_db_fatal", rightkit_logs::Level::Error, &msg);
            report_fatal_startup(&format!(
                "ViewRight could not open its database ({err}). Your data was not changed and no \
                 new database was created."
            ));
            std::process::exit(1);
        }
    };

    let builder = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build());
    #[cfg(all(debug_assertions, feature = "qa-native"))]
    let builder = if rightkit_native_qa_enabled() || app_paths::is_test_run() {
        builder
    } else {
        builder.plugin(tauri_plugin_http::init())
    };
    // tauri-plugin-http keeps its cookie cache in Tauri's own `app_cache_dir()` (tauri-plugin-http
    // 2.5.9 `src/lib.rs:38`), whatever `app_paths::cache_dir` answers, so an isolated test run could
    // only reach the real user cache through it. A test-mode run therefore does not register it.
    #[cfg(not(all(debug_assertions, feature = "qa-native")))]
    let builder = {
        #[cfg(test_mode_enabled)]
        {
            if app_paths::is_test_run() {
                builder
            } else {
                builder.plugin(tauri_plugin_http::init())
            }
        }
        #[cfg(not(test_mode_enabled))]
        {
            builder.plugin(tauri_plugin_http::init())
        }
    };

    builder
        .manage(database)
        .manage(db_state)
        .manage(preview_store)
        // Managed before the shell plugin's setup runs, so the shell keeps this queue (it installs its
        // own only when none exists): the launch argv plus, in a QA build, the QA open key.
        .manage(seeded_open_paths())
        .manage(commands::MarkdownAssetTransactions::default())
        .manage(WatcherState::default())
        .manage(ExplorerWatchState::new())
        .manage(commands::PdfSaveTokenStore::default())
        .setup(|app| {
            // ViewRight's broker IS the shell's, so grants made here are what the shell's recovery and
            // clipboard commands validate against.
            app.manage(PathBroker::shared(
                app.state::<rightkit_tauri_shell::ShellState>().broker.clone(),
            ));
            // Import any legacy settings first and refresh the log gate from the result, so a
            // stored diagnostics opt-out is in force before the first startup event. The shell's
            // log commands (rightkit_logs_*, rightkit_crash_window_error) need its logs runtime and
            // a HostServices caller policy; INTEGRATION: if another cluster already builds the one
            // HostServices, pass its builder through `logs::register_host_services` instead.
            if let Err(error) = logs::install(app.handle()) {
                logs::record_detail("logs_runtime_unavailable", rightkit_logs::Level::Error, error);
            }
            // The native PDF view (rightkit_pdf_*) joins the same builder: main window only, and
            // so do the licence and update services (rightkit_license_*, rightkit_update_*): the
            // shell owns those commands, `license_host` only configures them.
            license_host::register(
                native_pdf::register(
                    logs::register_host_services(
                        rightkit_tauri_shell::host::HostServices::builder(),
                    ),
                    app.handle(),
                ),
                app.handle(),
            )
                // The preview commands (rightkit_preview_*): the main window registers and revokes
                // documents; the store is the one the preview scheme serves.
                .service(
                    rightkit_tauri_shell::host::ServiceId::PREVIEW,
                    preview_protocol::trust(),
                    preview_protocol::host_service(app.handle())?,
                )
                .build()?
                .install(app.handle())?;
            logs::set_enabled(commands::settings::startup_diagnostics_enabled(app.handle()));
            logs::record("app_started", rightkit_logs::Level::Info);
            #[cfg(any(test_mode_enabled, feature = "qa-native"))]
            logs::record(test_mode_status_line(run_mode), rightkit_logs::Level::Info);
            // Dev launches must be inspectable even when hot reload interrupts the renderer-owned
            // reveal path. Production keeps its first-paint hidden-window behavior unchanged.
            #[cfg(debug_assertions)]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                // Hidden rightkit-qa runs must not take focus or show in the Dock.
                #[cfg(vr_control_plugin)]
                let take_focus = !rightkit_qa_hidden();
                #[cfg(not(vr_control_plugin))]
                let take_focus = true;
                if take_focus {
                    let _ = window.set_focus();
                }
            }
            #[cfg(all(vr_control_plugin, target_os = "macos"))]
            if rightkit_qa_hidden() {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }
            #[cfg(all(target_os = "macos", debug_assertions, feature = "bench-native"))]
            pdf_bench::activate_macos_foreground();
            #[cfg(all(debug_assertions, feature = "bench-native"))]
            app.add_capability(
                r#"{"identifier":"bench-native","windows":["main"],"permissions":["allow-pdf-bench-reset","allow-pdf-bench-stop","allow-pdf-bench-activate-foreground","allow-pdf-bench-stream-stats","allow-pdf-bench-process-memory","allow-pdf-bench-write-result","allow-pdf-bench-clear-results"]}"#,
            )?;
            #[cfg(all(debug_assertions, feature = "dev-native"))]
            app.add_capability(
                r#"{"identifier":"dev-native","windows":["main"],"permissions":["wdio-webdriver:default"]}"#,
            )?;
            #[cfg(all(debug_assertions, feature = "qa-native", not(feature = "dev-native")))]
            if rightkit_native_qa_enabled() {
                app.add_capability(
                    r#"{"identifier":"qa-native","windows":["main"],"permissions":["wdio-webdriver:default"]}"#,
                )?;
            }
            // Default-app status and set for the Settings file-association UI: the shell owns the
            // commands, the app declares its bundle id and formats.
            rightkit_tauri_shell::associations::install(
                app.handle(),
                commands::file_associations::spec(&app.config().identifier),
            )
            .map_err(|error| error.to_string())?;
            native_menu::install(app.handle())?;
            // Graft a "View source" item onto WebView2's native context menu (Windows) for the
            // interactive preview iframe, so native Inspect + VR's source-jump share one menu.
            let handle = app.handle().clone();
            for window in app.webview_windows().into_values() {
                context_menu::install(&window, handle.clone());
            }
            // Pre-warm the macOS font cache on a background thread.
            commands::warm_font_cache();
            Ok(())
        })
        // Tauri v2 delivers OS file drops for a config-created WebviewWindow as a WindowEvent (NOT a
        // WebviewEvent) — registering only on_webview_event meant drops never reached the handler.
        // The frontend native-drop coordinator claims supported images before routing remaining paths.
        .on_menu_event(|app, event| native_menu::on_menu_event(app, event))
        .on_window_event(|window, event| {
            match event {
                WindowEvent::DragDrop(drag) => handle_drag_drop(window.app_handle(), window, drag),
                // macOS clears manual traffic-light positions on resize / fullscreen-exit (which
                // refocuses the window), so re-assert the last-applied inset from those events.
                _ => {}
            }
        })
        // The shell commands plus ViewRight's own.
        // The handler is built right here, in the `invoke_handler` argument position, so the closure's
        // runtime type is inferred from the builder; bound to a `let` first it cannot be (E0282).
        .invoke_handler({
            #[cfg(feature = "bench-native")]
            {
                app_handler!(
                    pdf_bench::pdf_bench_reset,
                    pdf_bench::pdf_bench_stop,
                    pdf_bench::pdf_bench_activate_foreground,
                    pdf_bench::pdf_bench_stream_stats,
                    pdf_bench::pdf_bench_process_memory,
                    pdf_bench::pdf_bench_write_result,
                    pdf_bench::pdf_bench_clear_results,
                )
            }
            #[cfg(not(feature = "bench-native"))]
            {
                app_handler!()
            }
        })
        .build(tauri::generate_context!())
        .map(|app| {
            #[cfg(target_os = "macos")]
            app_lifecycle::register_open_url_handler(app.handle());
            app.run(|_app, _event| {
                // Apple open-document events reach `app_lifecycle::register_open_url_handler`.
                #[cfg(target_os = "macos")]
                rightkit_tauri_shell::open_url::handle_run_event(&_event);
            });
        })
        .unwrap_or_else(|err| {
            let msg = format!("failed to initialize application ({err}); exiting safely");
            eprintln!("ViewRight: {msg}");
            logs::record_detail("startup_build_fatal", rightkit_logs::Level::Error, &msg);
        });
}

#[derive(Clone, Debug, Serialize)]
struct NativeDropPosition {
    x: f64,
    y: f64,
}

#[derive(Clone, Debug, Serialize)]
struct NativeDropPayload {
    paths: Vec<String>,
    position: NativeDropPosition,
}

fn brokered_native_drop_payload(
    broker: &PathBroker,
    paths: &[PathBuf],
    position: PhysicalPosition<f64>,
    scale_factor: f64,
) -> NativeDropPayload {
    let scale_factor = if scale_factor.is_finite() && scale_factor > 0.0 {
        scale_factor
    } else {
        1.0
    };
    NativeDropPayload {
        paths: broker.grant_existing_files(paths),
        position: NativeDropPosition {
            x: position.x / scale_factor,
            y: position.y / scale_factor,
        },
    }
}

// `drop-debug` (devtools) + stderr logging stay until native-drop is confirmed fixed in a shipped build.
fn handle_drag_drop(app: &tauri::AppHandle, window: &Window, drag: &DragDropEvent) {
    match drag {
        DragDropEvent::Drop { paths, position } => {
            if let Some(broker) = app.try_state::<PathBroker>() {
                let scale_factor = window.scale_factor().unwrap_or(1.0);
                let payload = brokered_native_drop_payload(&broker, paths, *position, scale_factor);
                let _ = app.emit("native-drop", payload);
            }
        }
        _ => {}
    }
}
