//! Corpus probe: rightkit-pdf 0.2.0 (crates.io) against 0.2.1 (snapshot) on the ViewRight QA corpus.
//!
//! Both engines are driven through the entry points ViewRight's `pdf_adapter.rs` uses
//! (`page_graph_from_bytes`, `compose_candidate_on_base`, `expected_text_checks`, stage, and
//! `commit::commit_pdf_save`), each through its own crate. Graphs and commands cross the version
//! boundary as JSON, so the two type families never meet.
//!
//! Environment knobs (all optional):
//!   PROBE_CORPUS      corpus directory                       (default: ViewRight .qa-corpus)
//!   PROBE_PAGES       pages tested per file                  (default 8)
//!   PROBE_PER_PAGE    same-font replacements per page        (default 25)
//!   PROBE_SUBST_PER_PAGE  changed-font replacements per page (default 3)
//!   PROBE_ONLY        substring filter on file names         (default: all)

use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const DEFAULT_CORPUS: &str = "/Volumes/D/claude/viewright/.qa-corpus";
const OUT_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/out");
/// Inspection differences: geometry closer than this (points) is "equal".
const GEOM_TOL: f64 = 0.1;
/// A neighbouring span that moved more than this (points) is reported.
const MOVE_TOL: f64 = 0.5;
/// One operation (inspect / compose+save) in the new version slower than this is a failure entry
/// when the old version finished the same operation within it.
const OP_BUDGET: Duration = Duration::from_secs(60);
const CAP: usize = 200;
const ADD_TEXT: &str = "ViewRight probe text";

// ---------------------------------------------------------------------------------------------
// Progress / watchdog (a hang cannot be caught; the progress lines and the watchdog name it)
// ---------------------------------------------------------------------------------------------

static LAST_BEAT: AtomicU64 = AtomicU64::new(0);
static LABEL: Mutex<String> = Mutex::new(String::new());
/// Running number of render-check cases written to `<out>/render/<n>.pdf`.
static RENDER_SEQ: AtomicU64 = AtomicU64::new(0);

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
fn beat() {
    LAST_BEAT.store(now_secs(), Ordering::Relaxed);
}
fn label(s: &str) {
    if let Ok(mut l) = LABEL.lock() {
        *l = s.to_string();
    }
    beat();
}
fn start_watchdog() {
    beat();
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_secs(30));
        let idle = now_secs().saturating_sub(LAST_BEAT.load(Ordering::Relaxed));
        if idle >= 60 {
            let l = LABEL.lock().map(|l| l.clone()).unwrap_or_default();
            println!("PROBE-WATCHDOG no progress for {idle}s in: {l}");
        }
    });
}

// ---------------------------------------------------------------------------------------------
// Engine plumbing: one macro, instantiated once per crate version
// ---------------------------------------------------------------------------------------------

struct Saved {
    bytes: Vec<u8>,
    mode_before: Option<u32>,
    mode_after: Option<u32>,
}

#[cfg(unix)]
fn set_mode_600(p: &Path) {
    use std::os::unix::fs::PermissionsExt;
    let _ = std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o600));
}
#[cfg(not(unix))]
fn set_mode_600(_p: &Path) {}
#[cfg(unix)]
fn mode_of(p: &Path) -> Option<u32> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p)
        .ok()
        .map(|m| m.permissions().mode() & 0o7777)
}
#[cfg(not(unix))]
fn mode_of(_p: &Path) -> Option<u32> {
    None
}

// 0.2.0 has no `stage_prepared_save_against_base`; ViewRight's current adapter uses
// `stage_prepared_save`. 0.2.1 adds the base-checked variant (CHANGELOG, finding 2), which the
// probe uses for the new engine because it is the stricter path a migration should adopt.
fn stage_old(
    store: &pdf_old::save::PdfSaveTokenStore,
    path: &str,
    sha: &str,
    _base: &[u8],
    candidate: Vec<u8>,
    pages: Vec<u32>,
    expected: Vec<pdf_old::save::ExpectedTextCheck>,
) -> Result<String, String> {
    pdf_old::save::stage_prepared_save(store, path, sha, sha, candidate, pages, expected)
        .map(|m| m.token)
        .map_err(|e| format!("stage:{}", e.code()))
}
fn stage_new(
    store: &pdf_new::save::PdfSaveTokenStore,
    path: &str,
    sha: &str,
    base: &[u8],
    candidate: Vec<u8>,
    pages: Vec<u32>,
    expected: Vec<pdf_new::save::ExpectedTextCheck>,
) -> Result<String, String> {
    pdf_new::save::stage_prepared_save_against_base(
        store, path, sha, sha, base, candidate, pages, expected,
    )
    .map(|m| m.token)
    .map_err(|e| format!("stage:{}", e.code()))
}

macro_rules! engine {
    ($m:ident, $krate:ident, $stage:path) => {
        mod $m {
            use super::*;

            pub fn inspect(bytes: &[u8], page: u32) -> Result<Value, String> {
                let g = $krate::inspect::page_graph_from_bytes(bytes, page)
                    .map_err(|e| e.code().to_string())?;
                serde_json::to_value(&g).map_err(|e| format!("serialize:{e}"))
            }

            pub fn catalog() -> Vec<Value> {
                let entries = $krate::font::FontCatalog::shared().list_entries();
                match serde_json::to_value(&entries) {
                    Ok(Value::Array(a)) => a,
                    _ => Vec::new(),
                }
            }

            /// ViewRight's save path: compose on base, stage (structural recheck), commit through
            /// the crate's own `commit_pdf_save`. `work` is the on-disk working copy; it is
            /// (re)written from `bytes` and set to 0o600 first.
            pub fn save(bytes: &[u8], cmds: &Value, work: &Path) -> Result<Saved, String> {
                let cmds: Vec<$krate::model::PdfEditCommand> = serde_json::from_value(cmds.clone())
                    .map_err(|e| format!("command-json:{e}"))?;
                let sha = $krate::model::document_sha256(bytes);
                let composed = $krate::compose::compose_candidate_on_base(
                    &sha,
                    bytes,
                    &cmds,
                    $krate::font::FontCatalog::shared(),
                )
                .map_err(|e| format!("compose:{}", e.code()))?;

                std::fs::write(work, bytes).map_err(|e| format!("io-write:{e}"))?;
                set_mode_600(work);
                let mode_before = mode_of(work);

                let store = $krate::save::PdfSaveTokenStore::default();
                let expected = $krate::save::expected_text_checks(&cmds);
                let path_str = work.to_string_lossy().to_string();
                let token = $stage(
                    &store,
                    &path_str,
                    &sha,
                    bytes,
                    composed.bytes,
                    composed.affected_pages,
                    expected,
                )?;
                $krate::commit::commit_pdf_save(&store, &token, None).map_err(|e| match e {
                    $krate::commit::CommitError::Edit(x) => format!("commit:{}", x.code()),
                    other => format!("commit-io:{other}"),
                })?;
                let mode_after = mode_of(work);
                let saved = std::fs::read(work).map_err(|e| format!("io-read:{e}"))?;
                Ok(Saved {
                    bytes: saved,
                    mode_before,
                    mode_after,
                })
            }
        }
    };
}
engine!(old_engine, pdf_old, stage_old);
engine!(new_engine, pdf_new, stage_new);

#[derive(Clone, Copy)]
struct Eng {
    name: &'static str,
    inspect: fn(&[u8], u32) -> Result<Value, String>,
    save: fn(&[u8], &Value, &Path) -> Result<Saved, String>,
    catalog: fn() -> Vec<Value>,
}
const OLD: Eng = Eng {
    name: "old",
    inspect: old_engine::inspect,
    save: old_engine::save,
    catalog: old_engine::catalog,
};
const NEW: Eng = Eng {
    name: "new",
    inspect: new_engine::inspect,
    save: new_engine::save,
    catalog: new_engine::catalog,
};

fn guard<T>(f: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    match catch_unwind(AssertUnwindSafe(f)) {
        Ok(r) => r,
        Err(p) => {
            let msg = if let Some(s) = p.downcast_ref::<&str>() {
                s.to_string()
            } else if let Some(s) = p.downcast_ref::<String>() {
                s.clone()
            } else {
                "unknown".to_string()
            };
            Err(format!("panic:{msg}"))
        }
    }
}
fn timed<T>(f: impl FnOnce() -> Result<T, String>) -> (Result<T, String>, Duration) {
    let t = Instant::now();
    beat();
    let r = guard(f);
    beat();
    (r, t.elapsed())
}

// ---------------------------------------------------------------------------------------------
// Graph helpers (graphs are serde_json::Value)
// ---------------------------------------------------------------------------------------------

fn islands(g: &Value) -> &[Value] {
    g["islands"].as_array().map(|a| a.as_slice()).unwrap_or(&[])
}
fn text(i: &Value) -> &str {
    i["text"].as_str().unwrap_or("")
}
fn norm(s: &str) -> String {
    s.chars().filter(|c| !c.is_whitespace()).collect()
}
fn f64_at(v: &Value, i: usize) -> f64 {
    v.get(i).and_then(|x| x.as_f64()).unwrap_or(0.0)
}
fn bbox(i: &Value) -> [f64; 4] {
    let mut b = [f64::MAX, f64::MAX, f64::MIN, f64::MIN];
    if let Some(qs) = i["quads"].as_array() {
        for q in qs {
            if let Some(a) = q.as_array() {
                for k in 0..a.len() / 2 {
                    let x = a[2 * k].as_f64().unwrap_or(0.0);
                    let y = a[2 * k + 1].as_f64().unwrap_or(0.0);
                    b[0] = b[0].min(x);
                    b[1] = b[1].min(y);
                    b[2] = b[2].max(x);
                    b[3] = b[3].max(y);
                }
            }
        }
    }
    if b[0] == f64::MAX {
        [0.0; 4]
    } else {
        b
    }
}
fn bbox_dist(a: &[f64; 4], b: &[f64; 4]) -> f64 {
    (0..4).map(|k| (a[k] - b[k]).abs()).fold(0.0, f64::max)
}
fn center(b: &[f64; 4]) -> (f64, f64) {
    ((b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0)
}
/// Address of an island's first source span, the identity used to pair islands across versions.
fn key_of(i: &Value) -> String {
    match i["locator"]["spans"].as_array().and_then(|s| s.first()) {
        Some(s) => format!(
            "{}:{}:{}:{}:{}:{}",
            s["streamRef"][0],
            s["streamRef"][1],
            s["contentsIndex"],
            s["operatorIndex"],
            s["operandIndex"],
            s["glyphStart"]
        ),
        None => format!("id:{}", i["id"]),
    }
}
/// Key -> index, only for keys that occur exactly once (an ambiguous key pairs nothing).
fn unique_keys(list: &[Value]) -> HashMap<String, usize> {
    let mut seen: HashMap<String, Vec<usize>> = HashMap::new();
    for (k, i) in list.iter().enumerate() {
        seen.entry(key_of(i)).or_default().push(k);
    }
    seen.into_iter()
        .filter(|(_, v)| v.len() == 1)
        .map(|(k, v)| (k, v[0]))
        .collect()
}
/// Largest absolute difference between two numbers or two number arrays; infinity if shapes differ.
fn num_diff(a: &Value, b: &Value) -> f64 {
    match (a.as_array(), b.as_array()) {
        (Some(x), Some(y)) => {
            if x.len() != y.len() {
                return f64::INFINITY;
            }
            x.iter()
                .zip(y)
                .map(|(p, q)| num_diff(p, q))
                .fold(0.0, f64::max)
        }
        (None, None) => match (a.as_f64(), b.as_f64()) {
            (Some(p), Some(q)) => (p - q).abs(),
            _ => {
                if a == b {
                    0.0
                } else {
                    f64::INFINITY
                }
            }
        },
        _ => f64::INFINITY,
    }
}
fn push_cap(v: &mut Vec<Value>, x: Value) {
    if v.len() < CAP {
        v.push(x);
    }
}

/// Same sample rule as the first probe: the first alphabetic word of five or more letters has its
/// first letter moved to the end.
fn rotate(t: &str) -> Option<String> {
    let chars: Vec<char> = t.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_ascii_alphabetic() {
            let s = i;
            while i < chars.len() && chars[i].is_ascii_alphabetic() {
                i += 1;
            }
            if i - s >= 5 {
                let word: String = chars[s..i].iter().collect();
                let rot: String = chars[s + 1..i]
                    .iter()
                    .chain(std::iter::once(&chars[s]))
                    .collect();
                if rot != word {
                    return Some(
                        chars[..s].iter().collect::<String>()
                            + &rot
                            + &chars[i..].iter().collect::<String>(),
                    );
                }
            }
        } else {
            i += 1;
        }
    }
    None
}

/// Baseline y of an island. Accepts `[x, y]`, `[[x, y], ...]` (first point) or `{"y": v}`. The shape
/// is not checked against the crate's model; an unknown shape yields None and the island is skipped.
fn baseline_y(i: &Value) -> Option<f64> {
    let b = &i["baseline"];
    if let Some(y) = b.get("y").and_then(|v| v.as_f64()) {
        return Some(y);
    }
    let a = b.as_array()?;
    if a.first()?.is_number() {
        return a.get(1)?.as_f64();
    }
    a.first()?.as_array()?.get(1)?.as_f64()
}

/// Adjacent same-line pair for the batch check: two editable, rotatable islands whose baselines are
/// within 0.5 pt, whose boxes do not overlap in x, with the smallest horizontal gap. Returns the
/// left and right island indices and the gap in points.
fn same_line_pair(isl: &[Value]) -> Option<(usize, usize, f64)> {
    let cands: Vec<(usize, [f64; 4], f64)> = isl
        .iter()
        .enumerate()
        .filter(|(_, i)| i["editable"] == json!(true) && rotate(text(i)).is_some())
        .filter_map(|(k, i)| Some((k, bbox(i), baseline_y(i)?)))
        .collect();
    let mut best: Option<(f64, usize, usize)> = None;
    for (a, (ka, ba, ya)) in cands.iter().enumerate() {
        for (kb, bb, yb) in &cands[a + 1..] {
            if (ya - yb).abs() > 0.5 {
                continue;
            }
            let (l, r, gap) = if ba[2] <= bb[0] {
                (*ka, *kb, bb[0] - ba[2])
            } else if bb[2] <= ba[0] {
                (*kb, *ka, ba[0] - bb[2])
            } else {
                continue;
            };
            if best.map_or(true, |(g, _, _)| gap < g) {
                best = Some((gap, l, r));
            }
        }
    }
    best.map(|(g, l, r)| (l, r, g))
}

// ---------------------------------------------------------------------------------------------
// Inspection comparison (old vs new, field by field)
// ---------------------------------------------------------------------------------------------

fn compare_page(
    page: u32,
    old: &Value,
    new: &Value,
    counts: &mut BTreeMap<String, u32>,
    samples: &mut Vec<Value>,
) {
    let mut note = |kind: &str, span: usize, detail: Value| {
        *counts.entry(kind.to_string()).or_default() += 1;
        push_cap(
            samples,
            json!({"page": page, "span": span, "kind": kind, "detail": detail}),
        );
    };
    for f in ["mediaBox", "cropBox", "rotation"] {
        if num_diff(&old[f], &new[f]) > GEOM_TOL {
            note(
                "page-box",
                0,
                json!({"field": f, "old": old[f], "new": new[f]}),
            );
        }
    }
    let oi = islands(old);
    let ni = islands(new);
    if oi.len() != ni.len() {
        note("island-count", 0, json!({"old": oi.len(), "new": ni.len()}));
    }
    let omap = unique_keys(oi);
    let mut paired_old = vec![false; oi.len()];
    for (k, n) in ni.iter().enumerate() {
        let Some(&j) = omap.get(&key_of(n)) else {
            note("island-only-new", k, json!({"text": text(n)}));
            continue;
        };
        paired_old[j] = true;
        let o = &oi[j];
        if text(o) != text(n) {
            let kind = if norm(text(o)) == norm(text(n)) {
                "text-whitespace"
            } else {
                "text"
            };
            note(kind, k, json!({"old": text(o), "new": text(n)}));
        }
        let (bo, bn) = (bbox(o), bbox(n));
        let d = bbox_dist(&bo, &bn);
        if d > GEOM_TOL
            || o["quads"].as_array().map(|a| a.len()) != n["quads"].as_array().map(|a| a.len())
        {
            note(
                "geometry",
                k,
                json!({"maxDelta": d, "old": bo, "new": bn, "text": text(n)}),
            );
        }
        if num_diff(&o["baseline"], &n["baseline"]) > GEOM_TOL {
            note(
                "baseline",
                k,
                json!({"old": o["baseline"], "new": n["baseline"], "text": text(n)}),
            );
        }
        let (ao, an) = (&o["appearance"], &n["appearance"]);
        if ao["fontId"] != an["fontId"] {
            note(
                "font-id",
                k,
                json!({"old": ao["fontId"], "new": an["fontId"], "text": text(n)}),
            );
        }
        if ao["family"] != an["family"] {
            note(
                "family",
                k,
                json!({"old": ao["family"], "new": an["family"], "text": text(n)}),
            );
        }
        if num_diff(&ao["sizePt"], &an["sizePt"]) > 0.01 {
            note(
                "size",
                k,
                json!({"old": ao["sizePt"], "new": an["sizePt"], "text": text(n)}),
            );
        }
        if num_diff(&ao["color"], &an["color"]) > 0.001 {
            note(
                "color",
                k,
                json!({"old": ao["color"], "new": an["color"], "text": text(n)}),
            );
        }
        if o["editable"] != n["editable"] {
            note(
                "editable",
                k,
                json!({"old": o["editable"], "new": n["editable"], "blocker": n["editBlocker"], "text": text(n)}),
            );
        }
    }
    for (j, p) in paired_old.iter().enumerate() {
        if !p {
            note("island-only-old", j, json!({"text": text(&oi[j])}));
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Post-save evaluation: replacement read back, neighbours unchanged and unmoved
// ---------------------------------------------------------------------------------------------

struct Eval {
    readback: bool,
    readback_norm: bool,
    text_changed: Vec<Value>,
    max_move: Option<f64>,
    worst: Option<Value>,
    over_tol: Vec<Value>,
    checked: bool,
}

/// `base` is the new engine's inspection of the original page; `post` its inspection of the saved
/// page. `target` is the base island being replaced (None for add text). `exact` demands the
/// island text equals `after` byte for byte; otherwise whitespace is ignored and containing is
/// enough.
fn evaluate(
    base: &[Value],
    target: Option<usize>,
    post: &[Value],
    after: &str,
    exact: bool,
) -> Eval {
    let na = norm(after);
    let exact_c: Vec<usize> = post
        .iter()
        .enumerate()
        .filter(|(_, i)| text(i) == after)
        .map(|(k, _)| k)
        .collect();
    let norm_c: Vec<usize> = post
        .iter()
        .enumerate()
        .filter(|(_, i)| {
            let n = norm(text(i));
            n == na || n.contains(&na)
        })
        .map(|(k, _)| k)
        .collect();
    let readback = if exact {
        !exact_c.is_empty()
    } else {
        !norm_c.is_empty()
    };
    let readback_norm = !norm_c.is_empty();
    let mut ev = Eval {
        readback,
        readback_norm,
        text_changed: Vec::new(),
        max_move: None,
        worst: None,
        over_tol: Vec::new(),
        checked: false,
    };
    let cands = if !exact_c.is_empty() {
        &exact_c
    } else {
        &norm_c
    };
    if cands.is_empty() {
        return ev;
    }
    let picked = match target {
        Some(t) => {
            let c = center(&bbox(&base[t]));
            *cands
                .iter()
                .min_by(|a, b| {
                    let (pa, pb) = (center(&bbox(&post[**a])), center(&bbox(&post[**b])));
                    let da = (pa.0 - c.0).abs() + (pa.1 - c.1).abs();
                    let db = (pb.0 - c.0).abs() + (pb.1 - c.1).abs();
                    da.partial_cmp(&db).unwrap_or(std::cmp::Ordering::Equal)
                })
                .unwrap()
        }
        None => cands[0],
    };
    ev.checked = true;

    // Group the post islands (minus the picked one) by exact text, then match each base neighbour
    // to the nearest unconsumed island of equal text.
    let mut by_text: HashMap<&str, Vec<(usize, [f64; 4], bool)>> = HashMap::new();
    for (k, i) in post.iter().enumerate() {
        if k != picked {
            by_text
                .entry(text(i))
                .or_default()
                .push((k, bbox(i), false));
        }
    }
    for (k, b) in base.iter().enumerate() {
        if Some(k) == target {
            continue;
        }
        let bb = bbox(b);
        let slot = by_text.get_mut(text(b)).and_then(|v| {
            let mut best: Option<usize> = None;
            let mut best_d = f64::MAX;
            for (n, (_, pb, used)) in v.iter().enumerate() {
                if *used {
                    continue;
                }
                let d = (0..4).map(|q| (pb[q] - bb[q]).abs()).sum::<f64>();
                if d < best_d {
                    best_d = d;
                    best = Some(n);
                }
            }
            best.map(|n| {
                v[n].2 = true;
                v[n].1
            })
        });
        match slot {
            None => ev
                .text_changed
                .push(json!({"baseIsland": k, "text": text(b)})),
            Some(pb) => {
                let mv = bbox_dist(&pb, &bb);
                if ev.max_move.map_or(true, |m| mv > m) {
                    ev.max_move = Some(mv);
                    ev.worst = Some(
                        json!({"baseIsland": k, "text": text(b), "move": mv, "old": bb, "new": pb}),
                    );
                }
                if mv > MOVE_TOL {
                    ev.over_tol.push(
                        json!({"baseIsland": k, "text": text(b), "move": mv, "old": bb, "new": pb}),
                    );
                }
            }
        }
    }
    ev
}

// ---------------------------------------------------------------------------------------------
// Per-file bookkeeping
// ---------------------------------------------------------------------------------------------

#[derive(Default)]
struct EngStats {
    attempted: u32,
    ok: u32,
    errs: BTreeMap<String, u32>,
    panics: u32,
    readback_miss: u32,
    readback_norm_only: u32,
    reinspect_errors: u32,
}
impl EngStats {
    fn json(&self) -> Value {
        json!({"attempted": self.attempted, "succeeded": self.ok, "errors": self.errs, "panics": self.panics,
               "readbackMiss": self.readback_miss, "readbackOnlyAfterWhitespaceNormalising": self.readback_norm_only,
               "reinspectErrors": self.reinspect_errors})
    }
}

#[derive(Default)]
struct Ctx {
    file: String,
    failures: Vec<Value>,
    failure_count: u32,
    stats: BTreeMap<String, EngStats>,
    bytes_differ: u32,
    bytes_same: u32,
    over_tol: Vec<Value>,
    over_tol_count: BTreeMap<String, u32>,
    max_move: BTreeMap<String, f64>,
    worst_move: BTreeMap<String, Value>,
    text_changed: Vec<Value>,
    text_changed_count: BTreeMap<String, u32>,
    perms: BTreeMap<String, u32>,
    slow: Vec<Value>,
    errors: Vec<Value>,
    /// Pages whose first same-font save was already captured as a render-check control.
    render_same_pages: Vec<u32>,
}
impl Ctx {
    fn fail(&mut self, kind: &str, detail: Value) {
        self.failure_count += 1;
        println!("PROBE-FAILURE {} {kind} {detail}", self.file);
        push_cap(
            &mut self.failures,
            json!({"file": self.file, "kind": kind, "detail": detail}),
        );
    }
    fn stat(&mut self, key: &str) -> &mut EngStats {
        self.stats.entry(key.to_string()).or_default()
    }
}

struct Outcome {
    ok: bool,
    err: Option<String>,
    dt: Duration,
    bytes: Option<Vec<u8>>,
}

/// Writes one render-check case: `<out>/render/<n>.pdf` (the saved bytes) and `<n>.json` (inputs and
/// the ORIGINAL island's geometry as the new engine reported it). `<out>` is the parent of the work
/// directory. The original file is written once per corpus file as `before-<file>`. Failures are
/// recorded in `ctx.errors`; they never stop the probe.
#[allow(clippy::too_many_arguments)]
fn write_render_case(
    ctx: &mut Ctx,
    before: &[u8],
    saved: &[u8],
    page: u32,
    target: usize,
    kind: &str,
    after: &str,
    base: &[Value],
    cmd: &Value,
    work: &Path,
    where_: &str,
    second: Option<(usize, &str)>,
) {
    let Some(out_dir) = work.parent().and_then(|p| p.parent()) else {
        return;
    };
    let render_dir = out_dir.join("render");
    if let Err(e) = std::fs::create_dir_all(&render_dir) {
        push_cap(
            &mut ctx.errors,
            json!({"where": where_, "renderDir": e.to_string()}),
        );
        return;
    }
    let before_name = format!("before-{}", ctx.file);
    let before_path = render_dir.join(&before_name);
    if !before_path.exists() {
        if let Err(e) = std::fs::write(&before_path, before) {
            push_cap(
                &mut ctx.errors,
                json!({"where": where_, "renderBefore": e.to_string()}),
            );
        }
    }
    let n = RENDER_SEQ.fetch_add(1, Ordering::Relaxed);
    if let Err(e) = std::fs::write(render_dir.join(format!("{n}.pdf")), saved) {
        push_cap(
            &mut ctx.errors,
            json!({"where": where_, "renderPdf": e.to_string()}),
        );
    }
    let Some(isl) = base.get(target) else { return };
    // Batch cases carry both original geometries as an array, in command order.
    let second_isl = second.and_then(|(s, _)| base.get(s));
    let geometry = match second_isl {
        Some(s) => json!([
            {"quads": isl["quads"], "baseline": isl["baseline"]},
            {"quads": s["quads"], "baseline": s["baseline"]},
        ]),
        None => json!({"quads": isl["quads"], "baseline": isl["baseline"]}),
    };
    let doc = json!({
        "n": n,
        "file": ctx.file,
        "page": page,
        "kind": kind,
        "islandIndex": target,
        "where": where_,
        "after": after,
        "originalText": text(isl),
        "secondIslandIndex": second.map(|(s, _)| s),
        "secondAfter": second.map(|(_, a)| a),
        "secondOriginalText": second_isl.map(text),
        "geometry": geometry,
        "availableBounds": cmd[0]["availableBounds"],
        "pdf": format!("{n}.pdf"),
        "before": before_name,
    });
    if let Err(e) = std::fs::write(
        render_dir.join(format!("{n}.json")),
        serde_json::to_vec_pretty(&doc).unwrap_or_default(),
    ) {
        push_cap(
            &mut ctx.errors,
            json!({"where": where_, "renderJson": e.to_string()}),
        );
    }
}

/// Runs one command through one engine's save path, records permissions and stats, re-inspects the
/// saved bytes with the NEW engine and evaluates them. Failures that depend only on the new engine
/// (read-back, neighbour text) are recorded here; error-vs-old comparisons are the caller's.
#[allow(clippy::too_many_arguments)]
fn run_cmd(
    ctx: &mut Ctx,
    eng: Eng,
    bytes: &[u8],
    page: u32,
    cmd: &Value,
    kind: &str,
    after: &str,
    exact: bool,
    base: &[Value],
    target: Option<usize>,
    work: &Path,
    where_: &str,
) -> Outcome {
    let key = format!("{}/{}", eng.name, kind);
    ctx.stat(&key).attempted += 1;
    let (res, dt) = timed(|| (eng.save)(bytes, cmd, work));
    let saved = match res {
        Ok(s) => s,
        Err(e) => {
            let st = ctx.stat(&key);
            let code = e.split_whitespace().next().unwrap_or("?").to_string();
            let code = if code.starts_with("panic:") {
                "panic".to_string()
            } else {
                code
            };
            *st.errs.entry(code).or_default() += 1;
            if e.starts_with("panic:") {
                st.panics += 1;
            }
            push_cap(
                &mut ctx.errors,
                json!({"where": where_, "engine": eng.name, "kind": kind, "error": e}),
            );
            return Outcome {
                ok: false,
                err: Some(e),
                dt,
                bytes: None,
            };
        }
    };
    // Render check capture (new engine only): every changed-font save, and the first same-font save
    // per page as a control.
    if eng.name == "new" {
        let first_same = kind == "same" && !ctx.render_same_pages.contains(&page);
        if let (true, Some(t)) = (kind == "subst" || first_same, target) {
            if first_same {
                ctx.render_same_pages.push(page);
            }
            write_render_case(
                ctx,
                bytes,
                &saved.bytes,
                page,
                t,
                kind,
                after,
                base,
                cmd,
                work,
                where_,
                None,
            );
        }
    }

    ctx.stat(&key).ok += 1;
    if let (Some(b), Some(a)) = (saved.mode_before, saved.mode_after) {
        *ctx.perms
            .entry(format!("{}:{:04o}->{:04o}", eng.name, b, a))
            .or_default() += 1;
    }
    // Re-inspect with the NEW engine, whichever engine saved.
    let (post_res, _) = timed(|| NEW_INSPECT(&saved.bytes, page));
    match post_res {
        Err(e) => {
            ctx.stat(&key).reinspect_errors += 1;
            push_cap(
                &mut ctx.errors,
                json!({"where": where_, "engine": eng.name, "kind": kind, "reinspect": e}),
            );
            if eng.name == "new" {
                ctx.fail(
                    "reinspect-of-new-output-failed",
                    json!({"where": where_, "kind": kind, "error": e}),
                );
            }
        }
        Ok(post_g) => {
            let ev = evaluate(base, target, islands(&post_g), after, exact);
            if !ev.readback {
                ctx.stat(&key).readback_miss += 1;
                if eng.name == "new" {
                    ctx.fail(
                        "replacement-not-read-back",
                        json!({"where": where_, "kind": kind, "after": after}),
                    );
                }
            } else if exact && !ev.readback_norm {
                // unreachable by construction; kept for clarity
            }
            if ev.readback && !ev.checked {
                // nothing to compare
            }
            if !ev.text_changed.is_empty() {
                *ctx.text_changed_count.entry(key.clone()).or_default() += 1;
                push_cap(
                    &mut ctx.text_changed,
                    json!({"where": where_, "engine": eng.name, "kind": kind, "after": after, "spans": ev.text_changed}),
                );
                if eng.name == "new" {
                    ctx.fail(
                        "neighbour-text-changed",
                        json!({"where": where_, "kind": kind, "spans": ev.text_changed}),
                    );
                }
            }
            if let Some(m) = ev.max_move {
                let cur = ctx.max_move.entry(key.clone()).or_insert(0.0);
                if m > *cur {
                    *cur = m;
                    ctx.worst_move.insert(
                        key.clone(),
                        json!({"where": where_, "after": after, "worst": ev.worst}),
                    );
                }
            }
            if !ev.over_tol.is_empty() {
                *ctx.over_tol_count.entry(key.clone()).or_default() += 1;
                push_cap(
                    &mut ctx.over_tol,
                    json!({"where": where_, "engine": eng.name, "kind": kind, "after": after,
                           "maxMove": ev.max_move, "moved": ev.over_tol.iter().take(5).collect::<Vec<_>>(),
                           "movedCount": ev.over_tol.len()}),
                );
            }
        }
    }
    Outcome {
        ok: true,
        err: None,
        dt,
        bytes: Some(saved.bytes),
    }
}

#[allow(non_snake_case)]
fn NEW_INSPECT(bytes: &[u8], page: u32) -> Result<Value, String> {
    (NEW.inspect)(bytes, page)
}

/// New-vs-old verdict for one paired operation.
fn judge_pair(ctx: &mut Ctx, what: &str, where_: &str, old: &Outcome, new: &Outcome) {
    if let Some(e) = &new.err {
        if old.ok {
            ctx.fail(
                "new-error-where-old-succeeded",
                json!({"op": what, "where": where_, "newError": e}),
            );
        }
    }
    if new.dt > OP_BUDGET {
        push_cap(
            &mut ctx.slow,
            json!({"op": what, "where": where_, "newSeconds": new.dt.as_secs_f64(), "oldSeconds": old.dt.as_secs_f64()}),
        );
        if old.ok && old.dt <= OP_BUDGET {
            ctx.fail(
                "new-slower-than-60s-where-old-finished",
                json!({"op": what, "where": where_, "newSeconds": new.dt.as_secs_f64()}),
            );
        }
    }
    if let (Some(a), Some(b)) = (&old.bytes, &new.bytes) {
        if a == b {
            ctx.bytes_same += 1;
        } else {
            ctx.bytes_differ += 1;
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Content-stream count (simple scan of the saved file)
// ---------------------------------------------------------------------------------------------

fn contents_count(bytes: &[u8], page: u32) -> Option<usize> {
    let doc = lopdf::Document::load_mem(bytes).ok()?;
    let id = *doc.get_pages().get(&page)?;
    let dict = doc.get_dictionary(id).ok()?;
    let Ok(obj) = dict.get(b"Contents") else {
        return Some(0);
    };
    let obj = match obj.as_reference() {
        Ok(r) => doc.get_object(r).ok()?,
        Err(_) => obj,
    };
    match obj {
        lopdf::Object::Array(a) => Some(a.len()),
        lopdf::Object::Stream(_) => Some(1),
        _ => None,
    }
}
fn page_count(bytes: &[u8]) -> Result<u32, String> {
    let doc = lopdf::Document::load_mem(bytes).map_err(|e| format!("lopdf-load:{e}"))?;
    Ok(doc.get_pages().len() as u32)
}

fn env_usize(name: &str, default: usize) -> usize {
    std::env::var(name)
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(default)
}

/// Bundled (else any) embeddable, subsettable catalog font, as (id, family).
fn catalog_font(eng: Eng) -> Option<(String, String)> {
    let all = (eng.catalog)();
    let usable = |e: &&Value| e["embeddable"] == json!(true) && e["subsettable"] == json!(true);
    let pick = all
        .iter()
        .filter(usable)
        .find(|e| e["source"] == json!("bundled"))
        .or_else(|| all.iter().find(usable))?;
    Some((
        pick["id"].as_str()?.to_string(),
        pick["family"].as_str()?.to_string(),
    ))
}

fn modes_json(ctx: &Ctx) -> Value {
    let mut weakened = BTreeMap::<String, u32>::new();
    for (k, n) in &ctx.perms {
        // key: "engine:0600->0644"
        if let Some((eng, rest)) = k.split_once(':') {
            if let Some((b, a)) = rest.split_once("->") {
                let b = u32::from_str_radix(b, 8).unwrap_or(0);
                let a = u32::from_str_radix(a, 8).unwrap_or(0);
                if (a & 0o077) != 0 && (b & 0o077) == 0 {
                    *weakened.entry(eng.to_string()).or_default() += n;
                }
            }
        }
    }
    json!({"modes": ctx.perms, "weakenedSaves": weakened})
}

// ---------------------------------------------------------------------------------------------
// The test
// ---------------------------------------------------------------------------------------------

#[test]
fn pdf_021_matches_020_on_corpus() {
    start_watchdog();
    let started = Instant::now();
    let corpus = std::env::var("PROBE_CORPUS").unwrap_or_else(|_| DEFAULT_CORPUS.to_string());
    let max_pages = env_usize("PROBE_PAGES", 8) as u32;
    let per_page = env_usize("PROBE_PER_PAGE", 25);
    let subst_per_page = env_usize("PROBE_SUBST_PER_PAGE", 3);
    let only = std::env::var("PROBE_ONLY").ok();

    let out = PathBuf::from(OUT_DIR);
    let work_dir = out.join("work");
    std::fs::create_dir_all(&work_dir).unwrap();
    let work_old = work_dir.join("old.pdf");
    let work_new = work_dir.join("new.pdf");

    let mut files: Vec<PathBuf> = std::fs::read_dir(&corpus)
        .unwrap_or_else(|e| panic!("corpus {corpus}: {e}"))
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|x| x.to_str()) == Some("pdf"))
        .filter(|p| {
            only.as_ref()
                .map_or(true, |o| p.to_string_lossy().contains(o.as_str()))
        })
        .collect();
    files.sort();
    let corpus_bytes: u64 = files
        .iter()
        .filter_map(|p| std::fs::metadata(p).ok())
        .map(|m| m.len())
        .sum();
    println!(
        "PROBE corpus={corpus} files={} bytes={corpus_bytes} pages<= {max_pages}/file same-font<= {per_page}/page changed-font<= {subst_per_page}/page",
        files.len()
    );

    let old_font = catalog_font(OLD);
    let new_font = catalog_font(NEW);
    println!("PROBE catalog font old={old_font:?} new={new_font:?}");

    let meta = json!({
        "corpus": corpus, "files": files.len(), "corpusBytes": corpus_bytes,
        "pagesPerFile": max_pages, "sameFontPerPage": per_page, "changedFontPerPage": subst_per_page,
        "geometryToleranceInspectionPt": GEOM_TOL, "neighbourMoveTolerancePt": MOVE_TOL, "operationBudgetSeconds": OP_BUDGET.as_secs(),
        "old": "rightkit-pdf =0.2.0 (crates.io)", "new": "rightkit-pdf 0.2.1 (rk-snapshot copy)",
        "stagingOld": "stage_prepared_save", "stagingNew": "stage_prepared_save_against_base",
        "platform": std::env::consts::OS, "unix": cfg!(unix),
    });

    let mut file_reports: Vec<Value> = Vec::new();
    let mut all_failures: Vec<Value> = Vec::new();
    let mut totals: BTreeMap<String, f64> = BTreeMap::new();
    let mut tot = |k: &str, v: f64, totals: &mut BTreeMap<String, f64>| {
        *totals.entry(k.to_string()).or_default() += v;
    };
    let mut perm_totals: BTreeMap<String, u32> = BTreeMap::new();
    let mut inspect_kind_totals: BTreeMap<String, u32> = BTreeMap::new();
    let mut largest_moves: Vec<(f64, String, String)> = Vec::new();

    let write_report = |files: &Vec<Value>,
                        failures: &Vec<Value>,
                        summary: Value,
                        partial: bool| {
        let r = json!({"meta": meta, "partial": partial, "summary": summary, "failures": failures, "files": files});
        let _ = std::fs::write(
            out.join("report.json"),
            serde_json::to_vec_pretty(&r).unwrap_or_default(),
        );
    };

    for path in &files {
        let name = path.file_name().unwrap().to_string_lossy().to_string();
        println!("PROBE-FILE start {name}");
        label(&format!("file {name}"));
        let t_file = Instant::now();
        let bytes = match std::fs::read(path) {
            Ok(b) => b,
            Err(e) => {
                println!("PROBE-FILE {name} unreadable: {e}");
                continue;
            }
        };
        let mut ctx = Ctx {
            file: name.clone(),
            ..Default::default()
        };

        // catch_unwind around the per-file work (inner calls are already guarded individually).
        let body = catch_unwind(AssertUnwindSafe(|| {
            probe_file(
                &mut ctx,
                &name,
                &bytes,
                max_pages,
                per_page,
                subst_per_page,
                &work_old,
                &work_new,
                old_font.clone(),
                new_font.clone(),
            )
        }));
        let extra = match body {
            Ok(v) => v,
            Err(p) => {
                let msg = p
                    .downcast_ref::<String>()
                    .cloned()
                    .or_else(|| p.downcast_ref::<&str>().map(|s| s.to_string()))
                    .unwrap_or_default();
                ctx.fail("file-level-panic", json!({"message": msg}));
                json!({})
            }
        };

        // Assemble the per-file report.
        let stats: BTreeMap<String, Value> = ctx
            .stats
            .iter()
            .map(|(k, v)| (k.clone(), v.json()))
            .collect();
        let report = json!({
            "file": name, "bytes": bytes.len(), "seconds": t_file.elapsed().as_secs_f64(),
            "pages": extra["pages"], "pagesTested": extra["pagesTested"],
            "spans": extra["spans"],
            "inspection": extra["inspection"],
            "replacements": stats,
            "savedBytesIdentical": ctx.bytes_same, "savedBytesDiffer": ctx.bytes_differ,
            "neighbours": {
                "tolerancePt": MOVE_TOL,
                "largestMovePt": ctx.max_move, "worstCase": ctx.worst_move,
                "runsWithMoveAboveTolerance": ctx.over_tol_count, "aboveTolerance": ctx.over_tol,
                "runsWithTextChanged": ctx.text_changed_count, "textChanged": ctx.text_changed,
            },
            "addText": extra["addText"],
            "batchSameLine": extra["batchSameLine"],
            "permissions": modes_json(&ctx),
            "slowOperations": ctx.slow,
            "errors": ctx.errors,
            "failures": ctx.failures,
        });
        for (k, n) in &ctx.perms {
            *perm_totals.entry(k.clone()).or_default() += n;
        }
        if let Some(c) = extra["inspection"]["counts"].as_object() {
            for (k, v) in c {
                *inspect_kind_totals.entry(k.clone()).or_default() +=
                    v.as_u64().unwrap_or(0) as u32;
            }
        }
        for (k, v) in &ctx.max_move {
            largest_moves.push((*v, name.clone(), k.clone()));
        }
        for (k, st) in &ctx.stats {
            tot(&format!("{k}.attempted"), st.attempted as f64, &mut totals);
            tot(&format!("{k}.succeeded"), st.ok as f64, &mut totals);
            tot(
                &format!("{k}.readbackMiss"),
                st.readback_miss as f64,
                &mut totals,
            );
        }
        tot("savedBytesIdentical", ctx.bytes_same as f64, &mut totals);
        tot("savedBytesDiffer", ctx.bytes_differ as f64, &mut totals);
        tot(
            "pagesTested",
            extra["pagesTested"].as_f64().unwrap_or(0.0),
            &mut totals,
        );
        for (k, n) in &ctx.over_tol_count {
            tot(&format!("{k}.runsWithMoveAboveTol"), *n as f64, &mut totals);
        }
        for (k, n) in &ctx.text_changed_count {
            tot(
                &format!("{k}.runsWithNeighbourTextChanged"),
                *n as f64,
                &mut totals,
            );
        }
        all_failures.extend(ctx.failures.iter().cloned());
        file_reports.push(report);
        println!(
            "PROBE-FILE done {name} {:.1}s failures={} pagesTested={} stats={}",
            t_file.elapsed().as_secs_f64(),
            ctx.failure_count,
            extra["pagesTested"],
            serde_json::to_string(
                &ctx.stats
                    .iter()
                    .map(|(k, v)| (k.clone(), json!([v.attempted, v.ok, v.readback_miss])))
                    .collect::<BTreeMap<_, _>>()
            )
            .unwrap_or_default()
        );
        write_report(
            &file_reports,
            &all_failures,
            json!({"progress": file_reports.len()}),
            true,
        );
    }

    // Summary
    largest_moves.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let weakened: u32 = perm_totals
        .iter()
        .filter_map(|(k, n)| {
            let (_, rest) = k.split_once(':')?;
            let (b, a) = rest.split_once("->")?;
            let (b, a) = (
                u32::from_str_radix(b, 8).ok()?,
                u32::from_str_radix(a, 8).ok()?,
            );
            if (a & 0o077) != 0 && (b & 0o077) == 0 {
                Some(*n)
            } else {
                None
            }
        })
        .sum();
    let summary = json!({
        "seconds": started.elapsed().as_secs_f64(),
        "totals": totals,
        "inspectionDifferencesByKind": inspect_kind_totals,
        "permissionTransitions": perm_totals,
        "savesThatWeakenedAFile0600": weakened,
        "largestNeighbourMoves": largest_moves.iter().take(10).map(|(m, f, k)| json!({"move": m, "file": f, "run": k})).collect::<Vec<_>>(),
        "failureCount": all_failures.len(),
    });
    write_report(&file_reports, &all_failures, summary.clone(), false);
    println!(
        "PROBE-SUMMARY {}",
        serde_json::to_string_pretty(&summary).unwrap_or_default()
    );
    println!("PROBE report: {}", out.join("report.json").display());
    assert!(
        all_failures.is_empty(),
        "{} failure(s); first: {}",
        all_failures.len(),
        all_failures
            .iter()
            .take(10)
            .map(|f| f.to_string())
            .collect::<Vec<_>>()
            .join("\n")
    );
}

#[allow(clippy::too_many_arguments)]
fn probe_file(
    ctx: &mut Ctx,
    name: &str,
    bytes: &[u8],
    max_pages: u32,
    per_page: usize,
    subst_per_page: usize,
    work_old: &Path,
    work_new: &Path,
    old_font: Option<(String, String)>,
    new_font: Option<(String, String)>,
) -> Value {
    let total_pages = match page_count(bytes) {
        Ok(n) => n,
        Err(e) => {
            ctx.errors.push(json!({"where": name, "error": e}));
            // Fall back to page 1 so both engines still report how they handle the file.
            1
        }
    };
    let tested = total_pages.min(max_pages).max(1);
    let mut inspect_counts: BTreeMap<String, u32> = BTreeMap::new();
    let mut inspect_samples: Vec<Value> = Vec::new();
    let (mut spans_old, mut spans_new, mut edit_old, mut edit_new) = (0u32, 0u32, 0u32, 0u32);
    let mut blockers: BTreeMap<String, u32> = BTreeMap::new();
    let mut first_page: Option<(Option<Value>, Value)> = None; // (old graph, new graph)
    let mut inspect_failed = Vec::new();
    let mut batch_done = false;
    let mut batch_report = json!({"skipped": "no same-line pair on the tested pages"});

    for page in 1..=tested {
        let where_ = format!("{name} p{page}");
        println!("PROBE-PAGE {where_}");
        label(&where_);
        let (old_r, old_dt) = timed(|| (OLD.inspect)(bytes, page));
        let (new_r, new_dt) = timed(|| (NEW.inspect)(bytes, page));
        let old_out = Outcome {
            ok: old_r.is_ok(),
            err: old_r.as_ref().err().cloned(),
            dt: old_dt,
            bytes: None,
        };
        let new_out = Outcome {
            ok: new_r.is_ok(),
            err: new_r.as_ref().err().cloned(),
            dt: new_dt,
            bytes: None,
        };
        // Error and timing verdicts only; byte comparison is for saves.
        judge_pair(ctx, "inspect", &where_, &old_out, &new_out);
        let new_g = match new_r {
            Ok(g) => g,
            Err(e) => {
                inspect_failed.push(json!({"page": page, "old": old_out.err, "new": e}));
                continue;
            }
        };
        let old_g = old_r.ok();
        if page == 1 {
            first_page = Some((old_g.clone(), new_g.clone()));
        }
        let new_isl = islands(&new_g);
        spans_new += new_isl.len() as u32;
        edit_new += new_isl
            .iter()
            .filter(|i| i["editable"] == json!(true))
            .count() as u32;
        for i in new_isl {
            if let Some(b) = i["editBlocker"].as_str() {
                *blockers.entry(b.to_string()).or_default() += 1;
            }
        }
        let Some(old_g) = old_g else { continue };
        let old_isl = islands(&old_g);
        spans_old += old_isl.len() as u32;
        edit_old += old_isl
            .iter()
            .filter(|i| i["editable"] == json!(true))
            .count() as u32;
        compare_page(
            page,
            &old_g,
            &new_g,
            &mut inspect_counts,
            &mut inspect_samples,
        );

        // ---- replacements -------------------------------------------------------------
        let mb = &new_g["mediaBox"];
        let bounds = json!({
            "x": f64_at(mb, 0), "y": f64_at(mb, 1),
            "width": f64_at(mb, 2) - f64_at(mb, 0), "height": f64_at(mb, 3) - f64_at(mb, 1),
        });
        let old_map = unique_keys(old_isl);
        let new_unique = unique_keys(new_isl);

        // (new index, changed font?)
        let mut plan: Vec<(usize, bool)> = Vec::new();
        let mut same_n = 0;
        let mut subst_n = 0;
        for (k, i) in new_isl.iter().enumerate() {
            if same_n < per_page && i["editable"] == json!(true) && rotate(text(i)).is_some() {
                plan.push((k, false));
                same_n += 1;
            }
        }
        for (k, i) in new_isl.iter().enumerate() {
            if subst_n < subst_per_page
                && i["substitutionEditable"] == json!(true)
                && rotate(text(i)).is_some()
            {
                plan.push((k, true));
                subst_n += 1;
            }
        }

        for (k, subst) in plan {
            let n = &new_isl[k];
            let kind = if subst { "subst" } else { "same" };
            let at = format!("{where_} island {k}");
            let after_new = rotate(text(n)).unwrap();
            let appearance_for = |isl: &Value, font: &Option<(String, String)>| -> Option<Value> {
                if !subst {
                    return Some(isl["appearance"].clone());
                }
                let (id, family) = font.as_ref()?;
                if isl["appearance"]["fontId"].as_str() == Some(id.as_str()) {
                    return None;
                }
                Some(
                    json!({"fontId": id, "family": family, "sizePt": isl["appearance"]["sizePt"], "color": isl["appearance"]["color"]}),
                )
            };
            let build = |isl: &Value, after: &str, app: &Value| -> Value {
                json!([{"kind": "replaceSourceText", "id": "r", "locator": isl["locator"],
                        "before": {"text": isl["text"], "appearance": isl["appearance"]},
                        "after": {"text": after, "appearance": app}, "availableBounds": bounds}])
            };

            // Old engine: pair the island by source address, same word replacement if the text agrees.
            let old_island = if new_unique.contains_key(&key_of(n)) {
                old_map.get(&key_of(n)).map(|&j| &old_isl[j])
            } else {
                None
            };
            let mut old_outcome: Option<Outcome> = None;
            if let Some(o) = old_island {
                let after_old = if text(o) == text(n) {
                    Some(after_new.clone())
                } else {
                    rotate(text(o))
                };
                if let (Some(after_old), Some(app)) = (after_old, appearance_for(o, &old_font)) {
                    let cmd = build(o, &after_old, &app);
                    old_outcome = Some(run_cmd(
                        ctx,
                        OLD,
                        bytes,
                        page,
                        &cmd,
                        kind,
                        &after_old,
                        false,
                        new_isl,
                        Some(k),
                        work_old,
                        &at,
                    ));
                }
            }
            let Some(app_new) = appearance_for(n, &new_font) else {
                continue;
            };
            let cmd = build(n, &after_new, &app_new);
            let new_outcome = run_cmd(
                ctx,
                NEW,
                bytes,
                page,
                &cmd,
                kind,
                &after_new,
                true,
                new_isl,
                Some(k),
                work_new,
                &at,
            );
            if let Some(oo) = &old_outcome {
                judge_pair(ctx, &format!("replace/{kind}"), &at, oo, &new_outcome);
            }
        }

        // ---- batch: two same-font replacements on one line, one compose+save call (new engine) ----
        // Runs once per file, on the first page with a same-line pair. Both commands take their locators
        // from this page's pristine inspection (`new_isl`), as the single-command loop does.
        if !batch_done {
            if let Some((ia, ib, gap)) = same_line_pair(new_isl) {
                batch_done = true;
                let (isl_a, isl_b) = (&new_isl[ia], &new_isl[ib]);
                let (after_a, after_b) =
                    (rotate(text(isl_a)).unwrap(), rotate(text(isl_b)).unwrap());
                let at = format!("{where_} batch {ia}+{ib}");
                label(&at);
                // Same shape as the `build` closure for kind "same"; the ids are distinct within the batch.
                let one = |isl: &Value, after: &str, id: &str| -> Value {
                    json!({"kind": "replaceSourceText", "id": id, "locator": isl["locator"],
                           "before": {"text": isl["text"], "appearance": isl["appearance"]},
                           "after": {"text": after, "appearance": isl["appearance"]}, "availableBounds": bounds})
                };
                let batch = json!([one(isl_a, &after_a, "r1"), one(isl_b, &after_b, "r2")]);
                let mut rep = json!({"page": page, "islands": [ia, ib], "texts": [text(isl_a), text(isl_b)],
                                     "afters": [&after_a, &after_b], "gapPt": gap});
                let (saved_res, dt) = timed(|| (NEW.save)(bytes, &batch, work_new));
                rep["saveSeconds"] = json!(dt.as_secs_f64());
                match saved_res {
                    Err(e) => {
                        rep["saved"] = json!(false);
                        rep["error"] = json!(e);
                        ctx.fail("batch-same-line", json!({"where": at, "error": e}));
                    }
                    Ok(saved) => {
                        rep["saved"] = json!(true);
                        write_render_case(
                            ctx,
                            bytes,
                            &saved.bytes,
                            page,
                            ia,
                            "batch",
                            &after_a,
                            new_isl,
                            &batch,
                            work_new,
                            &at,
                            Some((ib, &after_b)),
                        );
                        match timed(|| NEW_INSPECT(&saved.bytes, page)) {
                            (Err(e), _) => {
                                rep["reinspectError"] = json!(e);
                                ctx.fail("batch-same-line", json!({"where": at, "reinspect": e}));
                            }
                            (Ok(post_g), _) => {
                                let post = islands(&post_g);
                                let (sa, sb) = (norm(&after_a), norm(&after_b));
                                let found_a =
                                    post.iter().any(|i| norm(text(i)).contains(sa.as_str()));
                                let found_b =
                                    post.iter().any(|i| norm(text(i)).contains(sb.as_str()));
                                // Merged: one island whose normalised text holds both replacements, in order.
                                let merged_at = post.iter().position(|i| {
                                    let n = norm(text(i));
                                    n.find(sa.as_str())
                                        .map_or(false, |p| n[p + sa.len()..].contains(sb.as_str()))
                                });
                                let both = merged_at.is_some() || (found_a && found_b);

                                // Neighbours: every pristine island except the two targets must still be
                                // present with its exact text. Islands absorbed into a replacement island
                                // are counted separately; anything else is a changed neighbour.
                                let mut left: HashMap<String, u32> = HashMap::new();
                                for i in post {
                                    *left.entry(text(i).to_string()).or_default() += 1;
                                }
                                let touches_target = |n: &str| {
                                    post.iter().any(|i| {
                                        let p = norm(text(i));
                                        (p.contains(sa.as_str()) || p.contains(sb.as_str()))
                                            && p.contains(n)
                                    })
                                };
                                let mut changed: Vec<Value> = Vec::new();
                                let mut absorbed = 0u32;
                                for (k, b) in new_isl.iter().enumerate() {
                                    if k == ia || k == ib {
                                        continue;
                                    }
                                    let t = text(b);
                                    if let Some(c) = left.get_mut(t) {
                                        if *c > 0 {
                                            *c -= 1;
                                            continue;
                                        }
                                    }
                                    let nt = norm(t);
                                    if !nt.is_empty() && touches_target(&nt) {
                                        absorbed += 1;
                                    } else {
                                        changed.push(json!({"baseIsland": k, "text": t}));
                                    }
                                }

                                rep["reinspected"] = json!({
                                    "foundA": found_a, "foundB": found_b, "merged": merged_at.is_some(),
                                    "mergedIsland": merged_at, "bothFound": both,
                                });
                                rep["neighbours"] = json!({
                                    "textChanged": changed.len(), "absorbedIntoReplacement": absorbed,
                                    "changed": changed.iter().take(10).collect::<Vec<_>>(),
                                });
                                if !both {
                                    ctx.fail(
                                        "batch-same-line",
                                        json!({"where": at, "reason": "replacement-not-read-back", "foundA": found_a, "foundB": found_b}),
                                    );
                                }
                            }
                        }
                    }
                }
                println!(
                    "PROBE-BATCH {} page={page} islands={ia}+{ib} texts={:?} result={rep}",
                    ctx.file,
                    [text(isl_a), text(isl_b)]
                );
                batch_report = rep;
            }
        }
    }

    // ---- add text on the first page ---------------------------------------------------------
    let mut add_report = json!({"skipped": "no first page inspected by the new engine"});
    if let Some((old_g, new_g)) = &first_page {
        let where_ = format!("{name} p1 addText");
        label(&where_);
        let isl = islands(new_g);
        let mb = &new_g["mediaBox"];
        let (x0, y0, x1, y1) = (f64_at(mb, 0), f64_at(mb, 1), f64_at(mb, 2), f64_at(mb, 3));
        // First free 160 x 14 pt rectangle in the left margin column, scanning upward.
        let boxes: Vec<[f64; 4]> = isl.iter().map(bbox).collect();
        let free = |ax: f64, ay: f64| {
            !boxes.iter().any(|b| {
                b[0] < ax + 160.0 + 4.0
                    && ax - 4.0 < b[2]
                    && b[1] < ay + 14.0 + 4.0
                    && ay - 4.0 < b[3]
            })
        };
        let mut anchor = (x0 + 36.0, y0 + 20.0);
        let mut y = y0 + 20.0;
        while y < y1 - 20.0 {
            if free(x0 + 36.0, y) {
                anchor = (x0 + 36.0, y);
                break;
            }
            y += 24.0;
        }
        let before_n = contents_count(bytes, 1);
        let mk = |font: &Option<(String, String)>, base: &Value| -> Option<Value> {
            let (id, family) = font.as_ref()?;
            let _ = base;
            Some(
                json!([{"kind": "addText", "id": "a", "page": 1, "anchor": {"x": anchor.0, "y": anchor.1},
                         "text": ADD_TEXT,
                         "appearance": {"fontId": id, "family": family, "sizePt": 10.0,
                                        "color": {"r": 0.0, "g": 0.0, "b": 0.0, "alpha": 1.0}}}]),
            )
        };
        let _ = old_g;
        let mut rep = json!({"anchor": [anchor.0, anchor.1], "contentsEntriesBefore": before_n});
        let mut old_o: Option<Outcome> = None;
        if let Some(cmd) = mk(&old_font, new_g) {
            let o = run_cmd(
                ctx, OLD, bytes, 1, &cmd, "addText", ADD_TEXT, false, isl, None, work_old, &where_,
            );
            rep["old"] = json!({"ok": o.ok, "error": o.err, "contentsEntriesAfter": o.bytes.as_deref().and_then(|b| contents_count(b, 1)),
                                "bytes": o.bytes.as_ref().map(|b| b.len())});
            old_o = Some(o);
        }
        if let Some(cmd) = mk(&new_font, new_g) {
            let o = run_cmd(
                ctx, NEW, bytes, 1, &cmd, "addText", ADD_TEXT, false, isl, None, work_new, &where_,
            );
            rep["new"] = json!({"ok": o.ok, "error": o.err, "contentsEntriesAfter": o.bytes.as_deref().and_then(|b| contents_count(b, 1)),
                                "bytes": o.bytes.as_ref().map(|b| b.len())});
            if let Some(oo) = &old_o {
                judge_pair(ctx, "addText", &where_, oo, &o);
            }
        } else {
            rep["note"] = json!("no embeddable, subsettable catalog font; add text skipped");
        }
        add_report = rep;
    }

    json!({
        "pages": total_pages, "pagesTested": tested,
        "spans": {"old": spans_old, "new": spans_new, "editableOld": edit_old, "editableNew": edit_new, "newEditBlockers": blockers},
        "inspection": {"counts": inspect_counts, "samples": inspect_samples, "pagesNewInspectFailed": inspect_failed},
        "addText": add_report,
        "batchSameLine": batch_report,
    })
}
