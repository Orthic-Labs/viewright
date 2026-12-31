#![cfg_attr(windows, windows_subsystem = "windows")]

mod door_checks;
mod window_checks;

use rightkit_qa_host::{isolated, OwnerSession};
use rightkit_tauri_shell::ExternalOpener;
use std::sync::{Arc, Mutex};
use viewright_lib::startup::{self, Builder, Presentation, StartupExtension};

/// Product commands exposed by `viewright-dev` through `rightkit-qa-host`.
const CMD_PROCESS: &str = "viewright.process";
const CMD_OPEN: &str = "open";
const CMD_WINDOW_BUTTONS: &str = "viewright.window_buttons";
const CMD_WINDOW_COMMANDS: &str = "viewright.window_commands";
const CMD_DRAFTS: &str = "viewright.drafts";
const CMD_READ_STAGED_BOARD: &str = "viewright.read_staged_board";
const CMD_STAGE_BOARD: &str = "viewright.stage_board";
const CMD_FORGET_SETTINGS: &str = "viewright.forget_settings";
const CMD_RESET_WORKSPACE: &str = "viewright.reset_workspace";
const CMD_OPENED_EXTERNALS: &str = "viewright.opened_externals";

#[cfg(test)]
const REGISTERED_COMMANDS: &[&str] = &[
    CMD_PROCESS,
    CMD_OPEN,
    CMD_WINDOW_BUTTONS,
    CMD_WINDOW_COMMANDS,
    CMD_DRAFTS,
    CMD_READ_STAGED_BOARD,
    CMD_STAGE_BOARD,
    CMD_FORGET_SETTINGS,
    CMD_RESET_WORKSPACE,
    CMD_OPENED_EXTERNALS,
];

/// Records external open requests in memory during QA sessions without launching any real browser,
/// mail client, Finder/Explorer, or system Settings window.
struct RecordingOpener(Arc<Mutex<Vec<String>>>);

impl ExternalOpener for RecordingOpener {
    fn open(&self, target: &str) -> Result<(), String> {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .push(target.to_owned());
        Ok(())
    }
}

struct DevEntry {
    session: Option<OwnerSession>,
    opened_externals: Arc<Mutex<Vec<String>>>,
}

impl StartupExtension for DevEntry {
    fn attach(&self, builder: Builder) -> Builder {
        match self.session {
            Some(_) => {
                let recorded_for_read = Arc::clone(&self.opened_externals);
                let recorded_for_reset = Arc::clone(&self.opened_externals);
                rightkit_qa_host::builder("viewright")
                    .readable_storage_keys(&["vr.settings.v1"])
                    .product_command(CMD_PROCESS, |_app, _args| {
                        Ok(serde_json::json!({ "pid": std::process::id() }))
                    })
                    .product_command(CMD_OPEN, |app, args| door_checks::open_file(app, &args))
                    .product_command(CMD_WINDOW_BUTTONS, |app, _args| window_checks::buttons(app))
                    .product_command(CMD_WINDOW_COMMANDS, |app, _args| {
                        window_checks::commands(app)
                    })
                    .product_command(CMD_DRAFTS, |app, args| door_checks::drafts(app, &args))
                    .product_command(CMD_READ_STAGED_BOARD, |app, args| {
                        door_checks::paste_from_board(app, &args)
                    })
                    .product_command(CMD_STAGE_BOARD, |_app, args| {
                        door_checks::stage_board(&args)
                    })
                    .product_command(CMD_FORGET_SETTINGS, |_app, _args| {
                        door_checks::forget_settings()
                    })
                    .product_command(CMD_RESET_WORKSPACE, move |app, _args| {
                        recorded_for_reset
                            .lock()
                            .unwrap_or_else(|e| e.into_inner())
                            .clear();
                        door_checks::reset_workspace(app)
                    })
                    .product_command(CMD_OPENED_EXTERNALS, move |_app, _args| {
                        let targets = recorded_for_read
                            .lock()
                            .unwrap_or_else(|e| e.into_inner())
                            .clone();
                        Ok(serde_json::json!({ "targets": targets }))
                    })
                    .attach_in_owner_session(builder)
            }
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

const PROGRAM: &str = "viewright-dev";
/// Names the tester run whose private profile a session uses.
const RUN_VAR: &str = "VIEWRIGHT_QA_RUN";
/// The file the tester puts in a run's folder. A folder without it is never opened.
const RUN_MARKER: &str = ".viewright-qa-run";

/// The session `right-ctl qa` asked for, on the run's own empty profile; `None` for a plain start.
/// Nothing of the user's is opened, copied or restored.
fn session() -> Option<OwnerSession> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(answer) = isolated::restore_answer(args.iter().cloned()) {
        println!("{answer}");
        std::process::exit(0);
    }
    if args == ["--qa-restart"] {
        println!(r#"{{"restart":true}}"#);
        std::process::exit(0);
    }
    if args != ["--qa-session"] && args != ["--qa-session-again"] {
        return None;
    }
    let folder = viewright_env::var(RUN_VAR)
        .ok_or_else(|| format!("{RUN_VAR} names no run"))
        // `run_folder` checks the name; the profile is one flat folder beside the real one.
        .and_then(|run| isolated::run_folder("viewright-qa", RUN_VAR, Some(run.into())));
    let folder = isolated::or_exit(PROGRAM, folder).replace('/', "-");
    isolated::or_exit(
        PROGRAM,
        startup::use_test_profile(Box::leak(folder.into_boxed_str())),
    );
    let data = isolated::or_exit(PROGRAM, startup::data_folder());
    if !data.join(RUN_MARKER).is_file() {
        isolated::or_exit::<()>(PROGRAM, Err("the run's folder has no tester marker".into()));
    }
    Some(isolated::admit_or_exit(PROGRAM))
}

fn main() {
    #[cfg(target_os = "macos")]
    if viewright_lib::run_ocr_worker_if_requested() {
        return;
    }
    let session = session();
    let opened_externals = Arc::new(Mutex::new(Vec::new()));
    let opener: Option<Arc<dyn ExternalOpener>> = session.is_some().then(|| {
        Arc::new(RecordingOpener(Arc::clone(&opened_externals))) as Arc<dyn ExternalOpener>
    });
    startup::start_with_opener(
        &DevEntry {
            session,
            opened_externals,
        },
        opener,
    );
}

#[cfg(test)]
mod command_contract_tests {
    use super::*;
    use std::collections::HashSet;

    /// Tokens refused by `right-ctl`'s exposure policy (e.g. `viewright.paste_from_board`).
    const FORBIDDEN_EXPOSURE_TOKENS: &[&str] =
        &["paste", "clipboard", "eval", "exec", "shell", "script"];

    #[test]
    fn open_command_is_registered_and_names_are_unique_and_exposable() {
        assert!(
            REGISTERED_COMMANDS.contains(&CMD_OPEN),
            "viewright-dev must expose the 'open' product command for QA sessions"
        );
        let mut seen = HashSet::new();
        for &cmd in REGISTERED_COMMANDS {
            assert!(seen.insert(cmd), "duplicate product command: {cmd}");
            let lower = cmd.to_ascii_lowercase();
            for &token in FORBIDDEN_EXPOSURE_TOKENS {
                assert!(
                    !lower.contains(token),
                    "product command '{cmd}' contains right-ctl forbidden exposure token '{token}'"
                );
            }
        }
    }
}
