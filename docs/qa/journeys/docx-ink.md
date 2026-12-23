# DOCX with a zero page size shows visible text

Covers: #265 · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.

Sample files:
- `docs/qa/fixtures/docx-ink/wechat-like.docx`: 7090 bytes, SHA-256 `d77317b06182973106805390efbd392f806ef4c6b982be43b43203aca67bebca`. A synthetic WeChat-style Word package, written as a ZIP with stored (uncompressed) entries, in this order: `[Content_Types].xml`, `_rels/.rels`, `word/_rels/document.xml.rels`, `word/styles.xml`, `word/document.xml`. It has no `w:docDefaults`. The styles part has one paragraph style, `Normal`. The section's page size is 0 × 0 (no content width). It is opened only, never edited.

  The body, top to bottom:
  1. A centred paragraph: `合同编号 Contract No.：` then `SYN-2026-0265`.
  2. A paragraph: `甲方 Party A：` then `示例贸易有限公司`.
  3. A table with three columns (widths 900, 3000 and 3000 twips), fixed layout, single black borders. Row 1: `序号 No.`, `品名`, `Description`. Row 2: `1`, `合成样品`, `Synthetic Sample`. Cell text uses the East Asian font SimSun.
  4. A paragraph: `备注 Remark：` then `本文件为合成回归样本。`

  Every run is black (`000000`), 10.5 pt, language zh-CN, with the East Asian font 微软雅黑 (Microsoft YaHei) except in the table cells. Section margins: top 1440, right 1800, bottom 1440, left 1800 twips, header 851, footer 992, line grid 312.

## 1. A WeChat-like DOCX with a zero page size paints visible ink

| Step | Do | Expected |
|---|---|---|
| 0 | Copy `wechat-like.docx` into the scratch folder's `docs` folder. Record its SHA-256. Set the window to 1440 × 900 (`set_viewport`). Open the copy with `right-ctl viewright open <absolute path>`. | The window shows. |
| 1 | If the terms are shown (`.rk-legal-gate`): click `.rk-legal-gate input[type="radio"][value="individual"]`, click `.rk-legal-gate input[type="checkbox"]`, then click `.rk-legal-gate__agree:enabled`. | The radio and checkbox read checked. The workspace (`[data-vr-content-plane]`) shows and the gate is gone. |
| 2 | Look at the selected tab (`[data-vr-tab-path][aria-selected="true"]`). | Within 90 seconds its path ends `/docs/wechat-like.docx` (read `\` as `/`). |
| 3 | `wait` for `[data-vr-pane-state="active"] .paged-editor__pages .layout-page`. | Within 90 seconds at least one page is there. |
| 4 | `dom` that selector with `all`. Take a screenshot. | Within 60 seconds at least one page has a box with width and height above 0, and the page text is not blank. |
| 5 | `dom` `[data-vr-pane-state="active"] .paged-editor__pages .layout-page span` with `all` and `styles`. Look at the screenshot; scroll to any further page. | At least one piece of non-blank text paints ink: it has a box with width and height above 0, is visible, has opacity above 0, and its colour is neither transparent nor near-white (near-white: red, green and blue all 245 or higher). If no `span` does, check the other elements on the page (`.layout-page *`) the same way. |
| 6 | Read the text of all pages. | It contains `SYN-2026-0265` and `示例贸易有限公司`. |
| 7 | Check for error messages. | No error toast (`[role="alert"]`) and no crashed-view card. |
| 8 | Record the SHA-256 of the copy again. | It is unchanged. Opening did not write to the file. |
