//! What ViewRight itself decides: links, previews, tabs, terms, file types, menus and site folders.

use std::path::{Path, PathBuf};

use rightkit_document_workspace::tauri_host::html_assets::{
    grant_chosen_site_root, granted_document,
};
use rightkit_document_workspace::tauri_host::menu::Shortcut;
use rightkit_document_workspace::tauri_host::{document_stream, pdf_adapter};
use rightkit_tauri_shell::nav::NavDecision;
use rightkit_tauri_shell::preview::{interactive_csp, KIND_INTERACTIVE, KIND_MDX, MDX_CSP};
use rightkit_tauri_shell::{associations, site};
use serde_json::{json, Map, Value};
use viewright_lib::engine;

use super::{arg, unknown, Engine, Refusal, Reply};

fn failed(error: impl std::fmt::Display) -> Refusal {
    Refusal::coded("host", error)
}

pub fn answer(state: &mut Engine, call: &str, args: &Value) -> Reply {
    match call {
        "link.decide" => {
            let url = tauri::Url::parse(&arg::<String>(args, "url")?).map_err(failed)?;
            Ok(match engine::link_policy().decide(&url) {
                NavDecision::Allow => json!("allow"),
                NavDecision::Block => json!("block"),
                NavDecision::External { url } => json!({ "external": url }),
            })
        }
        "preview.store" => {
            let store = engine::preview_store().map_err(failed)?;
            Ok(json!({
                "kinds": store.kinds(),
                "interactiveKind": KIND_INTERACTIVE,
                "mdxKind": KIND_MDX,
                "interactive": store.csp(KIND_INTERACTIVE),
                "interactivePreset": interactive_csp("viewright-site").map_err(failed)?,
                "mdx": store.csp(KIND_MDX),
                "mdxPreset": MDX_CSP,
            }))
        }
        "preview.trust" => {
            let trust = engine::preview_trust();
            let window: String = arg(args, "window")?;
            Ok(json!({
                "trusted": trust.trusts_label(&window),
                "register": trust.enables("register"),
                "revoke": trust.enables("revoke"),
                "pageToolsWindow": engine::PAGE_TOOLS_WINDOW,
            }))
        }
        "tabs.forget_unopenable" => {
            let (db, saved) = (state.db()?, arg::<Vec<(String, bool)>>(args, "tabs")?);
            let saved: Vec<(&str, bool)> = saved.iter().map(|(p, a)| (p.as_str(), *a)).collect();
            db.save_session(&saved).map_err(failed)?;
            engine::forget_unopenable(db)?;
            Ok(json!(db.load_session().map_err(failed)?))
        }
        "terms.shipped" => {
            let manifest = engine::shipped_terms()?;
            Ok(json!({ "version": manifest.version(), "hash": manifest.documents_hash() }))
        }
        "terms.read" => {
            let older: Map<String, Value> = arg(args, "older")?;
            let receipt: PathBuf = arg(args, "receipt")?;
            let service = engine::terms_at(receipt, move || Some(older.clone()))?;
            let read = service.read().map_err(failed)?;
            Ok(json!(read.map(|record| json!({
                "version": record.version,
                "hash": record.documents_hash,
                "acceptedAt": record.accepted_at,
            }))))
        }
        "types.spec" => {
            let spec = engine::file_types("app.viewright");
            let spec = associations::validate_spec(&spec).map_err(failed)?;
            let groups = spec.groups.into_iter().map(|group| {
                json!({
                    "id": group.id,
                    "extensions": group.extensions,
                    "utis": group.utis,
                    "windows": group.windows_prog_id,
                })
            });
            Ok(groups.collect())
        }
        #[cfg(windows)]
        "window.background" => {
            use rightkit_tauri_shell::webview2_env as shell;
            let planned = shell::plan(&engine::first_paint()).map_err(failed)?;
            let set = planned
                .into_iter()
                .find(|(name, _)| *name == shell::ENV_DEFAULT_BACKGROUND_COLOR);
            Ok(json!(set.map(|(_, value)| value.to_string())))
        }
        "menu.keys" => Ok(json!({
            "reopen": Shortcut::ReopenClosed.accelerator(),
            "sidebar": Shortcut::ToggleSidebar.accelerator(),
            "replace": Shortcut::Replace.accelerator(),
        })),
        "stream.limit" => {
            let path: String = arg(args, "path")?;
            Ok(json!(
                document_stream::policy().max_bytes_for(Path::new(&path))
            ))
        }
        "pdf.readable" => pdf_adapter::readable(&arg::<String>(args, "path")?, &state.broker)
            .map(Value::from)
            .map_err(|error| Refusal::coded(error.code(), "refused")),
        "site.infer" => {
            let document: PathBuf = arg(args, "document")?;
            let found = site::infer_site_root_report(&document, engine::site_policy());
            Ok(json!(found.map(
                |f| json!({ "root": f.root, "marker": f.marker_found })
            )))
        }
        "site.document" => {
            let path: String = arg(args, "path")?;
            Ok(json!(granted_document(&state.broker, &path)?))
        }
        "site.choose" => {
            let (document, folder): (String, PathBuf) =
                (arg(args, "document")?, arg(args, "folder")?);
            Ok(json!(grant_chosen_site_root(
                &state.broker,
                &document,
                &folder
            )?))
        }
        _ => unknown(call),
    }
}
