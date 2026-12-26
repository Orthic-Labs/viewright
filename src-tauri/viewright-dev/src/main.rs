#![cfg_attr(windows, windows_subsystem = "windows")]

mod door_checks;
mod window_checks;

use rightkit_control::OwnerSession;
use rightkit_qa_host::{enter, Launch, QaApp};
use rightkit_tauri_shell::SingleInstanceGuard;
use std::path::{Path, PathBuf};
use viewright_lib::startup::{self, Builder, Presentation, StartupExtension};

struct ViewRight;

fn data_folder() -> PathBuf {
    startup::data_folder().unwrap_or_else(|error| {
        eprintln!("viewright-dev: {error}");
        std::process::exit(3)
    })
}

impl QaApp for ViewRight {
    const NAME: &'static str = "ViewRight";
    const LIVE_PROGRAM: &'static str = "viewright";
    const DEV_PROGRAM: &'static str = "viewright-dev";
    type Instance = SingleInstanceGuard;

    fn use_production_data() {
        data_folder();
    }

    /// The data folder & the page's own storage. On Windows that storage is inside the data folder;
    /// on macOS WebKit keeps it under the app's identifier. Each folder exists before the snapshot,
    /// so a first session on a computer without ViewRight data is also undone.
    fn data_roots() -> Vec<PathBuf> {
        let data = data_folder();
        // `Library/Application Support/Orthic Labs/ViewRight`
        let web = cfg!(target_os = "macos").then(|| match data.ancestors().nth(3) {
            Some(library) => library.join("WebKit/app.viewright"),
            None => {
                eprintln!(
                    "viewright-dev: {} is not in a Library folder",
                    data.display()
                );
                std::process::exit(3)
            }
        });
        let roots: Vec<PathBuf> = std::iter::once(data).chain(web).collect();
        for root in &roots {
            if let Err(error) = std::fs::create_dir_all(root) {
                eprintln!("viewright-dev: {}: {error}", root.display());
                std::process::exit(3)
            }
        }
        roots
    }

    fn recovery_folder() -> PathBuf {
        data_folder().with_file_name("ViewRight QA recovery")
    }

    fn data_key() -> Result<String, String> {
        Ok(String::new())
    }

    /// Always the same time: documents live where the user keeps them, never in the data folder, so
    /// a session leaves nothing there worth keeping.
    fn newest_work(_root: &Path) -> Option<i64> {
        Some(0)
    }

    fn hold_single_instance() -> Result<SingleInstanceGuard, String> {
        startup::hold_single_instance()
    }
}

struct DevEntry {
    session: Option<OwnerSession>,
}

impl StartupExtension for DevEntry {
    fn attach(&self, builder: Builder) -> Builder {
        match self.session {
            Some(_) => builder.plugin(
                rightkit_control::builder("viewright")
                    .readable_storage_keys(&["vr.settings.v1"])
                    .product_command("open", |app, args| door_checks::open_file(app, &args))
                    .product_command("viewright.window_buttons", |app, _args| {
                        window_checks::buttons(app)
                    })
                    .product_command("viewright.window_commands", |app, _args| {
                        window_checks::commands(app)
                    })
                    .product_command("viewright.drafts", |app, args| {
                        door_checks::drafts(app, &args)
                    })
                    .product_command("viewright.read_staged_board", |app, args| {
                        door_checks::paste_from_board(app, &args)
                    })
                    .product_command("viewright.stage_board", |_app, args| {
                        door_checks::stage_board(&args)
                    })
                    .product_command("viewright.forget_settings", |_app, _args| {
                        door_checks::forget_settings()
                    })
                    .build(),
            ),
            None => builder,
        }
    }

    fn presentation(&self) -> Option<Presentation> {
        self.session.map(|session| Presentation {
            hidden: session.hidden,
            pill_capturable: false,
        })
    }
}

fn main() {
    #[cfg(target_os = "macos")]
    if viewright_lib::run_ocr_worker_if_requested() {
        return;
    }
    let session = match enter::<ViewRight>() {
        Launch::Session(session) => Some(session),
        Launch::Plain => None,
    };
    startup::start(&DevEntry { session });
}
