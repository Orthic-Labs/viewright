//! Documents: grants, reading and saving, links between documents, Markdown assets and settings.

use std::path::{Path, PathBuf};

use rightkit_document_workspace::document_io::{
    decode_hex_path, open_linked_document, parse_write_request, read_document, save_document,
    write_document_payload, write_document_payload_checked, LinkedDocumentPolicy, WriteBody,
    WritePayload, SOURCE_SHA256_HEADER,
};
use rightkit_document_workspace::markdown_index::index_markdown_folder;
use rightkit_document_workspace::markdown_resources::{
    inspect_markdown_resources, is_safe_svg, rollback_markdown_asset, save_markdown_asset,
    MAX_INSPECTION_TEXT_BYTES, MAX_MARKDOWN_TARGET_BYTES,
};
use rightkit_document_workspace::settings::{SettingsStore, BRIDGE_KEYS, SETTINGS_KEY};
use rightkit_document_workspace::tauri_host::dialogs::regrant_saved_file;
use rightkit_document_workspace::{authorize_existing_for_read, broker_error, DocsBackend};
use serde_json::{json, Value};

use super::{arg, unknown, Engine, Refusal, Reply, APP};

/// The header a raw save names its file in, as `document_host::config` gives it to the page.
const PATH_HEADER: &str = "x-viewright-path-hex";

pub fn answer(engine: &mut Engine, call: &str, args: &Value) -> Reply {
    match call.split_once('.').map_or("", |(area, _)| area) {
        "path" => path(engine, call, args),
        "document" => document(engine, call, args),
        "markdown" => markdown(engine, call, args),
        "settings" => settings(engine, call, args),
        _ => error(call, args),
    }
}

fn path(engine: &Engine, call: &str, args: &Value) -> Reply {
    let path: String = arg(args, "path")?;
    match call {
        "path.grant" => Ok(json!(engine.broker.grant_existing_file_path(&path)?)),
        // As the app knows a file it opened on a share earlier: by its text, without asking the server.
        "path.grant_by_text" => Ok(json!(engine
            .broker
            .grant_normalized(PathBuf::from(&path))?)),
        "path.readable" => Ok(json!(
            authorize_existing_for_read(&path, &engine.broker).map_err(broker_error)?
        )),
        "path.regrant_saved" => Ok(json!(regrant_saved_file(&engine.broker, &path)?)),
        _ => unknown(call),
    }
}

fn document(engine: &Engine, call: &str, args: &Value) -> Reply {
    let grants = &engine.broker;
    match call {
        "document.hex_path" => Ok(json!(decode_hex_path(&arg::<String>(args, "hex")?)?)),
        "document.open_link" => {
            let site: Option<PathBuf> = arg(args, "site")?;
            let (origin, from): (Option<String>, Option<String>) =
                (arg(args, "origin")?, arg(args, "from")?);
            let policy = LinkedDocumentPolicy {
                app_name: APP,
                is_openable: &|path| {
                    rightkit_docs::files::is_openable_format(&path.to_string_lossy())
                },
                site_root: &|_| site.clone(),
                grant: &|path| grants.grant_normalized(path),
            };
            let target: String = arg(args, "target")?;
            let opened =
                open_linked_document(grants, &policy, origin.as_deref(), from.as_deref(), &target)?;
            Ok(json!(opened))
        }
        "document.read_digest" => {
            let path: String = arg(args, "path")?;
            let read = read_document(engine.db()?, grants, &DocsBackend, &path)?;
            Ok(json!(read.source_sha256))
        }
        // The save command as the page sends it: the bytes with headers, or one JSON object.
        "document.save_raw" => {
            let (path, body): (String, String) = (arg(args, "path_hex")?, arg(args, "body")?);
            let digest: Option<String> = arg(args, "digest")?;
            let body = WriteBody::Raw(body.as_bytes());
            let request = parse_write_request(body, PATH_HEADER, |header| match header {
                PATH_HEADER => Some(path.as_str()),
                SOURCE_SHA256_HEADER => digest.as_deref(),
                _ => None,
            })?;
            Ok(json!(save_document(grants, &DocsBackend, request)?))
        }
        "document.save_json" => {
            let request =
                parse_write_request(WriteBody::Json(&args["body"]), PATH_HEADER, |_| None)?;
            Ok(json!(save_document(grants, &DocsBackend, request)?))
        }
        "document.write" => {
            let path: String = arg(args, "path")?;
            let payload = match arg::<Option<String>>(args, "base64")? {
                Some(text) => WritePayload::Base64(text),
                None => WritePayload::Raw(arg::<String>(args, "raw")?.into_bytes()),
            };
            match arg::<Option<String>>(args, "digest")? {
                Some(digest) => write_document_payload_checked(
                    grants,
                    &DocsBackend,
                    &path,
                    payload,
                    Some(&digest),
                )?,
                None => write_document_payload(grants, &DocsBackend, &path, payload)?,
            }
            Ok(Value::Null)
        }
        _ => unknown(call),
    }
}

fn markdown(engine: &Engine, call: &str, args: &Value) -> Reply {
    match call {
        "markdown.save_asset" => {
            let request = arg(args, "request")?;
            let saved = save_markdown_asset(request, &engine.broker, &engine.assets)?;
            Ok(json!(saved))
        }
        "markdown.undo_asset" => {
            let token: String = arg(args, "token")?;
            Ok(json!(rollback_markdown_asset(&engine.assets, &token)?))
        }
        "markdown.inspect" => {
            let path: String = arg(args, "path")?;
            let requests = arg(args, "requests")?;
            Ok(json!(inspect_markdown_resources(
                &engine.broker,
                &path,
                requests
            )?))
        }
        "markdown.limits" => Ok(json!({
            "text": MAX_INSPECTION_TEXT_BYTES,
            "file": MAX_MARKDOWN_TARGET_BYTES,
        })),
        "markdown.safe_svg" => Ok(json!(is_safe_svg(arg::<String>(args, "svg")?.as_bytes()))),
        "markdown.index" => {
            let path: String = arg(args, "path")?;
            let found = index_markdown_folder(Path::new(&path), arg(args, "recursive")?)?;
            Ok(json!(found))
        }
        _ => unknown(call),
    }
}

fn settings(engine: &mut Engine, call: &str, args: &Value) -> Reply {
    match call {
        "settings.keys" => return Ok(json!(BRIDGE_KEYS)),
        "settings.open" => {
            let parent: Option<PathBuf> = arg(args, "parent")?;
            engine.settings = Some(SettingsStore::new(parent, arg::<String>(args, "name")?));
            return Ok(Value::Null);
        }
        "settings.open_in" => {
            let folder: PathBuf = arg(args, "folder")?;
            engine.settings = Some(SettingsStore::in_app_folder(
                folder,
                arg::<String>(args, "name")?,
            ));
            return Ok(Value::Null);
        }
        _ => {}
    }
    let store = engine
        .settings
        .as_ref()
        .ok_or_else(|| Refusal::coded("request", "call settings.open first"))?;
    let key: Option<String> = arg(args, "key")?;
    let key = key.as_deref().unwrap_or(SETTINGS_KEY);
    match call {
        "settings.get" => Ok(store.get(key, arg(args, "with_revision")?)?),
        "settings.set" => {
            let written = store.set(key, &arg::<String>(args, "value")?, None, None)?;
            Ok(json!({
                "diagnostics": written.diagnostics_enabled(),
                "committed": written.committed,
                "answer": written.answer,
            }))
        }
        "settings.diagnostics" => Ok(json!({
            "saved": store.persisted_diagnostics_enabled(),
            "startup": store.startup_diagnostics_enabled(),
        })),
        _ => unknown(call),
    }
}

fn error(call: &str, args: &Value) -> Reply {
    match call {
        "error.from_broker" => Err(broker_error(arg(args, "message")?).into()),
        _ => unknown(call),
    }
}
