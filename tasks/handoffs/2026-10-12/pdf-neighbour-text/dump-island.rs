//! Diagnostic dump of one text island on one page, through rightkit-pdf (crate `pdf_new`).
//!
//! Prints the island, its neighbours and same-line islands, a same-font `replaceSourceText` compose
//! attempt (compose only, nothing is saved), and the content-stream operators around the locator's
//! operator index. Never panics on the inspected data and always passes; read the printed output
//! (run with --nocapture).
//!
//! Constants below are the only knobs; environment variables are not read.

use lopdf::Object;
use pdf_new::model::{document_sha256, PdfEditCommand};
use serde_json::{json, Value};
use std::panic::{catch_unwind, AssertUnwindSafe};

const FILE: &str = "/Volumes/D/claude/viewright/.qa-corpus/irs-w9.pdf";
const PAGE: u32 = 1;
const ISLAND: usize = 95;
/// Islands whose text contains this are also listed. Empty disables the list.
const NEAR_TEXT: &str = "Taxpayer Identification";
/// Baseline y tolerance (points) for "same line".
const BASELINE_TOL: f64 = 1.0;
/// Operators shown either side of the locator's operator range.
const CONTEXT_OPS: usize = 10;

fn islands(g: &Value) -> &[Value] {
    g["islands"].as_array().map(|a| a.as_slice()).unwrap_or(&[])
}

fn text(i: &Value) -> &str {
    i["text"].as_str().unwrap_or("")
}

/// Baseline is `[x0, y0, x1, y1]`; y is the second number.
fn baseline_y(i: &Value) -> Option<f64> {
    i["baseline"].as_array()?.get(1)?.as_f64()
}

fn num_at(v: &Value, i: usize) -> f64 {
    v.get(i).and_then(|x| x.as_f64()).unwrap_or(0.0)
}

fn short_line(k: usize, i: &Value) -> String {
    format!(
        "island {k}: text={:?} baseline={} editable={}",
        text(i),
        i["baseline"],
        i["editable"]
    )
}

/// Copy of the probe's sample rule: the first alphabetic word of five or more letters has its first
/// letter moved to the end.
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

/// Inspects the page with the same call the probe uses and returns the graph as JSON.
fn inspect(bytes: &[u8]) -> Result<Value, String> {
    match catch_unwind(AssertUnwindSafe(|| {
        pdf_new::inspect::page_graph_from_bytes(bytes, PAGE)
    })) {
        Err(_) => Err("panic inside page_graph_from_bytes".to_string()),
        Ok(Err(e)) => Err(format!("code={} debug={:?} display={}", e.code(), e, e)),
        Ok(Ok(g)) => serde_json::to_value(&g).map_err(|e| format!("serialize: {e}")),
    }
}

/// Compose only, as the probe's new-engine save does before its stage/commit steps. Nothing is written.
fn try_compose(bytes: &[u8], cmd_json: &Value) {
    let cmds: Vec<PdfEditCommand> = match serde_json::from_value(cmd_json.clone()) {
        Ok(c) => c,
        Err(e) => {
            println!("compose: command JSON did not deserialize: {e}");
            return;
        }
    };
    let sha = document_sha256(bytes);
    let fonts = pdf_new::font::FontCatalog::shared();
    match catch_unwind(AssertUnwindSafe(|| {
        pdf_new::compose::compose_candidate_on_base(&sha, bytes, &cmds, fonts)
    })) {
        Err(_) => println!("compose: PANIC inside compose_candidate_on_base"),
        Ok(Ok(c)) => println!(
            "compose: OK candidate bytes={} affected_pages={:?} (not saved)",
            c.bytes.len(),
            c.affected_pages
        ),
        Ok(Err(e)) => {
            // PdfEditError carries no source detail beyond MissingGlyphs(chars); MalformedContent is
            // raised with map_err(|_| ...) in compose.rs, so the underlying lopdf/parse error is lost.
            println!("compose: ERR code={}", e.code());
            println!("compose: ERR debug={:?}", e);
            println!("compose: ERR display={}", e);
            if let Some(chars) = e.missing_chars() {
                println!("compose: ERR missing_chars={:?}", chars);
            }
        }
    }
}

fn fmt_operand(o: &Object) -> String {
    match o {
        Object::Null => "null".to_string(),
        Object::Boolean(b) => b.to_string(),
        Object::Integer(i) => i.to_string(),
        Object::Real(r) => r.to_string(),
        Object::Name(n) => format!("/{}", String::from_utf8_lossy(n)),
        Object::String(s, _) => format!(
            "<{}>",
            s.iter().map(|b| format!("{b:02x}")).collect::<String>()
        ),
        Object::Array(a) => format!(
            "[{}]",
            a.iter().map(fmt_operand).collect::<Vec<_>>().join(" ")
        ),
        Object::Reference(id) => format!("{} {} R", id.0, id.1),
        other => format!("{other:?}"),
    }
}

/// Decodes one content stream by object id and prints operators `from..=to`, clamped to its length.
fn dump_stream(doc: &lopdf::Document, sid: (u32, u16), from: usize, to: usize) {
    let obj = match doc.get_object(sid) {
        Ok(o) => o,
        Err(e) => {
            println!("get_object {sid:?}: {e}");
            return;
        }
    };
    let stream = match obj.as_stream() {
        Ok(s) => s,
        Err(e) => {
            println!("object {sid:?} is not a stream: {e}");
            return;
        }
    };
    let data = match stream.decompressed_content() {
        Ok(d) => d,
        Err(e) => {
            println!("decompress {sid:?}: {e}");
            return;
        }
    };
    // The crate's walker uses lenient Content::decode, so the same decoder keeps indices aligned.
    let content = match lopdf::content::Content::decode(&data) {
        Ok(c) => c,
        Err(e) => {
            println!("decode {sid:?} ({} bytes): {e}", data.len());
            return;
        }
    };
    let total = content.operations.len();
    println!(
        "stream {sid:?}: {} bytes decoded, {total} operations",
        data.len()
    );
    if total == 0 || from >= total {
        println!("range {from}..={to} is outside the stream");
        return;
    }
    let to = to.min(total - 1);
    for idx in from..=to {
        if let Some(op) = content.operations.get(idx) {
            let operands: Vec<String> = op.operands.iter().map(fmt_operand).collect();
            println!("{idx}: {} {}", op.operator, operands.join(" "));
        }
    }
}

/// For each (streamRef, contentsIndex) group of the island's spans, prints the operator range
/// covering that group's spans plus CONTEXT_OPS either side.
fn dump_ops(bytes: &[u8], target: &Value) {
    let doc = match lopdf::Document::load_mem(bytes) {
        Ok(d) => d,
        Err(e) => {
            println!("lopdf load failed: {e}");
            return;
        }
    };
    let Some(spans) = target["locator"]["spans"].as_array() else {
        println!("locator has no spans array");
        return;
    };
    // (streamRef, contentsIndex, min operatorIndex, max operatorIndex)
    let mut groups: Vec<((u32, u16), u64, u64, u64)> = Vec::new();
    for s in spans {
        let parsed = (
            s["streamRef"][0].as_u64(),
            s["streamRef"][1].as_u64(),
            s["contentsIndex"].as_u64(),
            s["operatorIndex"].as_u64(),
        );
        let (Some(o), Some(g), Some(c), Some(p)) = parsed else {
            println!("span unreadable: {s}");
            continue;
        };
        let sid = (o as u32, g as u16);
        match groups.iter_mut().find(|e| e.0 == sid && e.1 == c) {
            Some(e) => {
                e.2 = e.2.min(p);
                e.3 = e.3.max(p);
            }
            None => groups.push((sid, c, p, p)),
        }
    }
    if groups.is_empty() {
        println!("no readable spans");
        return;
    }
    for (sid, c, lo, hi) in groups {
        let from = lo.saturating_sub(CONTEXT_OPS as u64) as usize;
        let to = hi as usize + CONTEXT_OPS;
        println!(
            "-- stream {sid:?} (contentsIndex {c}); span operators {lo}..={hi}, printing {from}..={to} --"
        );
        dump_stream(&doc, sid, from, to);
    }
}

fn run() {
    let bytes = match std::fs::read(FILE) {
        Ok(b) => b,
        Err(e) => {
            println!("read {FILE}: {e}");
            return;
        }
    };
    println!(
        "file: {FILE} ({} bytes), page {PAGE}, island {ISLAND}",
        bytes.len()
    );

    let g = match inspect(&bytes) {
        Ok(g) => g,
        Err(e) => {
            println!("inspect failed: {e}");
            return;
        }
    };
    let isl = islands(&g);
    println!("islands on page {PAGE}: {}", isl.len());
    let Some(target) = isl.get(ISLAND) else {
        println!("island {ISLAND} is out of range (page has {})", isl.len());
        return;
    };

    println!("== island {ISLAND} ==");
    println!("text: {:?}", text(target));
    println!("editable: {}", target["editable"]);
    println!("editBlocker: {}", target["editBlocker"]);
    println!("substitutionEditable: {}", target["substitutionEditable"]);
    println!("appearance: {}", target["appearance"]);
    println!("baseline: {}", target["baseline"]);
    println!("quads: {}", target["quads"]);
    println!(
        "locator:\n{}",
        serde_json::to_string_pretty(&target["locator"])
            .unwrap_or_else(|e| format!("<serialize: {e}>"))
    );

    println!("== neighbours: 3 before and 3 after (index order; target marked *) ==");
    let lo = ISLAND.saturating_sub(3);
    let hi = (ISLAND + 3).min(isl.len().saturating_sub(1));
    for k in lo..=hi {
        if let Some(i) = isl.get(k) {
            let mark = if k == ISLAND { "*" } else { " " };
            println!("{mark} {}", short_line(k, i));
        }
    }

    println!("== same line: baseline y within {BASELINE_TOL} pt of island {ISLAND} ==");
    match baseline_y(target) {
        None => println!(
            "island {ISLAND} baseline has no readable y: {}",
            target["baseline"]
        ),
        Some(ty) => {
            for (k, i) in isl.iter().enumerate() {
                if k == ISLAND {
                    continue;
                }
                if let Some(y) = baseline_y(i) {
                    if (y - ty).abs() <= BASELINE_TOL {
                        println!("dy={:.3} {}", (y - ty).abs(), short_line(k, i));
                    }
                }
            }
        }
    }

    if !NEAR_TEXT.is_empty() {
        println!("== islands whose text contains {NEAR_TEXT:?} ==");
        for (k, i) in isl.iter().enumerate() {
            if text(i).contains(NEAR_TEXT) {
                println!("{}", short_line(k, i));
            }
        }
    }

    println!("== same-font replacement compose ==");
    let mb = &g["mediaBox"];
    let (x0, y0, x1, y1) = (num_at(mb, 0), num_at(mb, 1), num_at(mb, 2), num_at(mb, 3));
    let bounds = json!({"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0});
    match rotate(text(target)) {
        None => {
            println!("compose: no rotatable word (five or more letters) in island text; skipped")
        }
        Some(after) => {
            println!("compose: after={:?} bounds={bounds}", after);
            // Same shape as the probe's `build` closure for kind "same".
            let cmd = json!([{
                "kind": "replaceSourceText",
                "id": "r",
                "locator": target["locator"],
                "before": {"text": target["text"], "appearance": target["appearance"]},
                "after": {"text": after, "appearance": target["appearance"]},
                "availableBounds": bounds,
            }]);
            try_compose(&bytes, &cmd);
        }
    }

    println!("== content operators around the locator spans ==");
    dump_ops(&bytes, target);
}

#[test]
fn dump_island() {
    if catch_unwind(AssertUnwindSafe(run)).is_err() {
        println!("dump_island: PANIC inside run(); output above is partial");
    }
    assert!(true);
}
