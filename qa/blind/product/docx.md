# DOCX

The DOCX subsystem opens a Word file as pages, lets the person edit, search, print and save it, and falls back to
read-only text when pages do not render. The OOXML engine is the EigenPal editor (1.9.0), now taken as the
`@rightkit/docx-editor` package (`docs/EIGENPAL_UPGRADE.md` supersedes the vendored-tree text of the 29 October
contract). DOCX stays Experimental.

Conventions in cases: `.docx` fixtures given as base64 are minimal real packages. A fixture described in `state`
must be built by the runner. `write_document_bytes` is the byte save under the editor.

## Actions

```json actions
[
 {
  "name": "docx_open",
  "means": "Open a Word file in the app",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "mode": "view or edit",
   "editor_mounted": "true/false",
   "shows_text": "text on the painted pages",
   "fallback_shown": "true/false: the extracted-text overlay",
   "labels": "labels visible on the document surface",
   "events": "diagnostic event names logged",
   "network_requests": "addresses requested",
   "message": "text shown"
  },
  "interface": "window"
 },
 {
  "name": "docx_ui",
  "means": "Drive the open Word document: gestures in order",
  "inputs": {
   "path": "file",
   "gestures": "ordered gestures in words"
  },
  "answers": {
   "mode": "view or edit",
   "dirty": "true/false",
   "shows_text": "text on the pages",
   "writes": "file writes",
   "zoom": "zoom factor",
   "close_prompted": "true/false",
   "message": "text shown",
   "controls": "controls offered",
   "print_text": "text handed to printing",
   "events": "diagnostic event names"
  },
  "interface": "window"
 },
 {
  "name": "docx_read",
  "means": "Read a Word file from disk with an independent reader",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "text": "paragraph texts joined by newline",
   "paragraphs": "list of paragraph texts"
  },
  "interface": "internal"
 },
 {
  "name": "docx_find",
  "means": "Find or replace in the open document",
  "inputs": {
   "path": "file",
   "query": "text or pattern",
   "regex": "true/false",
   "replace_with": "replacement; absent = find only",
   "mode": "view or edit"
  },
  "answers": {
   "match_count": "matches",
   "replace_offered": "true/false",
   "shows_text": "text after the action"
  },
  "interface": "window"
 },
 {
  "name": "read_document",
  "means": "Open request the app answers for a granted file",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "format": "format",
   "has_stream": "true/false: a byte stream is offered"
  },
  "interface": "internal"
 },
 {
  "name": "write_document_bytes",
  "means": "Save document bytes over a path",
  "inputs": {
   "path": "target",
   "content": "new bytes as text",
   "expected_sha256": "digest the edit started from"
  },
  "answers": {
   "source_sha256": "digest of the written bytes"
  },
  "interface": "internal"
 },
 {
  "name": "docx_new",
  "means": "New DOCX, then Save",
  "inputs": {
   "target": "file to save to",
   "gestures": "anything typed before saving"
  },
  "answers": {
   "opened": "true/false",
   "editor_mounted": "true/false"
  },
  "interface": "window"
 },
 {
  "name": "open_in_office",
  "means": "Open a file in Microsoft Word and in LibreOffice",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "repair_prompt": "true/false",
   "text": "document text"
  },
  "interface": "internal"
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
 }
]
```

## Requirements

### VR-DOCX-001 Opens as pages, for reading

```json requirement
{
 "id": "VR-DOCX-001",
 "title": "Opens as pages, for reading",
 "state": "current",
 "statement": "The app opens a Word file as painted pages for reading, and editing begins only after Edit.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 13,
   "kind": "contract",
   "says": "Open a Word file, show it as pages"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 34,
   "kind": "doc",
   "says": "Files open for reading; one Edit button"
  },
  {
   "path": "CHANGELOG.md",
   "line": 77,
   "kind": "doc",
   "says": "Typing works after pressing Edit"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Pages show the text, read-only",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "editor_mounted",
     "op": "is",
     "value": true
    },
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
     "value": "Hello Word"
    },
    {
     "step": "o",
     "observe": "file:a.docx",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Typing before Edit changes nothing",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "click after Hello Word",
       "type XYZ"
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
     "observe": "shows_text",
     "op": "not_contains",
     "value": "XYZ"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Typing works after Edit",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "click after Hello Word",
       "type XYZ"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "shows_text",
     "op": "contains",
     "value": "XYZ"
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
    }
   ]
  }
 ]
}
```

### VR-DOCX-002 Save writes DOCX bytes

```json requirement
{
 "id": "VR-DOCX-002",
 "title": "Save writes DOCX bytes",
 "state": "current",
 "statement": "Save and Save As write the editor's document as DOCX to the chosen file.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 84,
   "kind": "contract",
   "says": "Save writes exactly what the editor serialised, through the broker"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 200,
   "kind": "doc",
   "says": "Save and Save As through Rust document IO"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Edit, save, read back",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "click after Hello Word",
       "type  again",
       "Save"
      ]
     }
    },
    {
     "as": "r",
     "action": "docx_read",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "Hello Word again"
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
   "title": "Save As leaves the source",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "click after Hello Word",
       "type  copy",
       "Save As b.docx"
      ]
     }
    },
    {
     "as": "r",
     "action": "docx_read",
     "inputs": {
      "path": {
       "path": "b.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "Hello Word copy"
    },
    {
     "step": "u",
     "observe": "file:a.docx",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Ungranted target is refused",
   "given": {
    "state": {
     "granted": []
    }
   },
   "when": [
    {
     "as": "w",
     "action": "write_document_bytes",
     "inputs": {
      "path": {
       "path": "b.docx"
      },
      "content": "PK-new"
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
     "observe": "exists:b.docx",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B1",
   "title": "Bytes arrive unchanged",
   "given": {
    "state": {
     "granted": [
      "b.docx"
     ]
    }
   },
   "when": [
    {
     "as": "w",
     "action": "write_document_bytes",
     "inputs": {
      "path": {
       "path": "b.docx"
      },
      "content": "PK\u0003\u0004 exact bytes\n"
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
     "step": "w",
     "observe": "file:b.docx",
     "op": "is",
     "value": "PK\u0003\u0004 exact bytes\n"
    }
   ]
  }
 ]
}
```

### VR-DOCX-003 Failed save keeps file and edits

```json requirement
{
 "id": "VR-DOCX-003",
 "title": "Failed save keeps file and edits",
 "state": "current",
 "statement": "If a save fails, the file on disk is unchanged and the tab stays dirty.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 84,
   "kind": "contract",
   "says": "Atomic write; on failure unchanged and still dirty"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "The write fails",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ],
    "state": {
     "fault": "replacing a.docx fails (the operating system refuses the final rename)"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "click after Hello Word",
       "type Z",
       "Save"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "file:a.docx",
     "op": "unchanged"
    },
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-DOCX-004 Changed file never overwritten silently

```json requirement
{
 "id": "VR-DOCX-004",
 "title": "Changed file never overwritten silently",
 "state": "current",
 "statement": "If the Word file changed on disk since it was opened, the app does not overwrite it without asking.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 61,
   "kind": "doc",
   "says": "A file changed by another program is no longer overwritten; the app asks first"
  },
  {
   "path": "src-tauri/document-workspace/src/tauri_host/document_io.rs",
   "line": 50,
   "kind": "code",
   "says": "A save may carry the digest; a changed file is left as is"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Stale digest is refused",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ],
    "state": {
     "granted": [
      "a.docx"
     ]
    }
   },
   "when": [
    {
     "as": "o",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    },
    {
     "as": "x",
     "action": "external_write",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "text": "theirs"
     }
    },
    {
     "as": "w",
     "action": "write_document_bytes",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "content": "mine",
      "expected_sha256": "0000000000000000000000000000000000000000000000000000000000000000"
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
     "observe": "file:a.docx",
     "op": "is",
     "value": "theirs"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Closing the question does not mean keep mine",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "type Q",
       "another program rewrites a.docx with the text theirs",
       "Save",
       "dismiss the question"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "writes",
     "op": "is",
     "value": 0
    },
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-DOCX-005 Dirty marker and close prompt

```json requirement
{
 "id": "VR-DOCX-005",
 "title": "Dirty marker and close prompt",
 "state": "current",
 "statement": "Edits mark the tab dirty; toolbar, menu, Ctrl/Cmd+S and the close dialog all save; a clean tab closes without a prompt.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 86,
   "kind": "contract",
   "says": "Dirty and close behaviour"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Closing a dirty tab asks, Save writes",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "click after Hello Word",
       "type !",
       "close tab",
       "choose Save"
      ]
     }
    },
    {
     "as": "r",
     "action": "docx_read",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "close_prompted",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "Hello Word!"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Clean tab closes silently",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "close tab"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "close_prompted",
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
   "id": "P2",
   "title": "Shortcut saves",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "click after Hello Word",
       "type ?",
       "press Ctrl/Cmd+S"
      ]
     }
    },
    {
     "as": "r",
     "action": "docx_read",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "Hello Word?"
    },
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-DOCX-006 Container size limit

```json requirement
{
 "id": "VR-DOCX-006",
 "title": "Container size limit",
 "state": "current",
 "statement": "The app refuses to open a DOCX over 150 MB and the editor never mounts.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 82,
   "kind": "contract",
   "says": "Over 150 MB refused before expansion"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "200 MiB file refused",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "fill": "P",
      "bytes": 209715200
     }
    ],
    "state": {
     "granted": [
      "a.docx"
     ]
    }
   },
   "when": [
    {
     "as": "o",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "a.docx"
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
    },
    {
     "step": "o",
     "observe": "reason",
     "op": "is",
     "value": "DocumentTooLarge"
    }
   ]
  },
  {
   "id": "P1",
   "title": "A small file is accepted with a stream",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ],
    "state": {
     "granted": [
      "a.docx"
     ]
    }
   },
   "when": [
    {
     "as": "o",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "a.docx"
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
     "observe": "format",
     "op": "is",
     "value": "docx"
    },
    {
     "step": "o",
     "observe": "has_stream",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-DOCX-007 Zip expansion budget

```json requirement
{
 "id": "VR-DOCX-007",
 "title": "Zip expansion budget",
 "state": "current",
 "statement": "The app refuses, with a message and before unpacking, a DOCX with more than 20,000 entries, any part over 256 MiB, more than 512 MiB in total, or a ratio over 200:1 once unpacked size passes 64 MiB.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 82,
   "kind": "contract",
   "says": "Bounded open"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 61,
   "kind": "contract",
   "says": "Budget values read from the ZIP central directory"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "20,001 entries",
   "given": {
    "state": {
     "a.docx": "valid small DOCX plus empty parts, 20001 ZIP entries in all"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "editor_mounted",
     "op": "is",
     "value": false
    },
    {
     "step": "o",
     "observe": "message",
     "op": "is_not",
     "value": ""
    }
   ]
  },
  {
   "id": "B1",
   "title": "Exactly 20,000 entries",
   "given": {
    "state": {
     "a.docx": "valid small DOCX plus empty parts, 20000 ZIP entries in all"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "editor_mounted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N2",
   "title": "One part over 256 MiB",
   "given": {
    "state": {
     "a.docx": "DOCX whose central directory declares one part of 268435457 bytes, ratio under 200:1"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "editor_mounted",
     "op": "is",
     "value": false
    },
    {
     "step": "o",
     "observe": "message",
     "op": "is_not",
     "value": ""
    }
   ]
  },
  {
   "id": "N3",
   "title": "Total over 512 MiB",
   "given": {
    "state": {
     "a.docx": "DOCX with three parts of 180 MiB each (declared), ratio under 200:1"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "editor_mounted",
     "op": "is",
     "value": false
    },
    {
     "step": "o",
     "observe": "message",
     "op": "is_not",
     "value": ""
    }
   ]
  },
  {
   "id": "N4",
   "title": "High ratio past 64 MiB",
   "given": {
    "state": {
     "a.docx": "DOCX unpacking to 70 MiB of zeros, compressed under 100 KiB"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "editor_mounted",
     "op": "is",
     "value": false
    },
    {
     "step": "o",
     "observe": "message",
     "op": "is_not",
     "value": ""
    }
   ]
  },
  {
   "id": "B2",
   "title": "High ratio below 64 MiB is allowed",
   "given": {
    "state": {
     "a.docx": "valid DOCX whose padding part is 32 MiB of zeros, ratio over 200:1"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "editor_mounted",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-DOCX-008 Experimental label when editing

```json requirement
{
 "id": "VR-DOCX-008",
 "title": "Experimental label when editing",
 "state": "current",
 "statement": "The editing toolbar of a Word document shows an Experimental label.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 88,
   "kind": "contract",
   "says": "DOCX stays labelled Experimental"
  },
  {
   "path": "CHANGELOG.md",
   "line": 74,
   "kind": "doc",
   "says": "Editing a Word file is marked Experimental"
  },
  {
   "path": "PRODUCT.md",
   "line": 111,
   "kind": "doc",
   "says": "Experimental is policy"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Label in edit mode",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "controls",
     "op": "contains",
     "value": "Experimental"
    }
   ]
  }
 ]
}
```

### VR-DOCX-009 Experimental label in read mode

```json requirement
{
 "id": "VR-DOCX-009",
 "title": "Experimental label in read mode",
 "state": "pending",
 "statement": "A Word document being read (not edited) also shows the Experimental label.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 88,
   "kind": "contract",
   "says": "Owner chat: show it in read mode too"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 56,
   "kind": "contract",
   "says": "D18: hidden in read mode"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Label while reading",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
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
     "observe": "labels",
     "op": "contains",
     "value": "Experimental"
    }
   ]
  }
 ]
}
```

### VR-DOCX-010 Blank-render fallback

```json requirement
{
 "id": "VR-DOCX-010",
 "title": "Blank-render fallback",
 "state": "current",
 "statement": "When the page renderer paints no page or only empty pages, the app shows the document's extracted text read-only.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 203,
   "kind": "doc",
   "says": "Read-only extracted-text fallback"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 90,
   "kind": "contract",
   "says": "Overlay appears when no page painted or pages are empty"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Renderer paints nothing",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ],
    "state": {
     "page_renderer": "paints empty pages"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "fallback_shown",
     "op": "is",
     "value": true
    },
    {
     "step": "o",
     "observe": "shows_text",
     "op": "contains",
     "value": "Hello Word"
    },
    {
     "step": "o",
     "observe": "events",
     "op": "contains",
     "value": "docx:blank-render"
    },
    {
     "step": "o",
     "observe": "file:a.docx",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "A painted Latin document has no overlay",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "fallback_shown",
     "op": "is",
     "value": false
    },
    {
     "step": "o",
     "observe": "events",
     "op": "not_contains",
     "value": "docx:blank-render"
    }
   ]
  }
 ]
}
```

### VR-DOCX-011 No fallback over CJK that rendered

```json requirement
{
 "id": "VR-DOCX-011",
 "title": "No fallback over CJK that rendered",
 "state": "pending",
 "statement": "The app never shows the blank-page overlay for a document whose text rendered, whatever its script.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 90,
   "kind": "contract",
   "says": "Fallback is for failed renders only (proposed)"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 45,
   "kind": "contract",
   "says": "D7: CJK documents probably show the panel even when rendered"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Chinese text",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXv2iKPzZAAAA2QAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPuS9oOWlveS4lueVjDwvdzp0PjwvdzpyPjwvdzpwPjwvdzpib2R5Pjwvdzpkb2N1bWVudD5QSwECFAAUAAAAAAAAACFezFSMEJwBAACcAQAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUABQAAAAAAAAAIV42V97cGAEAABgBAAALAAAAAAAAAAAAAACAAc0BAABfcmVscy8ucmVsc1BLAQIUABQAAAAAAAAAIV79oij82QAAANkAAAARAAAAAAAAAAAAAACAAQ4DAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAwADALkAAAAWBAAAAAA="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "fallback_shown",
     "op": "is",
     "value": false
    },
    {
     "step": "o",
     "observe": "shows_text",
     "op": "contains",
     "value": "\u4f60\u597d\u4e16\u754c"
    }
   ]
  },
  {
   "id": "B2",
   "title": "One Japanese character among English",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXiAkLF7eAAAA3gAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkludm9pY2UgdG90YWwg5YaGPC93OnQ+PC93OnI+PC93OnA+PC93OmJvZHk+PC93OmRvY3VtZW50PlBLAQIUABQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAAAAAAAAAAACAAQAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQAFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAAAAAAAAAAAAAIABzQEAAF9yZWxzLy5yZWxzUEsBAhQAFAAAAAAAAAAhXiAkLF7eAAAA3gAAABEAAAAAAAAAAAAAAIABDgMAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAADAAMAuQAAABsEAAAAAA=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "fallback_shown",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-DOCX-012 No font requests to the network

```json requirement
{
 "id": "VR-DOCX-012",
 "title": "No font requests to the network",
 "state": "current",
 "statement": "Opening or editing a Word file makes no network request for fonts.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 92,
   "kind": "contract",
   "says": "No network request for fonts"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Uninstalled Google font named",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXmcpDSf4AAAA+AAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzpyUHI+PHc6ckZvbnRzIHc6YXNjaWk9IkxvYnN0ZXIiIHc6aEFuc2k9IkxvYnN0ZXIiLz48L3c6clByPjx3OnQ+SGk8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFeZykNJ/gAAAD4AAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAANQQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "network_requests",
     "op": "is",
     "value": []
    }
   ]
  }
 ]
}
```

### VR-DOCX-013 Find and Replace

```json requirement
{
 "id": "VR-DOCX-013",
 "title": "Find and Replace",
 "state": "current",
 "statement": "Find works on the Word pages, with patterns; Replace and Replace all work when editing and are not offered when reading.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 202,
   "kind": "doc",
   "says": "Shared Find/Replace provider"
  },
  {
   "path": "PRODUCT.md",
   "line": 164,
   "kind": "doc",
   "says": "DOCX find, replace, regex"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 64,
   "kind": "contract",
   "says": "Replace off in read-only mode"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Replace all in edit mode",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXvKUwzPfAAAA3wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPmNhdCBzYXQgb24gdGhlIGNhdDwvdzp0PjwvdzpyPjwvdzpwPjwvdzpib2R5Pjwvdzpkb2N1bWVudD5QSwECFAAUAAAAAAAAACFezFSMEJwBAACcAQAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUABQAAAAAAAAAIV42V97cGAEAABgBAAALAAAAAAAAAAAAAACAAc0BAABfcmVscy8ucmVsc1BLAQIUABQAAAAAAAAAIV7ylMMz3wAAAN8AAAARAAAAAAAAAAAAAACAAQ4DAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAwADALkAAAAcBAAAAAA="
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "docx_find",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "query": "cat",
      "replace_with": "dog",
      "mode": "edit"
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "shows_text",
     "op": "contains",
     "value": "dog sat on the dog"
    },
    {
     "step": "f",
     "observe": "shows_text",
     "op": "not_contains",
     "value": "cat"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Pattern find",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXrZ7fLHrAAAA6wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPklOVi0xMDEgYW5kIElOVi0yMDIsIG5vdCBJTlYteDwvdzp0PjwvdzpyPjwvdzpwPjwvdzpib2R5Pjwvdzpkb2N1bWVudD5QSwECFAAUAAAAAAAAACFezFSMEJwBAACcAQAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUABQAAAAAAAAAIV42V97cGAEAABgBAAALAAAAAAAAAAAAAACAAc0BAABfcmVscy8ucmVsc1BLAQIUABQAAAAAAAAAIV62e3yx6wAAAOsAAAARAAAAAAAAAAAAAACAAQ4DAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAwADALkAAAAoBAAAAAA="
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "docx_find",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "query": "INV-\\d{3}",
      "regex": true,
      "mode": "view"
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
   "title": "No Replace while reading",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXvKUwzPfAAAA3wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPmNhdCBzYXQgb24gdGhlIGNhdDwvdzp0PjwvdzpyPjwvdzpwPjwvdzpib2R5Pjwvdzpkb2N1bWVudD5QSwECFAAUAAAAAAAAACFezFSMEJwBAACcAQAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUABQAAAAAAAAAIV42V97cGAEAABgBAAALAAAAAAAAAAAAAACAAc0BAABfcmVscy8ucmVsc1BLAQIUABQAAAAAAAAAIV7ylMMz3wAAAN8AAAARAAAAAAAAAAAAAACAAQ4DAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAwADALkAAAAcBAAAAAA="
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "docx_find",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "query": "cat",
      "mode": "view"
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "replace_offered",
     "op": "is",
     "value": false
    },
    {
     "step": "f",
     "observe": "match_count",
     "op": "is",
     "value": 2
    },
    {
     "step": "f",
     "observe": "file:a.docx",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-DOCX-014 Editing tools

```json requirement
{
 "id": "VR-DOCX-014",
 "title": "Editing tools",
 "state": "current",
 "statement": "The app's own toolbar and menus offer formatting, undo, redo, page setup, table, image, page break and table of contents, with zoom held between 50% and 200%.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 63,
   "kind": "contract",
   "says": "Command bridge intents; zoom clamp 0.5-2"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 76,
   "kind": "contract",
   "says": "ViewRight owns toolbar and menus"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Undo and redo",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "click after Hello Word",
       "type Z",
       "undo",
       "redo"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "shows_text",
     "op": "contains",
     "value": "Hello WordZ"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Zoom in stops at 200%",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "zoom in twenty times"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "zoom",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "B2",
   "title": "Zoom out stops at 50%",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "zoom out twenty times"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "zoom",
     "op": "is",
     "value": 0.5
    }
   ]
  }
 ]
}
```

### VR-DOCX-015 Print and Save as PDF

```json requirement
{
 "id": "VR-DOCX-015",
 "title": "Print and Save as PDF",
 "state": "current",
 "statement": "The app prints a Word document from its pages and can save it as PDF.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 13,
   "kind": "contract",
   "says": "Print it"
  },
  {
   "path": "CHANGELOG.md",
   "line": 30,
   "kind": "doc",
   "says": "Word: Save as PDF"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 65,
   "kind": "contract",
   "says": "Print markup built from painted pages"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Print carries the text",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ]
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "print"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "print_text",
     "op": "contains",
     "value": "Hello Word"
    },
    {
     "step": "u",
     "observe": "events",
     "op": "not_contains",
     "value": "print:failed:docx"
    },
    {
     "step": "u",
     "observe": "file:a.docx",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-DOCX-016 Review content is visible

```json requirement
{
 "id": "VR-DOCX-016",
 "title": "Review content is visible",
 "state": "current",
 "statement": "Comments, tracked changes, headers and footers of a Word file are shown.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 30,
   "kind": "doc",
   "says": "Comments, tracked changes, headers and footers in view"
  },
  {
   "path": "README.md",
   "line": 18,
   "kind": "doc",
   "says": "Same, editing experimental"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Tracked insertion is shown",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXhESOhk8AQAAPAEAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkJhc2UgPC93OnQ+PC93OnI+PHc6aW5zIHc6aWQ9IjEiIHc6YXV0aG9yPSJSIiB3OmRhdGU9IjIwMjctMDEtMDFUMDA6MDA6MDBaIj48dzpyPjx3OnQ+QURERUQtQlktUkVWSUVXRVI8L3c6dD48L3c6cj48L3c6aW5zPjwvdzpwPjwvdzpib2R5Pjwvdzpkb2N1bWVudD5QSwECFAAUAAAAAAAAACFezFSMEJwBAACcAQAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUABQAAAAAAAAAIV42V97cGAEAABgBAAALAAAAAAAAAAAAAACAAc0BAABfcmVscy8ucmVsc1BLAQIUABQAAAAAAAAAIV4REjoZPAEAADwBAAARAAAAAAAAAAAAAACAAQ4DAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAwADALkAAAB5BAAAAAA="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "docx_open",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "shows_text",
     "op": "contains",
     "value": "ADDED-BY-REVIEWER"
    }
   ]
  }
 ]
}
```

### VR-DOCX-017 Lists started in the app open in Word

```json requirement
{
 "id": "VR-DOCX-017",
 "title": "Lists started in the app open in Word",
 "state": "current",
 "statement": "A list started in a Word file keeps its bullets or numbers when opened in Word and never takes over the style of a list already in the file.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 38,
   "kind": "doc",
   "says": "Lists keep bullets or numbers in Word"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "New bullet list",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "base64": "UEsDBBQAAAAAAAAAIV7MVIwQnAEAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAhXjZX3twYAQAAGAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAAAAhXq3tzozXAAAA1wAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04Ij8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0IHhtbDpzcGFjZT0icHJlc2VydmUiPkhlbGxvIFdvcmQ8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQAFAAAAAAAAAAhXsxUjBCcAQAAnAEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAAUAAAAAAAAACFeNlfe3BgBAAAYAQAACwAAAAAAAAAAAAAAgAHNAQAAX3JlbHMvLnJlbHNQSwECFAAUAAAAAAAAACFere3OjNcAAADXAAAAEQAAAAAAAAAAAAAAgAEOAwAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAAFAQAAAAA"
     }
    ],
    "state": {
     "check": "the paragraph 'item' is bulleted in Word"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "click after Hello Word",
       "press Enter",
       "start bullet list",
       "type item",
       "Save"
      ]
     }
    },
    {
     "as": "w",
     "action": "open_in_office",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "repair_prompt",
     "op": "is",
     "value": false
    },
    {
     "step": "w",
     "observe": "text",
     "op": "contains",
     "value": "item"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Existing numbered list keeps its style",
   "given": {
    "state": {
     "a.docx": "DOCX with a numbered list of two items",
     "check": "the two existing items stay numbered 1 and 2"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "gestures": [
       "Edit",
       "add a paragraph after the numbered list",
       "start bullet list",
       "type extra",
       "Save"
      ]
     }
    },
    {
     "as": "w",
     "action": "open_in_office",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "repair_prompt",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-DOCX-018 New blank document

```json requirement
{
 "id": "VR-DOCX-018",
 "title": "New blank document",
 "state": "current",
 "statement": "New DOCX creates an empty Word document that opens in the editor and can be saved.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 68,
   "kind": "contract",
   "says": "New DOCX builds a blank file in memory"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 8,
   "kind": "contract",
   "says": "Blank documents in scope"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Type, save, read back",
   "given": {},
   "when": [
    {
     "as": "n",
     "action": "docx_new",
     "inputs": {
      "target": {
       "path": "new.docx"
      },
      "gestures": [
       "type First words"
      ]
     }
    },
    {
     "as": "r",
     "action": "docx_read",
     "inputs": {
      "path": {
       "path": "new.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "n",
     "observe": "editor_mounted",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "text",
     "op": "contains",
     "value": "First words"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Nothing on disk before Save",
   "given": {},
   "when": [
    {
     "as": "n",
     "action": "docx_new",
     "inputs": {
      "gestures": [
       "type draft"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "n",
     "observe": "opened",
     "op": "is",
     "value": true
    },
    {
     "step": "n",
     "observe": "exists:new.docx",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-DOCX-019 Blank document opens in Word

```json requirement
{
 "id": "VR-DOCX-019",
 "title": "Blank document opens in Word",
 "state": "pending",
 "statement": "A New DOCX saved untouched opens in Word and LibreOffice without a repair prompt.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 94,
   "kind": "contract",
   "says": "Proposed; D13: no check recorded"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Untouched blank",
   "given": {},
   "when": [
    {
     "as": "n",
     "action": "docx_new",
     "inputs": {
      "target": {
       "path": "new.docx"
      },
      "gestures": []
     }
    },
    {
     "as": "w",
     "action": "open_in_office",
     "inputs": {
      "path": {
       "path": "new.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "repair_prompt",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-DOCX-020 Real-document round trip

```json requirement
{
 "id": "VR-DOCX-020",
 "title": "Real-document round trip",
 "state": "pending",
 "statement": "Saving a real Word document keeps its tables, images, headers, tracked changes, comments and CJK text, and it reopens in Word and LibreOffice.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 88,
   "kind": "contract",
   "says": "Claims wait for a recorded corpus"
  },
  {
   "path": "docs/contracts/docx.md",
   "line": 13,
   "kind": "contract",
   "says": "Save without data loss"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 205,
   "kind": "doc",
   "says": "Experimental; needs broad dogfood"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Rich document survives a one-word edit",
   "given": {
    "state": {
     "rich.docx": "corpus file with a table, an image, header and footer, a tracked change, a comment and Chinese text",
     "check": "each of these is still present after save"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "docx_ui",
     "inputs": {
      "path": {
       "path": "rich.docx"
      },
      "gestures": [
       "Edit",
       "type EDITED at the end",
       "Save"
      ]
     }
    },
    {
     "as": "w",
     "action": "open_in_office",
     "inputs": {
      "path": {
       "path": "rich.docx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "repair_prompt",
     "op": "is",
     "value": false
    },
    {
     "step": "w",
     "observe": "text",
     "op": "contains",
     "value": "EDITED"
    }
   ]
  }
 ]
}
```

### VR-DOCX-021 Copy as Markdown for Word

```json requirement
{
 "id": "VR-DOCX-021",
 "title": "Copy as Markdown for Word",
 "state": "disputed",
 "statement": "A command converts the open Word document to Markdown.",
 "sources": [
  {
   "path": "docs/contracts/docx.md",
   "line": 66,
   "kind": "contract",
   "says": "docxToMarkdown serves a palette action"
  },
  {
   "path": "docs/ROADMAP.md",
   "line": 67,
   "kind": "doc",
   "says": "Export/Copy as Markdown for non-md documents not found in source"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Is 'Copy as Markdown' for a Word document a current feature, and what Markdown must it produce?",
 "cases": []
}
```

### VR-DOCX-022 Damaged or protected Word file

```json requirement
{
 "id": "VR-DOCX-022",
 "title": "Damaged or protected Word file",
 "state": "unknown",
 "statement": "What the person sees for a corrupt or password-protected DOCX.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/document_io.rs",
   "line": 27,
   "kind": "code",
   "says": "Read errors are classified only as unsupported, too large or IO"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "What must the app show for a DOCX that is not a valid ZIP or is password-encrypted?",
 "cases": []
}
```
