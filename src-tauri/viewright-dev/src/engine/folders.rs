//! Folders: the workspace store, pins, the explorer's listings and watches, search, and path text.

use std::cell::RefCell;
use std::ops::ControlFlow;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use rightkit_document_workspace::explorer::{
    entry_path, explorer_list_dir, explorer_open_file, explorer_reveal, explorer_unwatch_dir,
    explorer_watch_dir, require_in_opened_folder, require_opened_folder, within,
};
use rightkit_document_workspace::folder_search::{
    hit_path, run_folder_search, scan_text, FolderSearchRequest, Matcher, ScanEnd,
};
use rightkit_document_workspace::library::{clamp_recent_limit, list_pins, toggle_pin_dir};
use rightkit_document_workspace::{
    document_io, path_text, Db, DocsBackend, ExplorerWatchState, WorkspaceWatcher,
};
use serde_json::{json, Value};

use super::{arg, unknown, Engine, Refusal, Reply, APP};

/// The app's folder watches. What they report is kept, and so are the keys a stop was asked with.
struct Watcher<'a> {
    watches: &'a ExplorerWatchState,
    changes: &'a Arc<Mutex<Vec<String>>>,
    started: &'a RefCell<Vec<String>>,
    stopped: RefCell<Vec<String>>,
}

impl WorkspaceWatcher for Watcher<'_> {
    fn watch_files(&self, _: &[String]) -> Result<(), String> {
        Err("the explorer watches folders only".into())
    }
    fn clear_files(&self) {}
    fn watch_dir(&self, folder: &Path, shown: &str) -> Result<(), String> {
        self.started.borrow_mut().push(shown.to_owned());
        let changes = Arc::clone(self.changes);
        self.watches.watch(folder, shown, move |changed| {
            changes
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push(changed.to_owned());
        })
    }
    fn unwatch_dirs(&self, keys: &[String]) {
        self.stopped.borrow_mut().extend_from_slice(keys);
        self.watches.unwatch(keys);
    }
}

fn stored<T>(result: Result<T, impl std::fmt::Display>) -> Result<T, Refusal> {
    result.map_err(|error| Refusal::coded("store", error))
}

pub fn answer(engine: &mut Engine, call: &str, args: &Value) -> Reply {
    match call.split_once('.').map_or("", |(area, _)| area) {
        "store" => store(engine, call, args),
        "explorer" => explorer(engine, call, args),
        "search" => search(engine, call, args),
        "library" => library(engine, call, args),
        _ => text(call, args),
    }
}

fn store(engine: &mut Engine, call: &str, args: &Value) -> Reply {
    if call == "store.open" {
        let path: String = arg(args, "path")?;
        let (db, degraded) = stored(Db::open_path(Path::new(&path)))?;
        engine.db = Some(db);
        return Ok(json!(degraded.map(|found| json!({
            "inMemory": found.in_memory,
            "movedTo": found.quarantined,
        }))));
    }
    match call {
        "store.hold_reader" => {
            let path: String = arg(args, "path")?;
            let reader = stored(rightkit_db::open_read_only(Path::new(&path)))?;
            stored(reader.execute_batch("BEGIN; SELECT COUNT(*) FROM recent_files;"))?;
            engine.reader = Some(reader);
            Ok(Value::Null)
        }
        "store.release_reader" => {
            engine.reader = None;
            Ok(Value::Null)
        }
        "store.record_recent" => {
            let path: String = arg(args, "path")?;
            stored(engine.db()?.record_recent(&path, "a name", "text"))?;
            Ok(Value::Null)
        }
        "store.save_views" => {
            let db = engine.db()?;
            for path in arg::<Vec<String>>(args, "paths")? {
                stored(db.save_view_state(&path, "reading", None, "a name", "md"))?;
            }
            Ok(Value::Null)
        }
        "store.list_recent" => Ok(json!(stored(
            engine.db()?.list_recent(arg(args, "limit")?)
        )?)),
        "store.pin_folder" => {
            let path: String = arg(args, "path")?;
            Ok(json!(stored(engine.db()?.toggle_pin_dir(&path, "a name"))?))
        }
        "store.purge" => {
            stored(engine.db()?.purge_user_paths())?;
            Ok(Value::Null)
        }
        _ => unknown(call),
    }
}

fn library(engine: &Engine, call: &str, args: &Value) -> Reply {
    match call {
        "library.recent_limit" => Ok(json!(clamp_recent_limit(arg(args, "limit")?))),
        "library.pins" => Ok(json!(list_pins(engine.db()?, &engine.broker)?)),
        "library.pin_folder" => {
            let path: String = arg(args, "path")?;
            let pinned = toggle_pin_dir(engine.db()?, &engine.broker, APP, &path, "a name")?;
            Ok(json!(pinned))
        }
        _ => unknown(call),
    }
}

fn explorer(engine: &Engine, call: &str, args: &Value) -> Reply {
    if call == "explorer.changes" {
        let mut changes = engine
            .changes
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        return Ok(json!(std::mem::take(&mut *changes)));
    }
    if call == "explorer.watched" {
        return Ok(json!(engine.watched.take()));
    }
    if call == "explorer.entry_path" {
        let (dir, name): (String, String) = (arg(args, "dir")?, arg(args, "name")?);
        return Ok(json!(entry_path(&dir, &name, arg(args, "real")?)));
    }
    let path: String = arg(args, "path")?;
    if call == "explorer.within" {
        return Ok(json!(within(&arg::<Vec<String>>(args, "folders")?, &path)));
    }
    let (db, grants) = (engine.db()?, &engine.broker);
    let watcher = Watcher {
        watches: &engine.watches,
        changes: &engine.changes,
        started: &engine.watched,
        stopped: RefCell::default(),
    };
    match call {
        "explorer.list" => {
            let keep: Option<String> = arg(args, "keep")?;
            let keep = keep.as_deref();
            let listing = explorer_list_dir(APP, db, grants, &DocsBackend, &path, keep, &|_| {})?;
            Ok(json!(listing))
        }
        "explorer.open" => {
            let opened = explorer_open_file(APP, db, grants, &DocsBackend, &path)?;
            Ok(json!(opened))
        }
        "explorer.watch" => {
            explorer_watch_dir(APP, db, grants, &watcher, &path)?;
            Ok(Value::Null)
        }
        "explorer.unwatch" => {
            explorer_unwatch_dir(db, grants, &watcher, &path);
            Ok(json!(watcher.stopped.take()))
        }
        "explorer.unwatch_shown" => {
            engine.watches.unwatch(&[path]);
            Ok(Value::Null)
        }
        "explorer.reveal" => {
            explorer_reveal(APP, db, grants, &path)?;
            Ok(Value::Null)
        }
        "explorer.folder_is_open" => {
            require_opened_folder(db, grants, &path)?;
            Ok(Value::Null)
        }
        "explorer.item_is_open" => {
            require_in_opened_folder(db, grants, &path)?;
            Ok(Value::Null)
        }
        _ => unknown(call),
    }
}

fn search(engine: &Engine, call: &str, args: &Value) -> Reply {
    match call {
        "search.run" => {
            let request: FolderSearchRequest = arg(args, "request")?;
            let (mut hits, mut end) = (Vec::new(), None);
            let cancel = AtomicBool::new(false);
            run_folder_search(
                &request,
                engine.db()?,
                &engine.broker,
                &cancel,
                &mut |batch| {
                    hits.extend(batch.hits);
                    end = batch.end;
                    true
                },
            )?;
            Ok(json!({ "hits": hits, "end": end }))
        }
        "search.hit_path" => {
            let (asked, root, hit): (String, String, String) =
                (arg(args, "asked")?, arg(args, "root")?, arg(args, "hit")?);
            let real = arg(args, "real")?;
            Ok(json!(hit_path(
                &asked,
                Path::new(&root),
                Path::new(&hit),
                real
            )))
        }
        "search.scan_file" => scan_file(args),
        _ => unknown(call),
    }
}

/// Scan one file: with `budget`, how many matches it takes, and where a visit that breaks off after that
/// many ends; with `stop_after`, how many it visits when the search is stopped at that match.
fn scan_file(args: &Value) -> Reply {
    let text = String::from_utf8(super::file_bytes(&arg::<String>(args, "path")?)?)
        .map_err(|error| Refusal::coded("request", error))?;
    let matcher = Matcher::new(&arg(args, "request")?)?;
    let stop = AtomicBool::new(false);
    let named = |end| match end {
        ScanEnd::Done => "done",
        ScanEnd::Cancelled => "cancelled",
        ScanEnd::Limit => "limit",
    };
    if let Some(stop_after) = arg::<Option<u64>>(args, "stop_after")? {
        let mut visited = 0_u64;
        let end = matcher.visit_spans(&text, &stop, &mut |_, _| {
            visited += 1;
            if visited == stop_after {
                stop.store(true, Ordering::Relaxed);
            }
            ControlFlow::Continue(())
        });
        return Ok(json!({ "end": named(end), "visited": visited }));
    }
    let budget: u32 = arg(args, "budget")?;
    let mut visited = 0_u32;
    let broken_off = matcher.visit_spans(&text, &stop, &mut |_, _| {
        visited += 1;
        if visited > budget {
            ControlFlow::Break(())
        } else {
            ControlFlow::Continue(())
        }
    });
    let mut taken = Vec::new();
    let end = scan_text(&text, &matcher, &stop, budget, &mut taken);
    Ok(json!({
        "end": named(end),
        "brokenOff": named(broken_off),
        "visited": visited,
        "taken": taken.len(),
    }))
}

fn text(call: &str, args: &Value) -> Reply {
    match call {
        "text.below" => {
            let (root, path): (String, String) = (arg(args, "root")?, arg(args, "path")?);
            Ok(json!(path_text::text_below(&root, &path)))
        }
        "text.order" => {
            let (a, b): (String, String) = (arg(args, "a")?, arg(args, "b")?);
            Ok(json!(document_io::natural_cmp(&a, &b) as i8))
        }
        _ => unknown(call),
    }
}
