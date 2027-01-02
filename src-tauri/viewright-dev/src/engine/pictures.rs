//! Pictures: decoding, camera details, editing in another program, and remote images.

use rightkit_document_workspace::image_decode::{decode_png, fit_within, probe_size, ImageSize};
use rightkit_document_workspace::image_exif::{read_camera_details, read_location};
use rightkit_document_workspace::image_external;
use rightkit_document_workspace::remote_images::RemoteImages;
use rightkit_document_workspace::WorkspaceError;
use rightkit_http::AddressPolicy;
use serde_json::{json, Value};

use super::{arg, file_bytes, unknown, Engine, Reply};

/// The page's identifier for one opening of a document; any text of this length does.
const SESSION: &str = "00000000-0000-0000-0000-000000000000";

pub fn answer(engine: &mut Engine, call: &str, args: &Value) -> Reply {
    if call == "image.fit" {
        let (width, height) = fit_within(
            arg(args, "width")?,
            arg(args, "height")?,
            arg(args, "edge")?,
        );
        return Ok(json!(ImageSize { width, height }));
    }
    // The tests serve pictures from this computer, which the app itself never fetches from.
    if call == "remote.allow_this_computer" {
        engine.images =
            RemoteImages::with_address_policy(AddressPolicy::public_web().allow_loopback());
        return Ok(Value::Null);
    }
    let path: String = arg(args, "path")?;
    match call {
        "image.camera" => {
            let bytes = file_bytes(&path)?;
            Ok(json!({ "camera": read_camera_details(&bytes), "place": read_location(&bytes) }))
        }
        "image.decode" => {
            let bytes = file_bytes(&path)?;
            let size = probe_size(&bytes).map_err(WorkspaceError::from)?;
            let decoded = decode_png(&bytes, arg(args, "edge")?).map_err(WorkspaceError::from)?;
            Ok(json!({ "probed": size, "size": decoded.size, "png": decoded.png }))
        }
        "image.edit" => {
            image_external::edit(&path)?;
            Ok(Value::Null)
        }
        "remote.fetch" => {
            let origin: String = arg(args, "origin")?;
            let (grants, session) = (&engine.broker, SESSION.to_owned());
            engine
                .images
                .set_origin(grants, path.clone(), session.clone(), Some(origin), true)?;
            let source = arg(args, "source")?;
            let fetch = engine.images.fetch(grants, path, session, source);
            Ok(json!(tauri::async_runtime::block_on(fetch)?))
        }
        _ => unknown(call),
    }
}
