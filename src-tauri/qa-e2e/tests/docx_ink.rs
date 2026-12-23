//! Real-app QA of the DOCX blank-render defect class (bogusyogi/viewright#265): opens a generated
//! WeChat-like .docx whose section carries a zero page size (no content width) and which has no
//! `w:docDefaults`, and asserts on the painted pages that the text actually shows ink: a text node
//! only counts when its element has a box, is visible and has a colour that is neither transparent
//! nor page white. `textContent` alone passes text that paints nothing, which is the defect.
//!
//! Mirrors the `25-synthetic-wechat-like` fixture of the former DOCX corpus. The package
//! is generated at test time (stored-method ZIP, no zip crate), like tests/formats.rs. It is opened
//! only; the scenario never edits or saves it.
//!
//! This exercises a qa-native build, not the installed package. It shares its launch, evidence and
//! Windows workarounds with tests/formats.rs; read tests/pdf_edit.rs's header for how to run it
//! (`VIEWRIGHT_QA_BIN`, run from the user's login session).

#![cfg(any(target_os = "macos", windows))]

use std::time::Duration;

use rightkit_qa::control::Control;
use rightkit_qa::harness::{Harness, Scenario};
use rightkit_qa::workspace::QaWorkspace;
use serde_json::json;

use viewright_qa::*;

const FAIL: Fail = Fail {
    label: "docx_ink",
    state_js: Some(
        r#"return JSON.stringify({tabs: [...document.querySelectorAll('[data-vr-tab-path]')].map(t => t.getAttribute('data-vr-tab-path') + (t.getAttribute('aria-selected') === 'true' ? ' (active)' : '')), pages: document.querySelectorAll('[data-vr-pane-state="active"] .paged-editor__pages .layout-page').length, text: (document.querySelector('[data-vr-pane-state="active"] .paged-editor__pages')?.textContent ?? '').slice(0, 200), alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))})"#,
    ),
    visual_env: VISUAL_ENV,
};
const PLATFORM: &str = if cfg!(windows) {
    "platform:windows"
} else {
    "platform:darwin"
};

/// The paged editor's page container (`PagedEditor.tsx`); a parse failure renders "DOCX error" instead.
const PAGES: &str = "[data-vr-pane-state=\"active\"] .paged-editor__pages";
const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

/// Text the generated document must show: the first run and a CJK run.
const EXPECT_ASCII: &str = "SYN-2026-0265";
const EXPECT_CJK: &str = "示例贸易有限公司";

/// Painted-page snapshot as a JS function body: null until a page has a box and text, then
/// `{ink, text, pages, width, height}` where `ink` counts the visible, non-white, non-transparent text nodes.
fn snapshot_js() -> String {
    format!(
        "return (() => {{ \
         const root = document.querySelector({pages}); if (!root) return null; \
         const pages = [...root.querySelectorAll('.layout-page')]; if (!pages.length) return null; \
         const inkless = (v) => {{ const c = v.replace(/[^0-9.,]/g, '').split(',').map(Number); return c.length < 3 || c[3] === 0 || (c[0] >= 245 && c[1] >= 245 && c[2] >= 245); }}; \
         let text = ''; let ink = 0; let box = null; \
         for (const page of pages) {{ \
           page.scrollIntoView({{block: 'center', behavior: 'instant'}}); \
           text += '\\n' + (page.textContent || ''); \
           const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT); \
           for (let n = walker.nextNode(); n; n = walker.nextNode()) {{ \
             if (!(n.textContent || '').trim() || !n.parentElement) continue; \
             const r = n.parentElement.getBoundingClientRect(); const st = getComputedStyle(n.parentElement); \
             if (r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && Number(st.opacity) > 0 && !inkless(st.color)) ink += 1; \
           }} \
           const pr = page.getBoundingClientRect(); \
           if (!box && pr.width > 0 && pr.height > 0) box = {{width: pr.width, height: pr.height}}; \
         }} \
         pages[0].scrollIntoView({{block: 'start', behavior: 'instant'}}); \
         if (!box || !text.trim()) return null; \
         return {{ink, text, pages: pages.length, width: box.width, height: box.height}}; }})()",
        pages = json!(PAGES),
    )
}
/// One WeChat-export run: east-Asian font hint, explicit black, 10.5pt.
fn wechat_run(text: &str) -> String {
    format!("<w:r><w:rPr><w:rFonts w:eastAsia=\"微软雅黑\" w:hint=\"eastAsia\"/><w:color w:val=\"000000\"/><w:sz w:val=\"21\"/><w:szCs w:val=\"21\"/><w:lang w:eastAsia=\"zh-CN\"/></w:rPr><w:t xml:space=\"preserve\">{text}</w:t></w:r>")
}

fn wechat_para(texts: &[&str], font: &str, jc: Option<&str>) -> String {
    let runs: String = texts
        .iter()
        .map(|t| wechat_run(t).replace("微软雅黑", font))
        .collect();
    let jc = jc
        .map(|v| format!("<w:jc w:val=\"{v}\"/>"))
        .unwrap_or_default();
    format!("<w:p><w:pPr><w:snapToGrid w:val=\"0\"/>{jc}<w:rPr><w:rFonts w:eastAsia=\"{font}\"/><w:lang w:eastAsia=\"zh-CN\"/></w:rPr></w:pPr>{runs}</w:p>")
}

fn wechat_table(widths: &[u32], rows: &[&[&str]]) -> String {
    let grid: String = widths
        .iter()
        .map(|w| format!("<w:gridCol w:w=\"{w}\"/>"))
        .collect();
    let border: String = ["top", "left", "bottom", "right", "insideH", "insideV"]
        .iter()
        .map(|b| format!("<w:{b} w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"000000\"/>"))
        .collect();
    let trs: String = rows
        .iter()
        .map(|cells| {
            let tcs: String = cells
                .iter()
                .enumerate()
                .map(|(i, c)| {
                    format!(
                        "<w:tc><w:tcPr><w:tcW w:w=\"{}\" w:type=\"dxa\"/></w:tcPr>{}</w:tc>",
                        widths[i],
                        wechat_para(&[*c], "SimSun", None)
                    )
                })
                .collect();
            format!("<w:tr>{tcs}</w:tr>")
        })
        .collect();
    let total: u32 = widths.iter().sum();
    format!("<w:tbl><w:tblPr><w:tblW w:w=\"{total}\" w:type=\"dxa\"/><w:tblBorders>{border}</w:tblBorders><w:tblLayout w:type=\"fixed\"/></w:tblPr><w:tblGrid>{grid}</w:tblGrid>{trs}</w:tbl>")
}

/// The `25-synthetic-wechat-like` package: pgSz of 0 (no content width) and no `w:docDefaults`.
fn wechat_like_docx() -> Vec<u8> {
    let body = [
        wechat_para(
            &["合同编号 Contract No.：", EXPECT_ASCII],
            "微软雅黑",
            Some("center"),
        ),
        wechat_para(&["甲方 Party A：", EXPECT_CJK], "微软雅黑", None),
        wechat_table(
            &[900, 3000, 3000],
            &[
                &["序号 No.", "品名", "Description"],
                &["1", "合成样品", "Synthetic Sample"],
            ],
        ),
        wechat_para(
            &["备注 Remark：", "本文件为合成回归样本。"],
            "微软雅黑",
            None,
        ),
    ]
    .concat();
    let sect = "<w:sectPr><w:pgSz w:w=\"0\" w:h=\"0\"/><w:pgMar w:top=\"1440\" w:right=\"1800\" w:bottom=\"1440\" w:left=\"1800\" w:header=\"851\" w:footer=\"992\" w:gutter=\"0\"/><w:docGrid w:type=\"lines\" w:linePitch=\"312\"/></w:sectPr>";
    let decl = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    let parts: [(&str, String); 5] = [
        (
            "[Content_Types].xml",
            format!("{decl}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/><Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/></Types>"),
        ),
        (
            "_rels/.rels",
            format!("{decl}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>"),
        ),
        (
            "word/_rels/document.xml.rels",
            format!("{decl}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>"),
        ),
        (
            "word/styles.xml",
            format!("{decl}<w:styles xmlns:w=\"{W}\"><w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/></w:style></w:styles>"),
        ),
        (
            "word/document.xml",
            format!("{decl}<w:document xmlns:w=\"{W}\"><w:body>{body}{sect}</w:body></w:document>"),
        ),
    ];
    let entries: Vec<(&str, &[u8])> = parts.iter().map(|(name, body)| (*name, body.as_bytes())).collect();
    stored_zip(&entries).expect("stored zip")
}

fn docx_ink(h: &Harness) {
    h.scenario(
        "a WeChat-like DOCX with a zero page size paints visible ink",
        "fast",
        &[PLATFORM],
        |sc| {
            let ws = fresh_workspace(sc, "ws");
            let docs = ws.home.join("docs");
            std::fs::create_dir_all(&docs).expect("create docs");
            let docx_path = docs.join("wechat-like.docx");
            let original = wechat_like_docx();
            std::fs::write(&docx_path, &original).expect("write wechat-like.docx");

            let mut ctl = qa_launch(&FAIL, &ws, sc, &docx_path);
            ctl.wait_eval(
                &active_tab_ends_with("/docs/wechat-like.docx"),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "wechat-like.docx tab selected", &e.0));
            ctl.wait_eval(
                &format!(
                    "return !!document.querySelector({})",
                    json!(format!("{PAGES} .layout-page"))
                ),
                Duration::from_secs(90),
            )
            .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "DOCX pages laid out", &e.0));

            // The page can exist a frame or two before layout paints it, so poll for a painted box and text.
            let snapshot = ctl
                .wait_eval(&snapshot_js(), Duration::from_secs(60))
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "DOCX page has a painted box and text", &e.0));
            let ink = snapshot["ink"].as_u64().unwrap_or(0);
            if ink == 0 {
                FAIL.fail(
                    &ctl,
                    &ws,
                    sc,
                    "rendered text shows visible ink in the painted pages",
                    &format!("text nodes present but none with ink: {snapshot}"),
                );
            }
            let text = snapshot["text"].as_str().unwrap_or("");
            for expected in [EXPECT_ASCII, EXPECT_CJK] {
                if !text.contains(expected) {
                    FAIL.fail(
                        &ctl,
                        &ws,
                        sc,
                        "rendered text holds the document's runs",
                        &format!("missing {expected:?} in {text:?}"),
                    );
                }
            }
            let alerts = ctl
                .eval("return [...document.querySelectorAll('[role=\"alert\"]')].map((a) => a.textContent.trim().slice(0, 160))")
                .unwrap_or_else(|e| FAIL.fail(&ctl, &ws, sc, "read alerts", &e.0));
            if alerts.as_array().map(|a| !a.is_empty()).unwrap_or(true) {
                FAIL.fail(&ctl, &ws, sc, "no error alert after opening the DOCX", &format!("alerts: {alerts}"));
            }
            // Opening is read-only: the package on disk is untouched.
            let after = std::fs::read(&docx_path).expect("re-read wechat-like.docx");
            if after != original {
                FAIL.fail(&ctl, &ws, sc, "docx unchanged on disk after opening", &format!("{} bytes before, {} after", original.len(), after.len()));
            }
            sc.note(format!(
                "pages {}, ink nodes {ink}, first page {}x{}",
                snapshot["pages"], snapshot["width"], snapshot["height"]
            ));

            let _ = ctl.stop();
        },
    )
    .require_ran();
}

#[test]
fn wechat_like_docx_with_zero_page_size_paints_ink() {
    viewright_qa::run_journey(docx_ink);
}
