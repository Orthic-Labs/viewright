# PDF

The PDF subsystem lets a person read a PDF, change existing text, add text, annotate, fill and sign forms, rearrange
pages, redact, recognise text on scans, and save without losing or corrupting the file. Nothing is written until the
person saves. Deferred: `docs/pending/PDF-EDITOR-LATER.md`.

Conventions in cases: `state.granted` lists the files the person has opened or chosen (window actions grant what they
open). A `pdf_save` edit `{op: replace, page, find, occurrence, text}` names the run the runner picks from
`pdf_inspect`; `{op: add, page, x, y, text, font, size, color}` adds a line at a PDF point. `pdf_read` uses a reader
independent of the app. Other `state` keys describe a fixture the runner must build.

## Actions

```json actions
[
 {
  "name": "pdf_open",
  "means": "Open a PDF in the app",
  "inputs": {
   "path": "file",
   "password": "password typed at the prompt"
  },
  "answers": {
   "engine": "reading surface: pdfkit or pdfjs",
   "mode": "view or edit",
   "prompted": "number of password prompts shown",
   "shows_text": "text selectable on screen",
   "experimental_label": "true/false while in Edit PDF mode",
   "editing_offered": "true/false"
  },
  "interface": "window"
 },
 {
  "name": "pdf_ui",
  "means": "Drive the open PDF window: a list of gestures in order",
  "inputs": {
   "path": "file",
   "gestures": "ordered gestures in words",
   "password": "password typed at the prompt"
  },
  "answers": {
   "mode": "view or edit",
   "dirty": "true/false",
   "writes": "number of writes to any file",
   "draft_count": "open text drafts",
   "command_count": "committed edit commands",
   "page": "current page",
   "zoom": "zoom",
   "rotation": "view rotation",
   "save_enabled": "true/false",
   "message": "text shown to the person",
   "prompted": "password prompts shown",
   "opened_urls": "addresses handed outside the document",
   "shows_text": "text on the displayed page(s)",
   "peak_memory_bytes": "peak footprint of all app processes",
   "controls": "names of controls offered"
  },
  "interface": "window"
 },
 {
  "name": "pdf_inspect",
  "means": "Ask which text on a page can be edited",
  "inputs": {
   "path": "file",
   "page": "1-based page"
  },
  "answers": {
   "islands": "texts of the editable and uneditable text runs, in order",
   "distinct_ids": "number of different run identities",
   "editable": "number of editable runs",
   "rejections": "error names of uneditable runs",
   "source_sha256": "digest of the file inspected"
  },
  "interface": "internal"
 },
 {
  "name": "pdf_save",
  "means": "Apply edits to the current file and save (prepare, verify, commit)",
  "inputs": {
   "path": "source",
   "edits": "list of replace/add edits",
   "target": "Save As target; absent saves over the source",
   "expected_sha256": "digest the edits started from; absent = current file"
  },
  "answers": {
   "affected_pages": "pages changed"
  },
  "interface": "internal"
 },
 {
  "name": "pdf_prepare",
  "means": "Stage a save without writing",
  "inputs": {
   "path": "source",
   "edits": "edits",
   "expected_sha256": "digest the edits started from; absent = current file"
  },
  "answers": {
   "token": "save token",
   "candidate_text": "text of the staged candidate"
  },
  "interface": "internal"
 },
 {
  "name": "pdf_commit",
  "means": "Write a staged save",
  "inputs": {
   "token": "token from pdf_prepare",
   "target": "Save As target"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "pdf_preview",
  "means": "Recompose unsaved edits for display",
  "inputs": {
   "path": "source",
   "edits": "edits"
  },
  "answers": {
   "candidate_text": "text of the preview bytes"
  },
  "interface": "internal"
 },
 {
  "name": "pdf_read",
  "means": "Read a PDF from disk with an independent PDF reader",
  "inputs": {
   "path": "file",
   "password": "password"
  },
  "answers": {
   "text": "text of all pages in order",
   "page_count": "pages",
   "page_texts": "list of per-page text",
   "rotations": "per-page rotation in degrees",
   "annotation_types": "annotation subtypes present",
   "links": "link URIs",
   "fields": "form field name/value pairs as name=value",
   "fonts": "font names used"
  },
  "interface": "internal"
 },
 {
  "name": "pdf_fonts",
  "means": "List the fonts the editor offers",
  "inputs": {},
  "answers": {
   "families": "font family names"
  },
  "interface": "internal"
 },
 {
  "name": "pdf_find",
  "means": "Find text in the open PDF",
  "inputs": {
   "path": "file",
   "query": "text or pattern",
   "regex": "true/false"
  },
  "answers": {
   "match_count": "matches",
   "highlighted": "the text under each highlight",
   "replace_offered": "true/false"
  },
  "interface": "window"
 },
 {
  "name": "pdf_save_as_clean",
  "means": "Save As of a PDF with no edits",
  "inputs": {
   "path": "source",
   "target": "new path"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "pdf_pages",
  "means": "Turn, delete or reorder pages and save",
  "inputs": {
   "path": "source",
   "layout": "the wanted pages: list of {page, turn} in order"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "pdf_extract",
  "means": "Copy chosen pages into a new PDF",
  "inputs": {
   "path": "source",
   "pages": "1-based pages in order",
   "target": "new file"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "pdf_forms_list",
  "means": "List the form fields",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "names": "field names or labels shown",
   "count": "fields"
  },
  "interface": "internal"
 },
 {
  "name": "pdf_forms_fill",
  "means": "Fill fields and save",
  "inputs": {
   "path": "file",
   "values": "field name to value",
   "expected_sha256": "digest the filling started from"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "pdf_sign",
  "means": "Draw a signature, place it and save",
  "inputs": {
   "path": "file",
   "page": "page",
   "rect": "placement in PDF points",
   "strokes": "drawn strokes"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "pdf_redact",
  "means": "Redact rectangular areas and save",
  "inputs": {
   "path": "file",
   "areas": "list of {page, rect in PDF points}",
   "expected_sha256": "digest"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "ocr_available",
  "means": "Ask whether text recognition is usable",
  "inputs": {},
  "answers": {
   "available": "true/false"
  },
  "interface": "internal"
 },
 {
  "name": "ocr_page",
  "means": "Recognise one page image",
  "inputs": {
   "image": "image file"
  },
  "answers": {
   "lines": "recognised line texts",
   "line_count": "number of lines"
  },
  "interface": "internal"
 },
 {
  "name": "pdf_ocr",
  "means": "Run text recognition on pages of the open PDF",
  "inputs": {
   "path": "file",
   "scope": "page or document"
  },
  "answers": {
   "recognised_text": "recognised text",
   "searchable_matches": "matches of the expected word by Find",
   "message": "text shown"
  },
  "interface": "window"
 },
 {
  "name": "pdf_make_searchable",
  "means": "Save the recognised text as an invisible text layer",
  "inputs": {
   "path": "file",
   "target": "file to write"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "external_write",
  "means": "Another program replaces a file",
  "inputs": {
   "path": "file",
   "text": "new content"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "wait",
  "means": "Let time pass",
  "inputs": {
   "seconds": "seconds"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "read_logs",
  "means": "Read the local diagnostics log",
  "inputs": {},
  "answers": {
   "text": "log text"
  },
  "interface": "internal"
 }
]
```

## Requirements

### VR-PDF-001 Opens for reading

```json requirement
{
 "id": "VR-PDF-001",
 "title": "Opens for reading",
 "state": "current",
 "statement": "The app opens a PDF in View mode; editing starts only when the person chooses to edit, and Done returns to View mode.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 34,
   "kind": "doc",
   "says": "Files open for reading; Edit starts editing, Done ends it"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 102,
   "kind": "doc",
   "says": "Explicit Edit PDF mode"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 98,
   "kind": "contract",
   "says": "Editing is explicit and in memory"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "A PDF opens in View mode",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "pdf_open",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "mode",
     "op": "is",
     "value": "view"
    },
    {
     "step": "o",
     "observe": "shows_text",
     "op": "contains",
     "value": "CAR YOU LIST."
    },
    {
     "step": "o",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Clicking text in View mode starts no draft",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "open",
       "click the words CAR YOU LIST."
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "draft_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "u",
     "observe": "mode",
     "op": "is",
     "value": "view"
    },
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P2",
   "title": "Entering and leaving edit mode keeps page, zoom and rotation",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "open",
       "go to page 3",
       "zoom to 150%",
       "rotate view once",
       "Edit PDF",
       "Done"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "mode",
     "op": "is",
     "value": "view"
    },
    {
     "step": "u",
     "observe": "page",
     "op": "is",
     "value": 3
    },
    {
     "step": "u",
     "observe": "zoom",
     "op": "is",
     "value": 1.5
    },
    {
     "step": "u",
     "observe": "rotation",
     "op": "is",
     "value": 90
    },
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-PDF-002 Only Save writes

```json requirement
{
 "id": "VR-PDF-002",
 "title": "Only Save writes",
 "state": "current",
 "statement": "No edit action (click away, Done, Escape, undo, tool change, preview) writes the file; only Save, Save As or the save shortcut does.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 113,
   "kind": "doc",
   "says": "Done commits in memory and never saves"
  },
  {
   "path": "docs/PDF-EDITOR-ARCHITECTURE.md",
   "line": 21,
   "kind": "doc",
   "says": "Only Save, Save As or shortcut writes"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 98,
   "kind": "contract",
   "says": "No edit interaction writes the file"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Click away commits a draft in memory",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "click CAR YOU LIST.",
       "type CAR YOU LIST, YOU WIN.",
       "click empty page area"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "command_count",
     "op": "is",
     "value": 1
    },
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": true
    },
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 0
    },
    {
     "step": "u",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Escape throws the draft away",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "click CAR YOU LIST.",
       "type CHANGED",
       "press Escape"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "command_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": false
    },
    {
     "step": "u",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Done commits the open draft without saving",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "click CAR YOU LIST.",
       "type CHANGED",
       "Done"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "mode",
     "op": "is",
     "value": "view"
    },
    {
     "step": "u",
     "observe": "command_count",
     "op": "is",
     "value": 1
    },
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 0
    },
    {
     "step": "u",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Committed edits are shown from a recomposed preview, disk untouched",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "v",
     "action": "pdf_preview",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "CAR SOLD."
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "v",
     "observe": "candidate_text",
     "op": "contains",
     "value": "CAR SOLD."
    },
    {
     "step": "v",
     "observe": "candidate_text",
     "op": "not_contains",
     "value": "CAR YOU LIST."
    },
    {
     "step": "v",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-003 Edit existing text

```json requirement
{
 "id": "VR-PDF-003",
 "title": "Edit existing text",
 "state": "current",
 "statement": "The app rewrites exactly the chosen run of existing text and the saved PDF shows and extracts the new words.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 15,
   "kind": "doc",
   "says": "Click visible text and edit it inline; reopen with expected text"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 169,
   "kind": "doc",
   "says": "Click-to-edit with exact-instance targeting"
  },
  {
   "path": "CHANGELOG.md",
   "line": 111,
   "kind": "doc",
   "says": "Subset-font text can be edited and page checked"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Replace one line and save",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "CAR SOLD."
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "s",
     "observe": "affected_pages",
     "op": "is",
     "value": [
      1
     ]
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "CAR SOLD."
    },
    {
     "step": "r",
     "observe": "text",
     "op": "not_contains",
     "value": "CAR YOU LIST."
    }
   ]
  },
  {
   "id": "P2",
   "title": "Only the second of two identical labels changes",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "TOTAL",
        "text": "GRAND",
        "occurrence": 2
       }
      ]
     }
    },
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "i",
     "observe": "islands",
     "op": "is",
     "value": [
      "TOTAL",
      "GRAND"
     ]
    }
   ]
  },
  {
   "id": "N1",
   "title": "Text that is not on the page cannot be replaced",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "NOT ON PAGE",
        "text": "X"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-004 One run per visual line piece

```json requirement
{
 "id": "VR-PDF-004",
 "title": "One run per visual line piece",
 "state": "current",
 "statement": "The app offers a same-line visual run as one editable piece even when the file draws it in several operations, and gives identical texts distinct identities.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 299,
   "kind": "doc",
   "says": "Island spans adjacent Tj/TJ when geometry proves continuity"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 323,
   "kind": "doc",
   "says": "Split text is one island; repeats have distinct digests"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "TJ pieces and an adjacent Tj form one run",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 65 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm [(CAR Y) 0 (OU )] TJ (LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n453\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "islands",
     "op": "is",
     "value": [
      "CAR YOU LIST."
     ]
    },
    {
     "step": "i",
     "observe": "editable",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "B1",
   "title": "Identical texts have different identities",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "islands",
     "op": "is",
     "value": [
      "TOTAL",
      "TOTAL"
     ]
    },
    {
     "step": "i",
     "observe": "distinct_ids",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "N1",
   "title": "Pieces far apart on one baseline stay separate",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 88 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (AAAA) Tj ET\nBT /F1 12 Tf 1 0 0 1 130 700 Tm (BBBB) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n476\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "islands",
     "op": "is",
     "value": [
      "AAAA",
      "BBBB"
     ]
    }
   ]
  }
 ]
}
```

### VR-PDF-005 Uneditable content is refused by type

```json requirement
{
 "id": "VR-PDF-005",
 "title": "Uneditable content is refused by type",
 "state": "current",
 "statement": "The app leaves unsupported content (unsupported skew, singular matrix, vertical writing, undecodable encoding, broken content) viewable and refuses edits with a typed reason, never a generic 'could not find text'.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 261,
   "kind": "doc",
   "says": "Skew and other cases return typed uneditable islands"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 125,
   "kind": "doc",
   "says": "Unsupported content remains viewable; no 'couldn't find text'"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 749,
   "kind": "doc",
   "says": "Typed failures: names and messages"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Skewed text is listed but not editable",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 48 >>\nstream\nBT /F1 12 Tf 1 0 0.5 1 72 700 Tm (SLANTED) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n436\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "editable",
     "op": "is",
     "value": 0
    },
    {
     "step": "i",
     "observe": "rejections",
     "op": "contains",
     "value": "UnsupportedTransform"
    }
   ]
  },
  {
   "id": "N2",
   "title": "A broken file is a typed refusal",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\nthis is not a pdf body\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "i",
     "observe": "reason",
     "op": "is",
     "value": "MalformedContent"
    },
    {
     "step": "i",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P1",
   "title": "The message for an uneditable run says why",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 48 >>\nstream\nBT /F1 12 Tf 1 0 0.5 1 72 700 Tm (SLANTED) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n436\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "click SLANTED"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "draft_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "u",
     "observe": "message",
     "op": "not_contains",
     "value": "Couldn't find text"
    },
    {
     "step": "u",
     "observe": "shows_text",
     "op": "contains",
     "value": "SLANTED"
    }
   ]
  }
 ]
}
```

### VR-PDF-006 No reflow; overflow refused

```json requirement
{
 "id": "VR-PDF-006",
 "title": "No reflow; overflow refused",
 "state": "current",
 "statement": "Replacement text keeps its baseline anchor and may only grow into verified empty space on that baseline; otherwise it is refused (Save disabled, overflow shown) without shrinking, wrapping, clipping or moving neighbours.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 135,
   "kind": "doc",
   "says": "Overflow disables Save; never clips or shrinks"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 567,
   "kind": "doc",
   "says": "Expansion needs empty space; no shrink, wrap or neighbour movement"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 100,
   "kind": "contract",
   "says": "Overflow leaves the source unchanged"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Longer text into empty space is saved",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "CAR YOU LIST, YOU WIN."
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "CAR YOU LIST, YOU WIN."
    }
   ]
  },
  {
   "id": "N1",
   "title": "Text longer than the page is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "reason",
     "op": "is",
     "value": "TextOverflow"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Growth into a neighbouring word is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 88 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (AAAA) Tj ET\nBT /F1 12 Tf 1 0 0 1 130 700 Tm (BBBB) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n476\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "AAAA",
        "text": "AAAAAAAAAA"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "reason",
     "op": "is",
     "value": "TextOverflow"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "B1",
   "title": "The window blocks Save while a draft overflows",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "click CAR YOU LIST.",
       "type WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "save_enabled",
     "op": "is",
     "value": false
    },
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-PDF-007 Add a line of text

```json requirement
{
 "id": "VR-PDF-007",
 "title": "Add a line of text",
 "state": "current",
 "statement": "The app adds one independent line of text at the clicked page point and leaves the existing content as it was.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 16,
   "kind": "doc",
   "says": "Add text at a clicked position"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 570,
   "kind": "doc",
   "says": "Added text is one line anchored at the point"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 611,
   "kind": "doc",
   "says": "Appended stream; existing operators not mutated"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Added line and original both extract",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "PAID IN FULL"
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "PAID IN FULL"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "CAR YOU LIST."
    }
   ]
  },
  {
   "id": "B1",
   "title": "The added line is its own run; the old one is intact",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "X"
       }
      ]
     }
    },
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "i",
     "observe": "islands",
     "op": "is",
     "value": [
      "CAR YOU LIST.",
      "X"
     ]
    }
   ]
  },
  {
   "id": "P2",
   "title": "A click places the draft at that point under zoom and rotation",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "zoom to 200%",
       "rotate view once",
       "Edit PDF",
       "Add text",
       "click the word LIST.",
       "type HERE",
       "click away",
       "rotate view three times"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "command_count",
     "op": "is",
     "value": 1
    },
    {
     "step": "u",
     "observe": "shows_text",
     "op": "contains",
     "value": "HERE"
    }
   ]
  }
 ]
}
```

### VR-PDF-008 Chosen fonts are embedded

```json requirement
{
 "id": "VR-PDF-008",
 "title": "Chosen fonts are embedded",
 "state": "current",
 "statement": "A chosen catalogue font (bundled or system), size and colour are written into the PDF as an embedded, searchable subset; the app never silently substitutes a Base14 font.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 17,
   "kind": "doc",
   "says": "Change family, size and colour"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 487,
   "kind": "doc",
   "says": "Embed the selected font; never silently use Helvetica"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 171,
   "kind": "doc",
   "says": "Font catalog, embedding checks, ToUnicode"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "The bundled serif is offered",
   "given": {},
   "when": [
    {
     "as": "f",
     "action": "pdf_fonts",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "families",
     "op": "contains",
     "value": "Source Serif 4"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Added text in the chosen font extracts and uses that font",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "Garamond-free zone",
        "font": "Source Serif 4",
        "size": 34,
        "color": "#246F60"
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "Garamond-free zone"
    },
    {
     "step": "r",
     "observe": "fonts",
     "op": "contains",
     "value": "SourceSerif"
    }
   ]
  }
 ]
}
```

### VR-PDF-009 Unavailable glyphs refused

```json requirement
{
 "id": "VR-PDF-009",
 "title": "Unavailable glyphs refused",
 "state": "current",
 "statement": "The app refuses, with the reason, an edit needing a glyph the font in use does not have, and never saves it as an empty box.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 78,
   "kind": "doc",
   "says": "A letter the PDF's own font lacks is refused with the reason"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 491,
   "kind": "doc",
   "says": "If the font cannot embed or lacks a glyph, fail before a candidate"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "A CJK character in a WinAnsi Helvetica line is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "CAR \u6f22"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "B1",
   "title": "A Latin-1 letter the font has is accepted",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "CAF\u00c9"
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "CAF\u00c9"
    }
   ]
  }
 ]
}
```

### VR-PDF-010 Complex scripts refused

```json requirement
{
 "id": "VR-PDF-010",
 "title": "Complex scripts refused",
 "state": "current",
 "statement": "The app explicitly refuses right-to-left, vertical and complex-script text in edits instead of writing it unshaped.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 495,
   "kind": "doc",
   "says": "Complex shaping and RTL are deferred and rejected explicitly"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 191,
   "kind": "doc",
   "says": "Not built: RTL, vertical, complex shaping"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Arabic added text is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "\u0645\u0631\u062d\u0628\u0627",
        "font": "Source Serif 4"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Hebrew replacement is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "\u05e9\u05dc\u05d5\u05dd"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-011 Stale source never overwritten

```json requirement
{
 "id": "VR-PDF-011",
 "title": "Stale source never overwritten",
 "state": "current",
 "statement": "If the PDF changed on disk after editing began, the app refuses to save over it, leaves the other program's bytes in place and keeps the edits open until reload.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 61,
   "kind": "doc",
   "says": "A file changed by another program is no longer overwritten"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 100,
   "kind": "contract",
   "says": "Stale source leaves the file unchanged with a typed error"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 732,
   "kind": "doc",
   "says": "Token invalidated after a source revision; recheck before replace"
  },
  {
   "path": "src/copy/notices.ts",
   "line": 66,
   "kind": "code",
   "says": "Words shown when the PDF changed on disk"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Edits made against an older revision are refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    },
    {
     "as": "x",
     "action": "external_write",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
     }
    },
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "CAR SOLD."
       }
      ],
      "expected_sha256": {
       "from": "i.source_sha256"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "reason",
     "op": "is",
     "value": "StaleSource"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "is",
     "value": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
    }
   ]
  },
  {
   "id": "B1",
   "title": "A change between prepare and commit is still caught",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "pr",
     "action": "pdf_prepare",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "X"
       }
      ]
     }
    },
    {
     "as": "x",
     "action": "external_write",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
     }
    },
    {
     "as": "c",
     "action": "pdf_commit",
     "inputs": {
      "token": {
       "from": "pr.token"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "pr",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "c",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "c",
     "observe": "file:a.pdf",
     "op": "is",
     "value": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
    }
   ]
  },
  {
   "id": "P1",
   "title": "The window explains and keeps the edits",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "Add text",
       "click page",
       "type MINE",
       "click away",
       "another program rewrites a.pdf",
       "Save"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": true
    },
    {
     "step": "u",
     "observe": "message",
     "op": "contains",
     "value": "changed on disk"
    },
    {
     "step": "u",
     "observe": "shows_text",
     "op": "contains",
     "value": "MINE"
    }
   ]
  }
 ]
}
```

### VR-PDF-012 Save is prepared, checked, then atomic

```json requirement
{
 "id": "VR-PDF-012",
 "title": "Save is prepared, checked, then atomic",
 "state": "current",
 "statement": "Save first composes and checks a candidate in memory without writing, then replaces the target in one step; a failure before that leaves the target as it was.",
 "sources": [
  {
   "path": "docs/contracts/pdf.md",
   "line": 100,
   "kind": "contract",
   "says": "Two-phase atomic save"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 670,
   "kind": "doc",
   "says": "Prepare performs no file write"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 178,
   "kind": "doc",
   "says": "Failure before commit writes nothing"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Prepare writes nothing, commit writes",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "pr",
     "action": "pdf_prepare",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "STAGED"
       }
      ]
     }
    },
    {
     "as": "c",
     "action": "pdf_commit",
     "inputs": {
      "token": {
       "from": "pr.token"
      }
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "pr",
     "observe": "candidate_text",
     "op": "contains",
     "value": "STAGED"
    },
    {
     "step": "pr",
     "observe": "file:a.pdf",
     "op": "unchanged"
    },
    {
     "step": "c",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "STAGED"
    }
   ]
  },
  {
   "id": "N1",
   "title": "One bad edit in a batch writes none of it",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "GOOD"
       },
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N2",
   "title": "A failed final write keeps the old bytes",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ],
     "fault": "replacing a.pdf fails (the operating system refuses the final rename)"
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "X"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-013 Save token rules

```json requirement
{
 "id": "VR-PDF-013",
 "title": "Save token rules",
 "state": "current",
 "statement": "A staged save can be committed once, within five minutes, and only while its source is unchanged.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 729,
   "kind": "doc",
   "says": "Token expires after five minutes, single use, invalidated after revision"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Replaying a token is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "pr",
     "action": "pdf_prepare",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "ONCE"
       }
      ]
     }
    },
    {
     "as": "c1",
     "action": "pdf_commit",
     "inputs": {
      "token": {
       "from": "pr.token"
      }
     }
    },
    {
     "as": "c2",
     "action": "pdf_commit",
     "inputs": {
      "token": {
       "from": "pr.token"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "c1",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "c2",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Committed just inside five minutes",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "pr",
     "action": "pdf_prepare",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "T"
       }
      ]
     }
    },
    {
     "as": "w",
     "action": "wait",
     "inputs": {
      "seconds": 290
     }
    },
    {
     "as": "c",
     "action": "pdf_commit",
     "inputs": {
      "token": {
       "from": "pr.token"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  },
  {
   "id": "B2",
   "title": "Refused after five minutes",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "pr",
     "action": "pdf_prepare",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "T"
       }
      ]
     }
    },
    {
     "as": "w",
     "action": "wait",
     "inputs": {
      "seconds": 301
     }
    },
    {
     "as": "c",
     "action": "pdf_commit",
     "inputs": {
      "token": {
       "from": "pr.token"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "c",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N2",
   "title": "An invented token writes nothing",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "c",
     "action": "pdf_commit",
     "inputs": {
      "token": "not-a-token"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "c",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-014 Save As leaves the source

```json requirement
{
 "id": "VR-PDF-014",
 "title": "Save As leaves the source",
 "state": "current",
 "statement": "Save As with edits writes the edited PDF to the chosen path, leaves the source unchanged and continues the session on the new file.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 733,
   "kind": "doc",
   "says": "Save As creates or replaces the target under authorization"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 866,
   "kind": "doc",
   "says": "Save As leaves source unchanged and switches backing path"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Edited copy, original intact",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf",
      "b.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "COPY ONLY"
       }
      ],
      "target": {
       "path": "b.pdf"
      }
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "COPY ONLY"
    }
   ]
  },
  {
   "id": "N1",
   "title": "A target the person never chose is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "X"
       }
      ],
      "target": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "exists:b.pdf",
     "op": "is",
     "value": false
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-015 Only opened files

```json requirement
{
 "id": "VR-PDF-015",
 "title": "Only opened files",
 "state": "current",
 "statement": "Every PDF operation that takes a path refuses a path the person has not opened or chosen.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 174,
   "kind": "doc",
   "says": "Every command touching a path goes through PathBroker"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 102,
   "kind": "contract",
   "says": "PDF path commands authorise through the broker"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Inspect of an ungranted file",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": []
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Preview of an ungranted file",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": []
    }
   },
   "when": [
    {
     "as": "v",
     "action": "pdf_preview",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": []
     }
    }
   ],
   "expect": [
    {
     "step": "v",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Prepare of an ungranted file",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": []
    }
   },
   "when": [
    {
     "as": "pr",
     "action": "pdf_prepare",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "X"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "pr",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "pr",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N4",
   "title": "Form list of an ungranted file",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R 11 0 R] /DR << /Font << /F1 3 0 R >> >> /DA (/F1 12 Tf 0 g) >> >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R 11 0 R] >>\nendobj\n5 0 obj\n<< /Length 94 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 704 Tm (Full name) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 654 Tm (Email:) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /T (FullName) /Rect [150 696 400 716] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\n11 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [150 646 400 666] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\nxref\n0 12\n0000000000 65535 f \n0000000009 00000 n \n0000000150 00000 n \n0000000207 00000 n \n0000000304 00000 n \n0000000454 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000598 00000 n \n0000000725 00000 n \ntrailer\n<< /Size 12 /Root 1 0 R >>\nstartxref\n838\n%%EOF\n"
     }
    ],
    "state": {
     "granted": []
    }
   },
   "when": [
    {
     "as": "l",
     "action": "pdf_forms_list",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "P1",
   "title": "A granted file is inspected",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  }
 ]
}
```

### VR-PDF-016 Denial reported as permission

```json requirement
{
 "id": "VR-PDF-016",
 "title": "Denial reported as permission",
 "state": "pending",
 "statement": "A denied read or write in a PDF operation is reported as a permission problem, not as a damaged file or a save conflict.",
 "sources": [
  {
   "path": "docs/contracts/pdf.md",
   "line": 102,
   "kind": "contract",
   "says": "A denied path names permission (proposed)"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 57,
   "kind": "contract",
   "says": "D17: denial reported as malformed or conflict"
  },
  {
   "path": "src-tauri/document-workspace/src/tauri_host/pdf_adapter.rs",
   "line": 35,
   "kind": "code",
   "says": "Reads now map a refused grant to FileNotReadable"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Denied inspect is not 'malformed'",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": []
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "i",
     "observe": "reason",
     "op": "is_not",
     "value": "MalformedContent"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Denied Save As target is not a conflict",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "X"
       }
      ],
      "target": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "reason",
     "op": "is_not",
     "value": "WriteConflict"
    }
   ]
  }
 ]
}
```

### VR-PDF-017 Clean Save As keeps bytes

```json requirement
{
 "id": "VR-PDF-017",
 "title": "Clean Save As keeps bytes",
 "state": "current",
 "statement": "Save As of a PDF without edits produces a byte-for-byte copy.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 36,
   "kind": "doc",
   "says": "Clean Save As preserves original bytes"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 43,
   "kind": "doc",
   "says": "Streaming atomic copy preserving bytes"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 104,
   "kind": "contract",
   "says": "Signatures, encryption and widgets survive"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Copy equals source",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R 11 0 R] /DR << /Font << /F1 3 0 R >> >> /DA (/F1 12 Tf 0 g) >> >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R 11 0 R] >>\nendobj\n5 0 obj\n<< /Length 94 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 704 Tm (Full name) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 654 Tm (Email:) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /T (FullName) /Rect [150 696 400 716] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\n11 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [150 646 400 666] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\nxref\n0 12\n0000000000 65535 f \n0000000009 00000 n \n0000000150 00000 n \n0000000207 00000 n \n0000000304 00000 n \n0000000454 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000598 00000 n \n0000000725 00000 n \ntrailer\n<< /Size 12 /Root 1 0 R >>\nstartxref\n838\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf",
      "b.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save_as_clean",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "target": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "s",
     "observe": "file:b.pdf",
     "op": "is",
     "value": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R 11 0 R] /DR << /Font << /F1 3 0 R >> >> /DA (/F1 12 Tf 0 g) >> >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R 11 0 R] >>\nendobj\n5 0 obj\n<< /Length 94 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 704 Tm (Full name) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 654 Tm (Email:) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /T (FullName) /Rect [150 696 400 716] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\n11 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [150 646 400 666] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\nxref\n0 12\n0000000000 65535 f \n0000000009 00000 n \n0000000150 00000 n \n0000000207 00000 n \n0000000304 00000 n \n0000000454 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000598 00000 n \n0000000725 00000 n \ntrailer\n<< /Size 12 /Root 1 0 R >>\nstartxref\n838\n%%EOF\n"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Trailing bytes a rewrite would drop are kept",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n% kept trailing comment\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf",
      "b.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save_as_clean",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "target": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "s",
     "observe": "file:b.pdf",
     "op": "is",
     "value": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n% kept trailing comment\n"
    }
   ]
  },
  {
   "id": "B2",
   "title": "Viewing, zooming and rotating then Save As still copies",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "zoom to 200%",
       "rotate view once",
       "Save As b.pdf"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "file:b.pdf",
     "op": "is",
     "value": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
    }
   ]
  }
 ]
}
```

### VR-PDF-018 Annotations

```json requirement
{
 "id": "VR-PDF-018",
 "title": "Annotations",
 "state": "current",
 "statement": "The app adds Highlight, Ink, FreeText and image Stamp annotations, with a FreeText size control, and saves them in the same write as text edits.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 180,
   "kind": "doc",
   "says": "FreeText, Ink, Highlight and Stamp"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 24,
   "kind": "doc",
   "says": "Annotations preserved in scope"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 677,
   "kind": "doc",
   "says": "Annotation and source edits land in one candidate"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "All four persist after save",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "s.png": "a small PNG image"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "highlight CAR",
       "draw a stroke",
       "FreeText 'NOTE'",
       "stamp s.png",
       "Save"
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "annotation_types",
     "op": "contains",
     "value": "Highlight"
    },
    {
     "step": "r",
     "observe": "annotation_types",
     "op": "contains",
     "value": "Ink"
    },
    {
     "step": "r",
     "observe": "annotation_types",
     "op": "contains",
     "value": "FreeText"
    },
    {
     "step": "r",
     "observe": "annotation_types",
     "op": "contains",
     "value": "Stamp"
    }
   ]
  },
  {
   "id": "B1",
   "title": "A text edit and a highlight survive one save together",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "highlight YOU",
       "click the empty area",
       "Add text",
       "click page",
       "type BOTH",
       "click away",
       "Save"
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 1
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "BOTH"
    },
    {
     "step": "r",
     "observe": "annotation_types",
     "op": "contains",
     "value": "Highlight"
    }
   ]
  }
 ]
}
```

### VR-PDF-019 Untouched content preserved

```json requirement
{
 "id": "VR-PDF-019",
 "title": "Untouched content preserved",
 "state": "current",
 "statement": "Saving edits keeps links, existing annotations and untouched pages.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 848,
   "kind": "doc",
   "says": "Fixtures: annotations, links and metadata unchanged"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 601,
   "kind": "doc",
   "says": "Preserve unrelated operators; do not rasterise"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 882,
   "kind": "doc",
   "says": "Original links and graphics remain"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "A link survives a text edit",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R] >>\nendobj\n5 0 obj\n<< /Length 43 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (LINK) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Link /Rect [70 695 120 715] /Border [0 0 0] /A << /S /URI /URI (https://example.com/) >> >>\nendobj\nxref\n0 11\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000355 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000448 00000 n \ntrailer\n<< /Size 11 /Root 1 0 R >>\nstartxref\n582\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "X"
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "links",
     "op": "contains",
     "value": "https://example.com/"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Other pages keep their text and count",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "PAGE-ONE",
        "text": "PAGE-1"
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "page_count",
     "op": "is",
     "value": 3
    },
    {
     "step": "r",
     "observe": "page_texts",
     "op": "contains",
     "value": "PAGE-TWO"
    },
    {
     "step": "r",
     "observe": "page_texts",
     "op": "contains",
     "value": "PAGE-THREE"
    }
   ]
  }
 ]
}
```

### VR-PDF-020 One undo history

```json requirement
{
 "id": "VR-PDF-020",
 "title": "One undo history",
 "state": "current",
 "statement": "Undo reverses text edits and annotations in the order made, and undoing the last change shows the document as saved again.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 176,
   "kind": "doc",
   "says": "Unified undo"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 404,
   "kind": "doc",
   "says": "Chronological undo"
  },
  {
   "path": "CHANGELOG.md",
   "line": 90,
   "kind": "doc",
   "says": "Undoing the last change shows it as saved"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Undo takes the latest first",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "Add text",
       "click page",
       "type FIRST",
       "click away",
       "highlight CAR",
       "undo"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "shows_text",
     "op": "contains",
     "value": "FIRST"
    },
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "Undo to the start is clean and writes nothing",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "Add text",
       "click page",
       "type FIRST",
       "click away",
       "undo"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": false
    },
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "B2",
   "title": "Undo past a save is dirty again",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "Add text",
       "click page",
       "type FIRST",
       "click away",
       "Save",
       "undo"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": true
    },
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-PDF-021 Redo across edit kinds

```json requirement
{
 "id": "VR-PDF-021",
 "title": "Redo across edit kinds",
 "state": "disputed",
 "statement": "Redo after undo across source-text edits and annotations.",
 "sources": [
  {
   "path": "docs/contracts/pdf.md",
   "line": 98,
   "kind": "contract",
   "says": "Undo and redo cover both in one history"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 405,
   "kind": "doc",
   "says": "Cross-engine redo remains deferred"
  },
  {
   "path": "docs/pending/PDF-EDITOR-LATER.md",
   "line": 20,
   "kind": "doc",
   "says": "Redo across source-text and annotation commands is later"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 123,
   "kind": "doc",
   "says": "Recompose on commit, undo, redo"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Is Redo of a PDF source-text edit (and of mixed text/annotation history) part of the current product, or deferred?",
 "cases": []
}
```

### VR-PDF-022 Scanned text is not rewritten

```json requirement
{
 "id": "VR-PDF-022",
 "title": "Scanned text is not rewritten",
 "state": "current",
 "statement": "Recognised text on a scan is selectable and searchable, but clicking it in Edit PDF explains that editing scanned text is not supported and creates no draft.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 9,
   "kind": "doc",
   "says": "Scanned rewriting not exposed in the UI"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 165,
   "kind": "doc",
   "says": "Deferred from the release UI"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 106,
   "kind": "contract",
   "says": "Clicking explains it is not supported"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Clicking a recognised line makes no draft",
   "given": {
    "state": {
     "a.pdf": "one-page scanned image of the words HELLO 2027, no text layer"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "recognise page 1",
       "Edit PDF",
       "click a recognised line"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "draft_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "u",
     "observe": "command_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "u",
     "observe": "message",
     "op": "contains",
     "value": "not supported"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Add text still works on a scanned page",
   "given": {
    "state": {
     "a.pdf": "one-page scanned image, no text layer"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF",
       "Add text",
       "click page",
       "type NOTE",
       "click away"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "command_count",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-PDF-023 Editing is labelled Experimental

```json requirement
{
 "id": "VR-PDF-023",
 "title": "Editing is labelled Experimental",
 "state": "current",
 "statement": "PDF editing is marked Experimental in the app.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 74,
   "kind": "doc",
   "says": "Editing a PDF is marked Experimental"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 128,
   "kind": "contract",
   "says": "Owner chat: ship it labelled experimental"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Label shown while editing",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "controls",
     "op": "contains",
     "value": "Experimental"
    }
   ]
  }
 ]
}
```

### VR-PDF-024 Encrypted PDF: password, no editing

```json requirement
{
 "id": "VR-PDF-024",
 "title": "Encrypted PDF: password, no editing",
 "state": "current",
 "statement": "The app asks for the password of a protected PDF, asks once (not again after zooming), and refuses to edit it.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 159,
   "kind": "doc",
   "says": "Password prompt"
  },
  {
   "path": "CHANGELOG.md",
   "line": 89,
   "kind": "doc",
   "says": "Asked once, not again after a zoom"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 772,
   "kind": "doc",
   "says": "Encrypted PDF cannot be edited"
  },
  {
   "path": "docs/pending/PDF-EDITOR-LATER.md",
   "line": 43,
   "kind": "doc",
   "says": "Encrypted edit preservation is deferred"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Right password shows the page",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "base64": "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFs0IDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iago0IDAgb2JqCjw8IC9UeXBlIC9QYWdlIC9QYXJlbnQgMiAwIFIgL01lZGlhQm94IFswIDAgNjEyIDc5Ml0gL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgMyAwIFIgPj4gPj4gL0NvbnRlbnRzIDUgMCBSID4+CmVuZG9iago1IDAgb2JqCjw8IC9MZW5ndGggNTAgPj4Kc3RyZWFtCky+DT3SZyc+ACx971iCTDVjDdtg8QIMwFyG7tOtK4iySWQTyv84FhMG2l79tirJXFH6CmVuZHN0cmVhbQplbmRvYmoKNiAwIG9iago8PCAvRmlsdGVyIC9TdGFuZGFyZCAvViAxIC9SIDIgL0xlbmd0aCA0MCAvUCAtNCAvTyA8MThkYTNmODZjZTRhMDE0ZDY0Mjc5ZTZiZTMwMzhiNmRjZDRiZTE3MzIyZjk5NWU1M2U1NzQyYWNmZTUwODIxYz4gL1UgPGY3YjRhNzQ3M2U2MWVlZWZhNTQ0MTdlM2RhNWM0MDZlYjJiNzRmNDhhNGMzMjBiYzJhMzQ5YjcwNWJmNTk4ZmE+ID4+CmVuZG9iagp4cmVmCjAgNwowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTE1IDAwMDAwIG4gCjAwMDAwMDAxODUgMDAwMDAgbiAKMDAwMDAwMDMxMSAwMDAwMCBuIAowMDAwMDAwNDExIDAwMDAwIG4gCnRyYWlsZXIKPDwgL1NpemUgNyAvUm9vdCAxIDAgUiAvRW5jcnlwdCA2IDAgUiAvSUQgWzxkYWZmMmM5MDA4MDcyOGNmMzY0YjAwYzVjMzZiZWMyZj4gPGRhZmYyYzkwMDgwNzI4Y2YzNjRiMDBjNWMzNmJlYzJmPl0gPj4Kc3RhcnR4cmVmCjYxNwolJUVPRgo="
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "password": "open-me",
      "gestures": [
       "open",
       "enter password",
       "zoom to 200%",
       "zoom to 50%"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "prompted",
     "op": "is",
     "value": 1
    },
    {
     "step": "u",
     "observe": "shows_text",
     "op": "contains",
     "value": "LOCKED PAGE"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Wrong password shows no content",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "base64": "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFs0IDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iago0IDAgb2JqCjw8IC9UeXBlIC9QYWdlIC9QYXJlbnQgMiAwIFIgL01lZGlhQm94IFswIDAgNjEyIDc5Ml0gL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgMyAwIFIgPj4gPj4gL0NvbnRlbnRzIDUgMCBSID4+CmVuZG9iago1IDAgb2JqCjw8IC9MZW5ndGggNTAgPj4Kc3RyZWFtCky+DT3SZyc+ACx971iCTDVjDdtg8QIMwFyG7tOtK4iySWQTyv84FhMG2l79tirJXFH6CmVuZHN0cmVhbQplbmRvYmoKNiAwIG9iago8PCAvRmlsdGVyIC9TdGFuZGFyZCAvViAxIC9SIDIgL0xlbmd0aCA0MCAvUCAtNCAvTyA8MThkYTNmODZjZTRhMDE0ZDY0Mjc5ZTZiZTMwMzhiNmRjZDRiZTE3MzIyZjk5NWU1M2U1NzQyYWNmZTUwODIxYz4gL1UgPGY3YjRhNzQ3M2U2MWVlZWZhNTQ0MTdlM2RhNWM0MDZlYjJiNzRmNDhhNGMzMjBiYzJhMzQ5YjcwNWJmNTk4ZmE+ID4+CmVuZG9iagp4cmVmCjAgNwowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTE1IDAwMDAwIG4gCjAwMDAwMDAxODUgMDAwMDAgbiAKMDAwMDAwMDMxMSAwMDAwMCBuIAowMDAwMDAwNDExIDAwMDAwIG4gCnRyYWlsZXIKPDwgL1NpemUgNyAvUm9vdCAxIDAgUiAvRW5jcnlwdCA2IDAgUiAvSUQgWzxkYWZmMmM5MDA4MDcyOGNmMzY0YjAwYzVjMzZiZWMyZj4gPGRhZmYyYzkwMDgwNzI4Y2YzNjRiMDBjNWMzNmJlYzJmPl0gPj4Kc3RhcnR4cmVmCjYxNwolJUVPRgo="
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "password": "wrong",
      "gestures": [
       "open",
       "enter password"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "shows_text",
     "op": "not_contains",
     "value": "LOCKED PAGE"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Editing an encrypted file is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "base64": "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFs0IDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iago0IDAgb2JqCjw8IC9UeXBlIC9QYWdlIC9QYXJlbnQgMiAwIFIgL01lZGlhQm94IFswIDAgNjEyIDc5Ml0gL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgMyAwIFIgPj4gPj4gL0NvbnRlbnRzIDUgMCBSID4+CmVuZG9iago1IDAgb2JqCjw8IC9MZW5ndGggNTAgPj4Kc3RyZWFtCky+DT3SZyc+ACx971iCTDVjDdtg8QIMwFyG7tOtK4iySWQTyv84FhMG2l79tirJXFH6CmVuZHN0cmVhbQplbmRvYmoKNiAwIG9iago8PCAvRmlsdGVyIC9TdGFuZGFyZCAvViAxIC9SIDIgL0xlbmd0aCA0MCAvUCAtNCAvTyA8MThkYTNmODZjZTRhMDE0ZDY0Mjc5ZTZiZTMwMzhiNmRjZDRiZTE3MzIyZjk5NWU1M2U1NzQyYWNmZTUwODIxYz4gL1UgPGY3YjRhNzQ3M2U2MWVlZWZhNTQ0MTdlM2RhNWM0MDZlYjJiNzRmNDhhNGMzMjBiYzJhMzQ5YjcwNWJmNTk4ZmE+ID4+CmVuZG9iagp4cmVmCjAgNwowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTE1IDAwMDAwIG4gCjAwMDAwMDAxODUgMDAwMDAgbiAKMDAwMDAwMDMxMSAwMDAwMCBuIAowMDAwMDAwNDExIDAwMDAwIG4gCnRyYWlsZXIKPDwgL1NpemUgNyAvUm9vdCAxIDAgUiAvRW5jcnlwdCA2IDAgUiAvSUQgWzxkYWZmMmM5MDA4MDcyOGNmMzY0YjAwYzVjMzZiZWMyZj4gPGRhZmYyYzkwMDgwNzI4Y2YzNjRiMDBjNWMzNmJlYzJmPl0gPj4Kc3RhcnR4cmVmCjYxNwolJUVPRgo="
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "add",
        "page": 1,
        "x": 72,
        "y": 500,
        "text": "X"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "s",
     "observe": "reason",
     "op": "is",
     "value": "EncryptedDocument"
    },
    {
     "step": "s",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-025 Find in PDFs

```json requirement
{
 "id": "VR-PDF-025",
 "title": "Find in PDFs",
 "state": "current",
 "statement": "Find marks every match, finds words drawn in pieces and accepts everyday patterns; PDF offers no Replace.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 87,
   "kind": "doc",
   "says": "Finds words in pieces, marks every match, accepts patterns"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 129,
   "kind": "doc",
   "says": "PDF find yes, replace no"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Pattern matches every number range",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 111 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (ref 12-34 and 56-78) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (inv) Tj (oice) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (invoice 90-12) Tj ET\nendstream\nendobj\nxref\n0 8\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000121 00000 n \n0000000218 00000 n \n0000000344 00000 n \n0000000506 00000 n \n0000000632 00000 n \ntrailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n734\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "pdf_find",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "query": "\\d+-\\d+",
      "regex": true
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "match_count",
     "op": "is",
     "value": 3
    }
   ]
  },
  {
   "id": "B1",
   "title": "A word split in two operations, across pages",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 111 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (ref 12-34 and 56-78) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (inv) Tj (oice) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (invoice 90-12) Tj ET\nendstream\nendobj\nxref\n0 8\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000121 00000 n \n0000000218 00000 n \n0000000344 00000 n \n0000000506 00000 n \n0000000632 00000 n \ntrailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n734\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "pdf_find",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "query": "invoice",
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "match_count",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "N1",
   "title": "Absent words give none and no Replace",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 111 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (ref 12-34 and 56-78) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (inv) Tj (oice) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (invoice 90-12) Tj ET\nendstream\nendobj\nxref\n0 8\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000121 00000 n \n0000000218 00000 n \n0000000344 00000 n \n0000000506 00000 n \n0000000632 00000 n \ntrailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n734\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "pdf_find",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "query": "zebra",
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "match_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "f",
     "observe": "replace_offered",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-PDF-026 Find highlights stay aligned

```json requirement
{
 "id": "VR-PDF-026",
 "title": "Find highlights stay aligned",
 "state": "pending",
 "statement": "Find highlights exactly the matched characters, also after letters whose lowercase has a different length and across double spaces.",
 "sources": [
  {
   "path": "docs/contracts/pdf.md",
   "line": 45,
   "kind": "contract",
   "says": "D5: highlights drift; phrases fail across double spaces; fix not present"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Match after a dotted capital I",
   "given": {
    "state": {
     "a.pdf": "one page with the text '\u0130STANBUL' in an embedded Unicode font"
    }
   },
   "when": [
    {
     "as": "f",
     "action": "pdf_find",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "query": "stanbul",
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "highlighted",
     "op": "is",
     "value": [
      "STANBUL"
     ]
    }
   ]
  },
  {
   "id": "B2",
   "title": "Phrase across a double space",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 48 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (car  sold) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n436\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "pdf_find",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "query": "car sold",
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "match_count",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-PDF-027 Reading tools

```json requirement
{
 "id": "VR-PDF-027",
 "title": "Reading tools",
 "state": "current",
 "statement": "The viewer offers thumbnails, outline, page navigation, zoom, fit width, fit page, rotate, selectable text and full-screen presentation, and restores the last page, zoom and view; none of these writes the file.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 150,
   "kind": "doc",
   "says": "Viewer features"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 182,
   "kind": "doc",
   "says": "Present full screen"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 24,
   "kind": "doc",
   "says": "Viewing, zoom, rotation, navigation preserved"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "View state returns on reopen",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "go to page 3",
       "zoom to 150%",
       "close tab",
       "reopen"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "page",
     "op": "is",
     "value": 3
    },
    {
     "step": "u",
     "observe": "zoom",
     "op": "is",
     "value": 1.5
    },
    {
     "step": "u",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Rotating the view does not dirty or write",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "rotate view once"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": false
    },
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-PDF-028 Links leave only by safe schemes

```json requirement
{
 "id": "VR-PDF-028",
 "title": "Links leave only by safe schemes",
 "state": "current",
 "statement": "A PDF link opens only an http, https or mailto address outside the document.",
 "sources": [
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 70,
   "kind": "doc",
   "says": "Web navigation allowlisted to http/https; mailto through the OS"
  },
  {
   "path": "CHANGELOG.md",
   "line": 179,
   "kind": "doc",
   "says": "PDF links are clickable"
  },
  {
   "path": "src-tauri/src/native_pdf.rs",
   "line": 11,
   "kind": "code",
   "says": "Links open through the checked opener: http, https, mailto"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "https link opens",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R] >>\nendobj\n5 0 obj\n<< /Length 43 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (LINK) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Link /Rect [70 695 120 715] /Border [0 0 0] /A << /S /URI /URI (https://example.com/) >> >>\nendobj\nxref\n0 11\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000355 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000448 00000 n \ntrailer\n<< /Size 11 /Root 1 0 R >>\nstartxref\n582\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "click LINK"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "opened_urls",
     "op": "is",
     "value": [
      "https://example.com/"
     ]
    }
   ]
  },
  {
   "id": "N1",
   "title": "file link is not opened",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R] >>\nendobj\n5 0 obj\n<< /Length 43 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (LINK) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Link /Rect [70 695 120 715] /Border [0 0 0] /A << /S /URI /URI (file:///C:/Windows/win.ini) >> >>\nendobj\nxref\n0 11\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000355 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000448 00000 n \ntrailer\n<< /Size 11 /Root 1 0 R >>\nstartxref\n588\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "click LINK"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "opened_urls",
     "op": "is",
     "value": []
    }
   ]
  },
  {
   "id": "N2",
   "title": "script link is not run",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R] >>\nendobj\n5 0 obj\n<< /Length 43 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (LINK) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Link /Rect [70 695 120 715] /Border [0 0 0] /A << /S /URI /URI (javascript:app.alert(1)) >> >>\nendobj\nxref\n0 11\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000355 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000448 00000 n \ntrailer\n<< /Size 11 /Root 1 0 R >>\nstartxref\n585\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "click LINK"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "opened_urls",
     "op": "is",
     "value": []
    }
   ]
  }
 ]
}
```

### VR-PDF-029 Large PDFs open

```json requirement
{
 "id": "VR-PDF-029",
 "title": "Large PDFs open",
 "state": "current",
 "statement": "The app opens PDFs larger than the 150 MB document limit by reading them in ranges.",
 "sources": [
  {
   "path": "docs/contracts/pdf.md",
   "line": 110,
   "kind": "contract",
   "says": "PDFs are range-loaded"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 67,
   "kind": "contract",
   "says": "PDF range cap 8 GiB; other binaries 150 MB"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "A 200 MiB PDF is accepted for viewing",
   "given": {
    "state": {
     "big.pdf": "a valid one-page PDF padded to 209715200 bytes with an unreferenced stream"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "pdf_open",
     "inputs": {
      "path": {
       "path": "big.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  }
 ]
}
```

### VR-PDF-030 Peak memory under 1 GiB

```json requirement
{
 "id": "VR-PDF-030",
 "title": "Peak memory under 1 GiB",
 "state": "pending",
 "statement": "The app keeps peak memory below 1 GiB on repeated cycles of the seven-file PDF workload.",
 "sources": [
  {
   "path": "docs/contracts/pdf.md",
   "line": 110,
   "kind": "contract",
   "says": "Target below 1 GiB; status unmet"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 47,
   "kind": "contract",
   "says": "D7: installed memory not qualified"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Repeated seven-file cycles",
   "given": {
    "state": {
     "w1.pdf": "first file of the seven-file workload in the memory investigation document"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "w1.pdf"
      },
      "gestures": [
       "run the 337-action seven-file workload three times"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "peak_memory_bytes",
     "op": "at_most",
     "value": 1073741823
    }
   ]
  }
 ]
}
```

### VR-PDF-031 Mac read-only engine

```json requirement
{
 "id": "VR-PDF-031",
 "title": "Mac read-only engine",
 "state": "disputed",
 "statement": "Which engine displays a read-only PDF on an installed Mac.",
 "sources": [
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 39,
   "kind": "doc",
   "says": "Mac pure reading uses PDFKit; editing switches to PDF.js"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 92,
   "kind": "contract",
   "says": "Mac PDFKit, Windows pdf.js; proposed to keep the split"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 35,
   "kind": "doc",
   "says": "PDFs are read and edited with PDF.js on Mac and Windows"
  }
 ],
 "platforms": [
  "macos"
 ],
 "question": "On an installed Mac, is a read-only PDF shown by the system PDFKit pane (with a hand-off to pdf.js for editing) or by pdf.js like Windows?",
 "cases": []
}
```

### VR-PDF-032 Rearrange and delete pages

```json requirement
{
 "id": "VR-PDF-032",
 "title": "Rearrange and delete pages",
 "state": "current",
 "statement": "The app turns, moves and deletes pages and saves the result.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 182,
   "kind": "doc",
   "says": "Move, turn, delete and extract pages"
  },
  {
   "path": "CHANGELOG.md",
   "line": 25,
   "kind": "doc",
   "says": "Rearrange and extract pages"
  },
  {
   "path": "README.md",
   "line": 19,
   "kind": "doc",
   "says": "Rearrange and extract pages"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Delete the middle page",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "m",
     "action": "pdf_pages",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "layout": [
       {
        "page": 1
       },
       {
        "page": 3
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "m",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "page_texts",
     "op": "is",
     "value": [
      "PAGE-ONE",
      "PAGE-THREE"
     ]
    }
   ]
  },
  {
   "id": "P2",
   "title": "Move the last page first and turn it",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "m",
     "action": "pdf_pages",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "layout": [
       {
        "page": 3,
        "turn": 90
       },
       {
        "page": 1
       },
       {
        "page": 2
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_texts",
     "op": "is",
     "value": [
      "PAGE-THREE",
      "PAGE-ONE",
      "PAGE-TWO"
     ]
    },
    {
     "step": "r",
     "observe": "rotations",
     "op": "is",
     "value": [
      90,
      0,
      0
     ]
    }
   ]
  },
  {
   "id": "N1",
   "title": "A page that does not exist changes nothing",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "m",
     "action": "pdf_pages",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "layout": [
       {
        "page": 9
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "m",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "m",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-033 Extract pages

```json requirement
{
 "id": "VR-PDF-033",
 "title": "Extract pages",
 "state": "current",
 "statement": "The app copies chosen pages, in the chosen order, into a new PDF and leaves the source unchanged.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 182,
   "kind": "doc",
   "says": "Extract pages"
  },
  {
   "path": "CHANGELOG.md",
   "line": 25,
   "kind": "doc",
   "says": "Extract pages"
  },
  {
   "path": "src-tauri/document-workspace/src/tauri_host/pdf_tools.rs",
   "line": 87,
   "kind": "code",
   "says": "New document staged for a new file only"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Pages 3 then 1",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf",
      "b.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "x",
     "action": "pdf_extract",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "pages": [
       3,
       1
      ],
      "target": {
       "path": "b.pdf"
      }
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "page_texts",
     "op": "is",
     "value": [
      "PAGE-THREE",
      "PAGE-ONE"
     ]
    },
    {
     "step": "x",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Page 0 is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf",
      "b.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "x",
     "action": "pdf_extract",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "pages": [
       0
      ],
      "target": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "x",
     "observe": "exists:b.pdf",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-PDF-034 Fill forms

```json requirement
{
 "id": "VR-PDF-034",
 "title": "Fill forms",
 "state": "current",
 "statement": "The app lists AcroForm fields, labels a nameless field with the words beside it, and saves entered values into the PDF.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 181,
   "kind": "doc",
   "says": "Fill AcroForm fields; nameless fields take nearby words"
  },
  {
   "path": "CHANGELOG.md",
   "line": 25,
   "kind": "doc",
   "says": "Fill in forms on the page"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "A value is saved",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R 11 0 R] /DR << /Font << /F1 3 0 R >> >> /DA (/F1 12 Tf 0 g) >> >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R 11 0 R] >>\nendobj\n5 0 obj\n<< /Length 94 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 704 Tm (Full name) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 654 Tm (Email:) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /T (FullName) /Rect [150 696 400 716] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\n11 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [150 646 400 666] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\nxref\n0 12\n0000000000 65535 f \n0000000009 00000 n \n0000000150 00000 n \n0000000207 00000 n \n0000000304 00000 n \n0000000454 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000598 00000 n \n0000000725 00000 n \ntrailer\n<< /Size 12 /Root 1 0 R >>\nstartxref\n838\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "w",
     "action": "pdf_forms_fill",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "values": {
       "FullName": "Ada Lovelace"
      }
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "fields",
     "op": "contains",
     "value": "FullName=Ada Lovelace"
    },
    {
     "step": "r",
     "observe": "page_count",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "B1",
   "title": "The nameless field is labelled from the page",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R 11 0 R] /DR << /Font << /F1 3 0 R >> >> /DA (/F1 12 Tf 0 g) >> >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R 11 0 R] >>\nendobj\n5 0 obj\n<< /Length 94 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 704 Tm (Full name) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 654 Tm (Email:) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /T (FullName) /Rect [150 696 400 716] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\n11 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [150 646 400 666] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\nxref\n0 12\n0000000000 65535 f \n0000000009 00000 n \n0000000150 00000 n \n0000000207 00000 n \n0000000304 00000 n \n0000000454 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000598 00000 n \n0000000725 00000 n \ntrailer\n<< /Size 12 /Root 1 0 R >>\nstartxref\n838\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "l",
     "action": "pdf_forms_list",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 2
    },
    {
     "step": "l",
     "observe": "names",
     "op": "contains",
     "value": "Email"
    }
   ]
  },
  {
   "id": "N1",
   "title": "A PDF without fields lists none",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "l",
     "action": "pdf_forms_list",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "Filling a changed file is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R 11 0 R] /DR << /Font << /F1 3 0 R >> >> /DA (/F1 12 Tf 0 g) >> >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R /Annots [10 0 R 11 0 R] >>\nendobj\n5 0 obj\n<< /Length 94 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 704 Tm (Full name) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 654 Tm (Email:) Tj ET\nendstream\nendobj\n10 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /T (FullName) /Rect [150 696 400 716] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\n11 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [150 646 400 666] /P 4 0 R /DA (/F1 12 Tf 0 g) >>\nendobj\nxref\n0 12\n0000000000 65535 f \n0000000009 00000 n \n0000000150 00000 n \n0000000207 00000 n \n0000000304 00000 n \n0000000454 00000 n \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000000 65535 f \n0000000598 00000 n \n0000000725 00000 n \ntrailer\n<< /Size 12 /Root 1 0 R >>\nstartxref\n838\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    },
    {
     "as": "x",
     "action": "external_write",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
     }
    },
    {
     "as": "w",
     "action": "pdf_forms_fill",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "values": {
       "FullName": "Z"
      },
      "expected_sha256": {
       "from": "i.source_sha256"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "w",
     "observe": "file:a.pdf",
     "op": "is",
     "value": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
    }
   ]
  }
 ]
}
```

### VR-PDF-035 Signed and XFA forms

```json requirement
{
 "id": "VR-PDF-035",
 "title": "Signed and XFA forms",
 "state": "unknown",
 "statement": "The engine is said to refuse filling XFA and signed files.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/tauri_host/pdf_tools.rs",
   "line": 132,
   "kind": "code",
   "says": "XFA and signed files are refused by the engine"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Should ViewRight refuse to fill XFA forms and digitally signed PDFs, and with what message?",
 "cases": []
}
```

### VR-PDF-036 Drawn signature

```json requirement
{
 "id": "VR-PDF-036",
 "title": "Drawn signature",
 "state": "current",
 "statement": "The person can draw a signature and place it on a page; it is saved into the PDF. It is not a cryptographic signature.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 182,
   "kind": "doc",
   "says": "Draw and place a signature"
  },
  {
   "path": "CHANGELOG.md",
   "line": 26,
   "kind": "doc",
   "says": "Draw a signature"
  },
  {
   "path": "docs/pending/PDF-EDITOR-LATER.md",
   "line": 73,
   "kind": "doc",
   "says": "Cryptographic signing is deferred"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Placed signature changes the saved page only",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "g",
     "action": "pdf_sign",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1,
      "rect": [
       300,
       100,
       450,
       150
      ],
      "strokes": "one diagonal stroke"
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "CAR YOU LIST."
    },
    {
     "step": "r",
     "observe": "page_count",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "No digital signature field is claimed",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "g",
     "action": "pdf_sign",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1,
      "rect": [
       300,
       100,
       450,
       150
      ],
      "strokes": "one stroke"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "g",
     "observe": "file:a.pdf",
     "op": "not_contains",
     "value": "/ByteRange"
    }
   ]
  }
 ]
}
```

### VR-PDF-037 Redaction removes content

```json requirement
{
 "id": "VR-PDF-037",
 "title": "Redaction removes content",
 "state": "current",
 "statement": "Redacting an area removes the content under it from the saved file, not only from view.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 274,
   "kind": "doc",
   "says": "Scoped editing includes redaction; Mac checks pass"
  },
  {
   "path": "PRODUCT.md",
   "line": 217,
   "kind": "doc",
   "says": "Redaction exists but is not yet in published versions"
  },
  {
   "path": "src-tauri/document-workspace/src/tauri_host/pdf_tools.rs",
   "line": 195,
   "kind": "code",
   "says": "Saved file is read back to check nothing remains under the area"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Redacted words are gone from the bytes",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 101 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (SECRET-4711) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (PUBLIC-NOTE) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n490\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "d",
     "action": "pdf_redact",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "areas": [
       {
        "page": 1,
        "rect": [
         68,
         694,
         200,
         716
        ]
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "d",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "not_contains",
     "value": "SECRET-4711"
    },
    {
     "step": "d",
     "observe": "file:a.pdf",
     "op": "not_contains",
     "value": "SECRET-4711"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Content outside the area stays",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 101 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (SECRET-4711) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (PUBLIC-NOTE) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n490\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "d",
     "action": "pdf_redact",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "areas": [
       {
        "page": 1,
        "rect": [
         68,
         694,
         200,
         716
        ]
       }
      ]
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "PUBLIC-NOTE"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Stale source is not redacted over",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 101 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (SECRET-4711) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (PUBLIC-NOTE) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n490\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "pdf_inspect",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 1
     }
    },
    {
     "as": "x",
     "action": "external_write",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
     }
    },
    {
     "as": "d",
     "action": "pdf_redact",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "areas": [
       {
        "page": 1,
        "rect": [
         68,
         694,
         200,
         716
        ]
       }
      ],
      "expected_sha256": {
       "from": "i.source_sha256"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "d",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "d",
     "observe": "file:a.pdf",
     "op": "is",
     "value": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 89 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (TOTAL) Tj ET\nBT /F1 12 Tf 1 0 0 1 72 600 Tm (TOTAL) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n477\n%%EOF\n"
    }
   ]
  }
 ]
}
```

### VR-PDF-038 Features not offered

```json requirement
{
 "id": "VR-PDF-038",
 "title": "Features not offered",
 "state": "current",
 "statement": "The app offers no paragraph reflow, page insert, image or vector object editing, or PDF replace-all.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 185,
   "kind": "doc",
   "says": "Not built list"
  },
  {
   "path": "README.md",
   "line": 36,
   "kind": "doc",
   "says": "No reflow, page insert, object editing"
  },
  {
   "path": "docs/pending/PDF-EDITOR-LATER.md",
   "line": 77,
   "kind": "doc",
   "says": "Replace-all deferred"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "No such controls in edit mode",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "Edit PDF"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "controls",
     "op": "not_contains",
     "value": "Insert page"
    },
    {
     "step": "u",
     "observe": "controls",
     "op": "not_contains",
     "value": "Replace all"
    },
    {
     "step": "u",
     "observe": "controls",
     "op": "not_contains",
     "value": "Reflow"
    }
   ]
  }
 ]
}
```

### VR-PDF-039 Print

```json requirement
{
 "id": "VR-PDF-039",
 "title": "Print",
 "state": "current",
 "statement": "The app prints a PDF.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 160,
   "kind": "doc",
   "says": "Print"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 24,
   "kind": "doc",
   "says": "Printing preserved"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Print offers the document",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-ONE) Tj ET\nendstream\nendobj\n6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R >>\nendobj\n7 0 obj\n<< /Length 47 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-TWO) Tj ET\nendstream\nendobj\n8 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 9 0 R >>\nendobj\n9 0 obj\n<< /Length 49 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE-THREE) Tj ET\nendstream\nendobj\nxref\n0 10\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000127 00000 n \n0000000224 00000 n \n0000000350 00000 n \n0000000447 00000 n \n0000000573 00000 n \n0000000670 00000 n \n0000000796 00000 n \ntrailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n895\n%%EOF\n"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "press Ctrl/Cmd+P"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "controls",
     "op": "contains",
     "value": "Print"
    },
    {
     "step": "u",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-040 Manual text recognition

```json requirement
{
 "id": "VR-PDF-040",
 "title": "Manual text recognition",
 "state": "current",
 "statement": "The app recognises text on scanned pages, one page or the whole document, on request, and shows it as selectable, searchable text; it works from the first click.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 163,
   "kind": "doc",
   "says": "Manual per-page and whole-document OCR"
  },
  {
   "path": "CHANGELOG.md",
   "line": 67,
   "kind": "doc",
   "says": "Works from the first click"
  },
  {
   "path": "CHANGELOG.md",
   "line": 68,
   "kind": "doc",
   "says": "Large pages are no longer refused"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Words in a page image are recognised",
   "given": {
    "state": {
     "p.png": "PNG 1200x300, 'HELLO 2027' in 96 px black sans-serif on white"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "ocr_page",
     "inputs": {
      "image": {
       "path": "p.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "o",
     "observe": "lines",
     "op": "contains",
     "value": "HELLO 2027"
    }
   ]
  },
  {
   "id": "N1",
   "title": "A blank page yields no lines",
   "given": {
    "state": {
     "p.png": "plain white PNG 600x800"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "ocr_page",
     "inputs": {
      "image": {
       "path": "p.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "o",
     "observe": "line_count",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "Bytes that are not an image are refused",
   "given": {
    "files": [
     {
      "name": "p.png",
      "text": "not an image"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "ocr_page",
     "inputs": {
      "image": {
       "path": "p.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B1",
   "title": "A very large scanned page works on the first click",
   "given": {
    "state": {
     "a.pdf": "one scanned page with MediaBox 3000x4000 points showing HELLO",
     "first_recognition_after_launch": true
    }
   },
   "when": [
    {
     "as": "o",
     "action": "pdf_ocr",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "scope": "page"
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "o",
     "observe": "recognised_text",
     "op": "contains",
     "value": "HELLO"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Recognised words are found by Find, file untouched",
   "given": {
    "state": {
     "a.pdf": "two scanned pages showing HELLO"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "pdf_ocr",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "scope": "document"
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "searchable_matches",
     "op": "at_least",
     "value": 1
    },
    {
     "step": "o",
     "observe": "file:a.pdf",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-PDF-041 Recognition bounds

```json requirement
{
 "id": "VR-PDF-041",
 "title": "Recognition bounds",
 "state": "current",
 "statement": "One recognition runs at a time, a page image over 32 MiB is refused, and a recognition or availability probe is abandoned after 90 seconds.",
 "sources": [
  {
   "path": "docs/contracts/pdf.md",
   "line": 108,
   "kind": "contract",
   "says": "One recogniser; 32 MiB; 90 s per call and probe"
  },
  {
   "path": "src-tauri/document-workspace/src/tauri_host/ocr.rs",
   "line": 3,
   "kind": "code",
   "says": "Size limit and single slot owned by rightkit-ocr"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "One byte over 32 MiB is refused",
   "given": {
    "files": [
     {
      "name": "p.png",
      "fill": "A",
      "bytes": 33554433
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "ocr_page",
     "inputs": {
      "image": {
       "path": "p.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B2",
   "title": "A hung recogniser is given up",
   "given": {
    "state": {
     "recogniser": "never answers",
     "deadline_seconds": 90,
     "p.png": "small page image"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "ocr_page",
     "inputs": {
      "image": {
       "path": "p.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  }
 ]
}
```

### VR-PDF-042 No recognise button without a backend

```json requirement
{
 "id": "VR-PDF-042",
 "title": "No recognise button without a backend",
 "state": "current",
 "statement": "If the machine has no usable recognition backend the app reports it unavailable and shows no recognise button.",
 "sources": [
  {
   "path": "docs/contracts/pdf.md",
   "line": 108,
   "kind": "contract",
   "says": "ocrAvailable false and no button"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Backend absent",
   "given": {
    "state": {
     "recognition_backend": "absent"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "ocr_available",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "a",
     "observe": "available",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "No button",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "recognition_backend": "absent"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "pdf_ui",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "gestures": [
       "open"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "controls",
     "op": "not_contains",
     "value": "Recognise text"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Backend present",
   "given": {
    "state": {
     "recognition_backend": "present"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "ocr_available",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "available",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-PDF-043 Logs carry no content

```json requirement
{
 "id": "VR-PDF-043",
 "title": "Logs carry no content",
 "state": "current",
 "statement": "PDF save and recognition diagnostics contain no document text, document path or recognised text.",
 "sources": [
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 784,
   "kind": "doc",
   "says": "Logs include code/page/strategy, no document text"
  },
  {
   "path": "docs/contracts/pdf.md",
   "line": 108,
   "kind": "contract",
   "says": "No path, environment value or recognised text"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "A failed edit logs no text",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n5 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf 1 0 0 1 72 700 Tm (CAR YOU LIST.) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \n0000000338 00000 n \ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n440\n%%EOF\n"
     }
    ],
    "state": {
     "granted": [
      "a.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "s",
     "action": "pdf_save",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "edits": [
       {
        "op": "replace",
        "page": 1,
        "find": "CAR YOU LIST.",
        "text": "ZQX-PRIVATE-WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW"
       }
      ]
     }
    },
    {
     "as": "l",
     "action": "read_logs",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "text",
     "op": "not_contains",
     "value": "ZQX-PRIVATE"
    },
    {
     "step": "l",
     "observe": "text",
     "op": "not_contains",
     "value": "CAR YOU LIST."
    }
   ]
  },
  {
   "id": "N2",
   "title": "Recognition logs no recognised words",
   "given": {
    "state": {
     "p.png": "PNG showing ZEBRAWORD"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "ocr_page",
     "inputs": {
      "image": {
       "path": "p.png"
      }
     }
    },
    {
     "as": "l",
     "action": "read_logs",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "text",
     "op": "not_contains",
     "value": "ZEBRAWORD"
    }
   ]
  }
 ]
}
```

### VR-PDF-044 Make a scan searchable

```json requirement
{
 "id": "VR-PDF-044",
 "title": "Make a scan searchable",
 "state": "current",
 "statement": "The app can save recognised text into a scanned PDF as an invisible text layer, without changing how the page looks.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 26,
   "kind": "doc",
   "says": "Make scanned pages searchable"
  },
  {
   "path": "src-tauri/document-workspace/src/tauri_host/pdf_tools.rs",
   "line": 210,
   "kind": "code",
   "says": "Recognised lines written as invisible text layer"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Saved copy extracts the words",
   "given": {
    "state": {
     "a.pdf": "one scanned page showing HELLO, no text layer",
     "granted": [
      "a.pdf",
      "b.pdf"
     ]
    }
   },
   "when": [
    {
     "as": "m",
     "action": "pdf_make_searchable",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "target": {
       "path": "b.pdf"
      }
     }
    },
    {
     "as": "r",
     "action": "pdf_read",
     "inputs": {
      "path": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "m",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "HELLO"
    },
    {
     "step": "r",
     "observe": "page_count",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-PDF-045 Where the searchable layer goes

```json requirement
{
 "id": "VR-PDF-045",
 "title": "Where the searchable layer goes",
 "state": "unknown",
 "statement": "Whether making a scan searchable may overwrite the original.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/tauri_host/pdf_tools.rs",
   "line": 210,
   "kind": "code",
   "says": "Layer staged like other tool saves"
  },
  {
   "path": "docs/PDF-EDITOR-NOW.md",
   "line": 27,
   "kind": "doc",
   "says": "Only automatic persistent OCR layers for untouched text are deferred"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Does 'make searchable' write over the original PDF or only into a new file the person chooses?",
 "cases": []
}
```

### VR-PDF-046 Merging another PDF

```json requirement
{
 "id": "VR-PDF-046",
 "title": "Merging another PDF",
 "state": "unknown",
 "statement": "The page organiser can take pages from a second PDF.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/tauri_host/pdf_tools.rs",
   "line": 45,
   "kind": "code",
   "says": "merge_path: PDF to merge in"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Is merging another PDF into the open one a ViewRight feature? No document says so (page insert is listed as not built).",
 "cases": []
}
```
