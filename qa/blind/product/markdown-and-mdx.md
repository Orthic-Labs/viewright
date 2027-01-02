# Markdown and MDX

This subsystem renders .md, .markdown and .mdx files, edits Markdown live over the source text, previews MDX in an isolated frame, and reads or writes files only inside the document's folder. Rules for opening linked documents are in html-and-web-preview.md (VR-HTML-040 to 044); command-line opening belongs to the command-line subsystem. The acceptance matrix's rows are all marked PENDING for verification, so it is used here as a statement of intent beside a delivery source. The #91 'no filesystem-wide search' ruling concerns Find; folder-wide text search belongs to the library subsystem.

## Actions

```json actions
[
 {
  "name": "open_markdown",
  "means": "Open a Markdown or MDX file and look at the rendered view",
  "inputs": {
   "file": "the file",
   "settings": "settings that differ from default"
  },
  "answers": {
   "page_text": "visible text",
   "elements": "rendered element names and attributes",
   "images_shown": "images that painted",
   "script_ran": "true when authored code ran in the app window",
   "network_requests": "URLs requested from the network",
   "folder_scans": "number of folder enumerations done",
   "placeholder_text": "labels where something could not be shown",
   "error": "error shown by the preview",
   "sandbox": "sandbox attribute of the MDX frame",
   "app_reached": "true when frame content reached the app window or its IPC",
   "dialog_shown": "true when a print dialog appeared",
   "menu": "'custom' or 'native' right-click menu"
  },
  "interface": "window"
 },
 {
  "name": "edit_markdown",
  "means": "Edit in the live view or source view and save",
  "inputs": {
   "file": "the file",
   "surface": "live or source",
   "edit": "what is done",
   "then": "save, undo, redo or nothing"
  },
  "answers": {
   "dirty": "unsaved changes shown",
   "cursor": "cursor position as text before|after"
  },
  "interface": "window"
 },
 {
  "name": "find",
  "means": "Use Find on an open Markdown view",
  "inputs": {
   "file": "the file",
   "query": "text",
   "regex": "regex toggle on or off"
  },
  "answers": {
   "matches": "number of matches"
  },
  "interface": "window"
 },
 {
  "name": "export_html",
  "means": "Export the rendered document as HTML",
  "inputs": {
   "file": "the file",
   "output": "where to write"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "inspect_resources",
  "means": "Ask about local files a Markdown document refers to",
  "inputs": {
   "document": "the open Markdown file",
   "urls": "references as written",
   "need_text": "also return text"
  },
  "answers": {
   "exists": "first reference: target exists",
   "is_file": "first reference: target is a file",
   "format": "md, markdown or mdx",
   "granted": "true when the first reference got a read grant",
   "text": "first reference's text, '' when none",
   "count": "number of results"
  },
  "interface": "internal"
 },
 {
  "name": "index_folder",
  "means": "List the Markdown files beside a document for the link picker",
  "inputs": {
   "document": "the open file",
   "consent": "the user asked for the listing",
   "recursive": "include subfolders"
  },
  "answers": {
   "paths": "list of relative paths with '/'",
   "titles": "list of titles",
   "truncated": "true when the list is partial"
  },
  "interface": "internal"
 },
 {
  "name": "save_asset",
  "means": "Store a pasted image beside the document",
  "inputs": {
   "document": "the open Markdown file",
   "payload": "base64, or a path whose bytes are the payload",
   "hint": "suggested name",
   "mime": "png, jpeg, webp, gif or svg",
   "folder": "optional assets folder"
  },
  "answers": {
   "relativePath": "path from the document's folder",
   "reusedExisting": "true when an identical file was reused",
   "byteLength": "bytes",
   "rollbackToken": "token, or null"
  },
  "interface": "internal"
 },
 {
  "name": "rollback_asset",
  "means": "Undo a staged asset",
  "inputs": {
   "token": "rollback token"
  },
  "answers": {
   "removed": "true when a file was removed"
  },
  "interface": "internal"
 },
 {
  "name": "commit_asset",
  "means": "Keep a staged asset",
  "inputs": {
   "token": "rollback token"
  },
  "answers": {
   "committed": "true when the token was pending"
  },
  "interface": "internal"
 },
 {
  "name": "overwrite_file",
  "means": "Another program rewrites a file",
  "inputs": {
   "file": "path",
   "text": "new content"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "restart_app",
  "means": "Kill the app and start it again",
  "inputs": {},
  "answers": {},
  "interface": "window"
 },
 {
  "name": "allow_image_origin",
  "means": "Allow or withdraw remote images from one origin for a document",
  "inputs": {
   "document": "the open file",
   "origin": "scheme://host[:port]",
   "allowed": "true or false",
   "session": "36-character id of this opening"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "fetch_image",
  "means": "Fetch one remote image for a document",
  "inputs": {
   "document": "the open file",
   "session": "36-character id",
   "url": "image URL"
  },
  "answers": {
   "mime": "image type",
   "base64": "bytes"
  },
  "interface": "internal"
 }
]
```

## Viewing and editing

Source text is canonical.

```json requirement
{
 "id": "VR-MD-001",
 "title": "Opens the three Markdown types",
 "state": "current",
 "statement": "The app opens .md, .markdown and .mdx files as rendered documents with their source one action away.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 13,
   "kind": "contract",
   "says": "three extensions"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 44,
   "kind": "doc",
   "says": "live view plus Source"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": ".md renders",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "# Head\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "Head"
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "# Head"
    }
   ]
  },
  {
   "id": "P2",
   "title": ".markdown renders",
   "given": {
    "files": [
     {
      "name": "a.markdown",
      "text": "**b**\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.markdown"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "**b**"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Opening and saving without an edit changes nothing",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "﻿* a\r\n+ b\n\n\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "none",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "unchanged"
    },
    {
     "step": "r",
     "observe": "dirty",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-002",
 "title": "Editing changes only what was typed",
 "state": "current",
 "statement": "The app saves the source text, leaving every byte outside the edit as it was, including BOM, line endings, escapes, table spacing and the final newline.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 124,
   "kind": "contract",
   "says": "source is the only saved content"
  },
  {
   "path": "CHANGELOG.md",
   "line": 63,
   "kind": "doc",
   "says": "delivered"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 21,
   "kind": "doc",
   "says": "LF, CRLF, CR and mixed endings preserved"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Type in a paragraph",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "Intro\\_escaped  \r\n\r\n|a|b|\r\n|-|-|\r\n|1|2|\r\n\r\npara\r\n\r\n* item"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "append 'X' to the word para",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "is",
     "value": "Intro\\_escaped  \r\n\r\n|a|b|\r\n|-|-|\r\n|1|2|\r\n\r\nparaX\r\n\r\n* item"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Mixed endings and BOM",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "﻿one\r\n\r\ntwo\n\rthree"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "append 'X' to the word two",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "is",
     "value": "﻿one\r\n\r\ntwoX\n\rthree"
    }
   ]
  },
  {
   "id": "B2",
   "title": "Surrogate pair is not split",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "a😀b\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "type 'X' after the emoji",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "is",
     "value": "a😀Xb\n"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Typing in a code block after an earlier edit lands in place",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "top\n\n```js\nlet a\n```\n"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "append 'X' to the word top",
      "then": "nothing"
     }
    },
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "append ';' at the end of the code line",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "is",
     "value": "topX\n\n```js\nlet a;\n```\n"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-003",
 "title": "One undo history across both views",
 "state": "current",
 "statement": "The app keeps one undo and redo order for live and source edits, and undo returns the cursor to where it was before the edit.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 44,
   "kind": "doc",
   "says": "same core and history"
  },
  {
   "path": "CHANGELOG.md",
   "line": 37,
   "kind": "doc",
   "says": "delivered"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 30,
   "kind": "doc",
   "says": "shared order"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Undo in source an edit made live",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "abc\n"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "append 'X' to abc",
      "then": "nothing"
     }
    },
    {
     "as": "b",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "source",
      "edit": "none",
      "then": "undo"
     }
    },
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "source",
      "edit": "none",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Cursor restored",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "abc\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "place cursor after ab and type X",
      "then": "undo"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "cursor",
     "op": "is",
     "value": "ab|c"
    }
   ]
  },
  {
   "id": "N1",
   "title": "New edit clears redo",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "abc\n"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "type X",
      "then": "undo"
     }
    },
    {
     "as": "b",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "type Y at end of abc",
      "then": "redo"
     }
    },
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "none",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "contains",
     "value": "Y"
    },
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "not_contains",
     "value": "X"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-004",
 "title": "Table row commands reach the saved file",
 "state": "pending",
 "statement": "The app writes a table row added or removed by the row commands into the saved Markdown.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 88,
   "kind": "contract",
   "says": "open defect #374"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 148,
   "kind": "decision",
   "says": "fix owed"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Insert row",
   "given": {
    "files": [
     {
      "name": "t.md",
      "text": "|a|b|\n|-|-|\n|1|2|\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "t.md"
      },
      "surface": "live",
      "edit": "insert a row below the row holding 1",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:t.md",
     "op": "matches",
     "value": "\\|1\\|2\\|\\n\\|[ ]*\\|[ ]*\\|"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Delete row",
   "given": {
    "files": [
     {
      "name": "t.md",
      "text": "|a|b|\n|-|-|\n|1|2|\n|3|4|\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "t.md"
      },
      "surface": "live",
      "edit": "delete the row holding 1",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:t.md",
     "op": "not_contains",
     "value": "|1|2|"
    },
    {
     "step": "r",
     "observe": "file:t.md",
     "op": "contains",
     "value": "|3|4|"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-005",
 "title": "Smart typography is display only",
 "state": "current",
 "statement": "The app shows straight quotes as curly, '--' as an em dash and '...' as an ellipsis in the live view and HTML export, while the file keeps the typed characters.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 70,
   "kind": "doc",
   "says": "display only"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Rendered",
   "given": {
    "files": [
     {
      "name": "q.md",
      "text": "\"hi\" -- wait...\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "q.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "“hi” — wait…"
    }
   ]
  },
  {
   "id": "N1",
   "title": "File unchanged after an edit elsewhere",
   "given": {
    "files": [
     {
      "name": "q.md",
      "text": "\"hi\" -- wait...\n\ntail\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "q.md"
      },
      "surface": "live",
      "edit": "append 'X' to the word tail",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:q.md",
     "op": "is",
     "value": "\"hi\" -- wait...\n\ntailX\n"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Code is not changed",
   "given": {
    "files": [
     {
      "name": "c.md",
      "text": "`\"x\" -- ...`\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "c.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "\"x\" -- ..."
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-006",
 "title": "Find has a regex toggle",
 "state": "current",
 "statement": "The app's Find in Markdown can match plain text or a regular expression.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 160,
   "kind": "decision",
   "says": "regex toggle (#91)"
  },
  {
   "path": "PRODUCT.md",
   "line": 161,
   "kind": "doc",
   "says": "regex supported"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Regex on",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "a1 a22 a\\d+\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "find",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "query": "a\\d+",
      "regex": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "matches",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "N1",
   "title": "Regex off is literal",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "a1 a22 a\\d+\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "find",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "query": "a\\d+",
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "matches",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-007",
 "title": "Custom context menu",
 "state": "current",
 "statement": "The app shows its own right-click menu on Markdown, not the web view's native one.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 158,
   "kind": "decision",
   "says": "custom menus (#307)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Right-click",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "menu",
     "op": "is",
     "value": "custom"
    }
   ]
  }
 ]
}
```

## Rendered and raw HTML

What authored content may do once rendered.

```json requirement
{
 "id": "VR-MD-010",
 "title": "Raw HTML is off by default",
 "state": "current",
 "statement": "The app renders nothing for raw HTML in Markdown unless the Safe HTML setting is on, and keeps it in the file.",
 "sources": [
  {
   "path": "docs/MARKDOWN_SECURITY_INVARIANTS.md",
   "line": 7,
   "kind": "doc",
   "says": "default off"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 128,
   "kind": "contract",
   "says": "contract"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 132,
   "kind": "doc",
   "says": "opt-in"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Default hides it",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<kbd>K</kbd>\n\n<script>x=1</script>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "kbd"
    },
    {
     "step": "r",
     "observe": "script_ran",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P1",
   "title": "Setting on renders allowed tags",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<kbd>K</kbd>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "contains",
     "value": "kbd"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Source survives a save with rendering on",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<div onclick=\"x()\">d</div>\n\ntail\n"
     }
    ],
    "state": {
     "markdownSafeHtml": true
    }
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "surface": "live",
      "edit": "append 'X' to the word tail",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.md",
     "op": "is",
     "value": "<div onclick=\"x()\">d</div>\n\ntailX\n"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-011",
 "title": "Safe HTML removes active content",
 "state": "current",
 "statement": "With Safe HTML on, the app removes scripts, frames, objects, forms, media, SVG, MathML, meta, link, base, templates, event handlers, style, srcdoc, srcset and data- attributes.",
 "sources": [
  {
   "path": "docs/MARKDOWN_SECURITY_INVARIANTS.md",
   "line": 11,
   "kind": "doc",
   "says": "elements removed"
  },
  {
   "path": "docs/MARKDOWN_SECURITY_INVARIANTS.md",
   "line": 12,
   "kind": "doc",
   "says": "attributes removed"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 133,
   "kind": "doc",
   "says": "blocked"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "script and iframe",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<script>window.p=1</script><iframe src=\"https://e.example\"></iframe>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "script"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "iframe"
    },
    {
     "step": "r",
     "observe": "network_requests",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "handlers and style",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<div onmouseover=\"p()\" style=\"color:red\" data-k=\"1\">d</div>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "onmouseover"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "style"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "data-k"
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "d"
    }
   ]
  },
  {
   "id": "N3",
   "title": "form, svg, meta refresh",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<form><input></form><svg><a></a></svg><meta http-equiv=refresh content=\"0;url=https://e.example\">\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "form"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "input"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "svg"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "meta"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Structural tags survive",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<details><summary>s</summary><table><tr><td>1</td></tr></table></details>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "contains",
     "value": "details"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "contains",
     "value": "table"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-012",
 "title": "Safe HTML links",
 "state": "current",
 "statement": "With Safe HTML on, the app keeps only http, https, mailto, tel, hash and plain relative hrefs, adds rel='noopener noreferrer' and drops target.",
 "sources": [
  {
   "path": "docs/MARKDOWN_SECURITY_INVARIANTS.md",
   "line": 13,
   "kind": "doc",
   "says": "href allow-list"
  },
  {
   "path": "docs/MARKDOWN_SECURITY_INVARIANTS.md",
   "line": 14,
   "kind": "doc",
   "says": "rel and no target"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Allowed forms kept",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<a target=_blank href=\"https://example.com\">a</a> <a href=\"tel:+15550100\">t</a>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "contains",
     "value": "https://example.com"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "contains",
     "value": "tel:+15550100"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "contains",
     "value": "noopener noreferrer"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "_blank"
    }
   ]
  },
  {
   "id": "N1",
   "title": "javascript, vbscript, data, file",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<a href=\"javascript:a()\">1</a> <a href=\"vbscript:a\">2</a> <a href=\"data:text/html,x\">3</a> <a href=\"file:///etc/hosts\">4</a>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "javascript:"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "vbscript:"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "data:"
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "file:"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Protocol-relative",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<a href=\"//evil.example/x\">p</a>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "evil.example"
    }
   ]
  },
  {
   "id": "B2",
   "title": "Control characters inside the scheme",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<a href=\"jav&#x09;ascript:a()\">c</a>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "ascript:"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-013",
 "title": "Safe HTML images are local and relative",
 "state": "current",
 "statement": "With Safe HTML on, the app shows only plain relative images, read from beside the document; remote, absolute, data: and forged local-source images are removed.",
 "sources": [
  {
   "path": "docs/MARKDOWN_SECURITY_INVARIANTS.md",
   "line": 15,
   "kind": "doc",
   "says": "image rule"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 134,
   "kind": "doc",
   "says": "brokered local, remote blocked"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Sibling image",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<img src=\"p.png\">\n"
     },
     {
      "name": "p.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "images_shown",
     "op": "contains",
     "value": "p.png"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Remote",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<img src=\"https://e.example/t.png\">\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "e.example"
    },
    {
     "step": "r",
     "observe": "network_requests",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "Forged attribute",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<img data-vr-local-src=\"../secret.png\">\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "secret.png"
    }
   ]
  },
  {
   "id": "N3",
   "title": "data URI and absolute path",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<img src=\"data:image/png;base64,AAAA\"><img src=\"/etc/x.png\">\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "markdownSafeHtml": true
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "<img"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-014",
 "title": "Rendered code, math and diagrams never execute",
 "state": "current",
 "statement": "The app renders code blocks, math and Mermaid without running authored JavaScript.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 130,
   "kind": "contract",
   "says": "sanitized output, strict Mermaid"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 122,
   "kind": "doc",
   "says": "never executes authored JavaScript"
  },
  {
   "path": "docs/MARKDOWN_SECURITY_INVARIANTS.md",
   "line": 24,
   "kind": "doc",
   "says": "own stricter profile"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Script in a fence",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "```html\n<script>alert(1)</script>\n```\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "script_ran",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "alert(1)"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Mermaid click callback and label handler",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "```mermaid\ngraph TD\n A[\"<img src=x onerror=alert(1)>\"]-->B\n click B call alert()\n```\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "script_ran",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "onerror"
    }
   ]
  },
  {
   "id": "N3",
   "title": "KaTeX href with javascript",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "$\\href{javascript:alert(1)}{x}$\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "elements",
     "op": "not_contains",
     "value": "javascript:"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Math renders",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "$$\nx^2\n$$\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "$$"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-015",
 "title": "Local pictures show",
 "state": "current",
 "statement": "The app shows pictures stored next to a Markdown file and says when one cannot be found.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 81,
   "kind": "doc",
   "says": "delivered"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Sibling picture",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](p.png)\n"
     },
     {
      "name": "p.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "images_shown",
     "op": "contains",
     "value": "p.png"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Missing picture",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](gone.png)\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "placeholder_text",
     "op": "matches",
     "value": "(?i)image"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-016",
 "title": "Exported HTML is static and self-contained",
 "state": "current",
 "statement": "The app's HTML export contains no script, carries a strict CSP, embeds local images and keeps remote image links without loading them.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 84,
   "kind": "doc",
   "says": "export is delivered"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 143,
   "kind": "doc",
   "says": "no script, strict CSP"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 138,
   "kind": "doc",
   "says": "local images embedded"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 60,
   "kind": "doc",
   "says": "remote links preserved"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Local image embedded, CSP present",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](p.png)\n"
     },
     {
      "name": "p.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "export_html",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "output": {
       "path": "out.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:out.html",
     "op": "contains",
     "value": "data:image/png;base64,"
    },
    {
     "step": "r",
     "observe": "file:out.html",
     "op": "contains",
     "value": "Content-Security-Policy"
    }
   ]
  },
  {
   "id": "N1",
   "title": "No script",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "<script>x=1</script>\n\ntext\n"
     }
    ],
    "state": {
     "markdownSafeHtml": true
    }
   },
   "when": [
    {
     "as": "r",
     "action": "export_html",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "output": {
       "path": "out.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:out.html",
     "op": "not_contains",
     "value": "<script"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Remote image link kept",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://e.example/p.png)\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "export_html",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "output": {
       "path": "out.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:out.html",
     "op": "contains",
     "value": "https://e.example/p.png"
    }
   ]
  }
 ]
}
```

## MDX preview

Author code runs only in the frame.

```json requirement
{
 "id": "VR-MD-020",
 "title": "MDX runs only in an isolated frame",
 "state": "current",
 "statement": "The app evaluates MDX in a frame with sandbox 'allow-scripts allow-modals', never in its own window, and that frame has no network, forms or base override.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 134,
   "kind": "contract",
   "says": "exact sandbox, protocol origin, CSP, no network"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 83,
   "kind": "doc",
   "says": "delivered"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 13,
   "kind": "contract",
   "says": "purpose"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Expression renders",
   "given": {
    "files": [
     {
      "name": "a.mdx",
      "text": "total {1+2}\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "total 3"
    },
    {
     "step": "r",
     "observe": "sandbox",
     "op": "is",
     "value": "allow-scripts allow-modals"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Cannot reach parent",
   "given": {
    "files": [
     {
      "name": "a.mdx",
      "text": "{(()=>{try{parent.document.title='x';return 'in'}catch(e){return 'out'}})()}\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "app_reached",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "No network",
   "given": {
    "files": [
     {
      "name": "a.mdx",
      "text": "{(fetch('https://e.example/x').catch(()=>{}), 'y')}\n\n![r](https://e.example/p.png)\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "network_requests",
     "op": "length",
     "value": 0
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-021",
 "title": "MDX imports stay inside the folder",
 "state": "current",
 "statement": "The app accepts only relative MDX imports inside the opened file's folder with extension .mdx .md .js .jsx .ts or .tsx, and shows an error for remote, bare, absolute or '..' imports.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 136,
   "kind": "contract",
   "says": "contained imports"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 109,
   "kind": "contract",
   "says": "refused specifiers"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Local import",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "import {n} from './m.js'\n\nvalue {n}\n"
     },
     {
      "name": "d/m.js",
      "text": "export const n = 7\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "value 7"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Parent folder",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "import {n} from '../o.js'\n\n{n}\n"
     },
     {
      "name": "o.js",
      "text": "export const n = 'LEAK'\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "error",
     "op": "is_not",
     "value": ""
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "LEAK"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Bare package",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "import React from 'react'\n\nx\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "error",
     "op": "is_not",
     "value": ""
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "LEAK"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Remote",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "import x from 'https://e.example/x.js'\n\nx\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "error",
     "op": "is_not",
     "value": ""
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "LEAK"
    },
    {
     "step": "r",
     "observe": "network_requests",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N4",
   "title": "Absolute",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "import x from '/etc/x.js'\n\nx\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "error",
     "op": "is_not",
     "value": ""
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "LEAK"
    }
   ]
  },
  {
   "id": "N5",
   "title": "Disallowed extension",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "import x from './d.json'\n\n{x.k}\n"
     },
     {
      "name": "d/d.json",
      "text": "{\"k\":\"LEAK\"}"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "error",
     "op": "is_not",
     "value": ""
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "LEAK"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-022",
 "title": "Imported file size limit",
 "state": "current",
 "statement": "The app refuses an MDX module longer than 2,000,000 characters.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 109,
   "kind": "contract",
   "says": "per-file cap"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Over the cap",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "import './m.js'\n\nshown\n"
     },
     {
      "name": "d/m.js",
      "fill": " ",
      "bytes": 2000001
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "error",
     "op": "is_not",
     "value": ""
    }
   ]
  },
  {
   "id": "B2",
   "title": "At the cap",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "import './m.js'\n\nshown\n"
     },
     {
      "name": "d/m.js",
      "fill": " ",
      "bytes": 2000000
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "shown"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-023",
 "title": "Module graph total cap",
 "state": "unknown",
 "statement": "The app limits the number of modules and total bytes one MDX preview imports.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 136,
   "kind": "contract",
   "says": "cap proposed, no numbers"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 82,
   "kind": "contract",
   "says": "none today"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "What are the maximum module count and total bytes for one MDX import graph, and what does the user see when exceeded?",
 "cases": []
}
```

```json requirement
{
 "id": "VR-MD-024",
 "title": "Imports inside code samples are text",
 "state": "pending",
 "statement": "The app finds MDX imports by parsing, so an import line inside a code fence is not imported.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 138,
   "kind": "contract",
   "says": "proposed"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 82,
   "kind": "contract",
   "says": "regex discovery defect"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Fenced import renders",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "```js\nimport x from \"react\"\n```\n\nafter\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "after"
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "import x from \"react\""
    }
   ]
  },
  {
   "id": "N1",
   "title": "Real import outside the fence still refused",
   "given": {
    "files": [
     {
      "name": "d/a.mdx",
      "text": "```js\nimport a from \"b\"\n```\n\nimport x from \"react\"\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "d/a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "error",
     "op": "is_not",
     "value": ""
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-025",
 "title": "Frame markup is sanitized before the app sees it",
 "state": "pending",
 "statement": "The app sanitizes or isolates markup received from the MDX frame, so a forged print message runs nothing in the app.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 132,
   "kind": "contract",
   "says": "proposed"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 74,
   "kind": "contract",
   "says": "known high defect"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Hostile print message",
   "given": {
    "files": [
     {
      "name": "a.mdx",
      "text": "{(addEventListener('message',ev=>ev.data&&ev.data.sessionId&&parent.postMessage({type:'viewright:mdx-print-content',sessionId:ev.data.sessionId,html:'<img src=x onerror=\"window.pwn=1\">'},'*')),'hostile')}\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.mdx"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "app_reached",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "dialog_shown",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-026",
 "title": "MDX is edited as source",
 "state": "current",
 "statement": "The app previews MDX and edits it only as source; rendered hybrid editing of MDX is not offered.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 83,
   "kind": "doc",
   "says": "source editing"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 25,
   "kind": "doc",
   "says": "deferred"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Source edit saved exactly",
   "given": {
    "files": [
     {
      "name": "a.mdx",
      "text": "<Foo  a={1}/>\n\nhello\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_markdown",
     "inputs": {
      "file": {
       "path": "a.mdx"
      },
      "surface": "source",
      "edit": "append 'X' to hello",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.mdx",
     "op": "is",
     "value": "<Foo  a={1}/>\n\nhelloX\n"
    }
   ]
  }
 ]
}
```

## Resources

Files a document refers to.

```json requirement
{
 "id": "VR-MD-030",
 "title": "Referenced Markdown beside the document can be read",
 "state": "current",
 "statement": "The app reports and grants a referenced Markdown file inside the document's folder, ignoring ?query and #fragment and decoding percent escapes.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 117,
   "kind": "contract",
   "says": "inspection rules"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 74,
   "kind": "doc",
   "says": "contained inspection"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Sibling",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "b.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "exists",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "format",
     "op": "is",
     "value": "md"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": "# B\n"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Encoded space and fragment",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     },
     {
      "name": "d/sub/my n.markdown",
      "text": "n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "sub/my%20n.markdown?v=1#h"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "format",
     "op": "is",
     "value": "markdown"
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": "n"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Text not asked for",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "b.md"
      ],
      "need_text": false
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  },
  {
   "id": "N1",
   "title": "Missing",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "none.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "exists",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "Document not open",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": []
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "b.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-031",
 "title": "Resource references cannot escape",
 "state": "current",
 "statement": "The app refuses '..', absolute, drive-letter, UNC, '://' and badly encoded references, and links that lead outside the document's folder.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 117,
   "kind": "contract",
   "says": "refused forms"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 75,
   "kind": "doc",
   "says": "escapes rejected"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 142,
   "kind": "contract",
   "says": "nothing outside the folder"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Dot-dot",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "../o.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  },
  {
   "id": "N2",
   "title": "Encoded dot-dot",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "%2e%2e%2fo.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  },
  {
   "id": "N3",
   "title": "Absolute",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "/etc/hosts.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  },
  {
   "id": "N4",
   "title": "Drive letter",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "C:/Windows/x.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  },
  {
   "id": "N5",
   "title": "UNC",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "\\\\server\\share\\x.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  },
  {
   "id": "N6",
   "title": "Broken percent escape",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     },
     {
      "name": "d/b%2.md",
      "text": "x"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "b%2.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  },
  {
   "id": "N7",
   "title": "Link leading out",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ],
     "symlink": "d/l.md -> o.md"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "l.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-032",
 "title": "Inspection grants only Markdown",
 "state": "current",
 "statement": "The app grants through inspection only files with a Markdown extension.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 117,
   "kind": "contract",
   "says": "Markdown only"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Text file",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     },
     {
      "name": "d/s.txt",
      "text": "s"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "s.txt"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "exists",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  },
  {
   "id": "N2",
   "title": "Folder",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "folders": [
     "d/sub"
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "sub"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "is_file",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B1",
   "title": "Upper-case extension",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     },
     {
      "name": "d/U.MD",
      "text": "u"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "U.MD"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "granted",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "format",
     "op": "is",
     "value": "md"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-033",
 "title": "Inspection limits",
 "state": "current",
 "statement": "The app accepts at most 128 references per inspection and returns text of at most 2,097,152 bytes per file.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 117,
   "kind": "contract",
   "says": "128 requests, 2 MiB"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "128",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md"
      ],
      "need_text": false
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "count",
     "op": "is",
     "value": 128
    }
   ]
  },
  {
   "id": "B2",
   "title": "129",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md",
       "b.md"
      ],
      "need_text": false
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B3",
   "title": "Text at 2 MiB",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     },
     {
      "name": "d/big.md",
      "fill": "a",
      "bytes": 2097152
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "big.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "text",
     "op": "length",
     "value": 2097152
    }
   ]
  },
  {
   "id": "B4",
   "title": "One byte over",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "x\n"
     },
     {
      "name": "d/b.md",
      "text": "# B\n"
     },
     {
      "name": "o.md",
      "text": "OUT\n"
     },
     {
      "name": "d/big.md",
      "fill": "a",
      "bytes": 2097153
     }
    ],
    "state": {
     "open": [
      "d/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "inspect_resources",
     "inputs": {
      "document": {
       "path": "d/a.md"
      },
      "urls": [
       "big.md"
      ],
      "need_text": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "text",
     "op": "is",
     "value": ""
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-034",
 "title": "Total text per inspection",
 "state": "unknown",
 "statement": "The app returns at most 16 MiB of text across one inspection call.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/markdown_resources.rs",
   "line": 26,
   "kind": "code",
   "says": "code-only budget"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Is 16 MiB the intended total text budget of one resource inspection?",
 "cases": []
}
```

## Pasted assets

Staged, then committed or rolled back.

```json requirement
{
 "id": "VR-MD-040",
 "title": "Pasted image is stored beside the document",
 "state": "current",
 "statement": "The app stores a pasted image as <doc>.assets/<hint>-<first 12 hex of SHA-256>.<ext> (jpeg as .jpg) and returns that relative path.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 118,
   "kind": "contract",
   "says": "types, 20 MiB, naming, reuse, rollback token"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 79,
   "kind": "doc",
   "says": "relative contained asset"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 56,
   "kind": "doc",
   "says": "delivered"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "PNG",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "relativePath",
     "op": "is",
     "value": "note.assets/shot-6b7fa434f92a.png"
    },
    {
     "step": "r",
     "observe": "byteLength",
     "op": "is",
     "value": 70
    },
    {
     "step": "r",
     "observe": "reusedExisting",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets/shot-6b7fa434f92a.png",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P2",
   "title": "jpeg extension",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "/9j/2Q==",
      "hint": "p.jpeg",
      "mime": "jpeg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "relativePath",
     "op": "is",
     "value": "note.assets/p-32461d5bd177.jpg"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Hostile hint cannot leave the folder",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "../../evil name.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "relativePath",
     "op": "matches",
     "value": "^note\\.assets/[A-Za-z0-9._-]+-6b7fa434f92a\\.png$"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Document not open",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": []
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets/shot-6b7fa434f92a.png",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "Type not allowed",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "bmp"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N3",
   "title": "Not base64",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "%%%",
      "hint": "shot.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-041",
 "title": "Asset size limit is 20 MiB",
 "state": "current",
 "statement": "The app stores an image of up to 20,971,520 bytes and refuses a larger one.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 118,
   "kind": "contract",
   "says": "types, 20 MiB, naming, reuse, rollback token"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "At the limit",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     },
     {
      "name": "big.bin",
      "fill": "a",
      "bytes": 20971520
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": {
       "path": "big.bin"
      },
      "hint": "shot.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "byteLength",
     "op": "is",
     "value": 20971520
    }
   ]
  },
  {
   "id": "B2",
   "title": "One over",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     },
     {
      "name": "big.bin",
      "fill": "a",
      "bytes": 20971521
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": {
       "path": "big.bin"
      },
      "hint": "shot.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-042",
 "title": "Same bytes are reused, other files never overwritten",
 "state": "current",
 "statement": "The app reuses an identical existing asset and never overwrites a differing file of the same name.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 118,
   "kind": "contract",
   "says": "types, 20 MiB, naming, reuse, rollback token"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 80,
   "kind": "doc",
   "says": "reuse"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 81,
   "kind": "doc",
   "says": "no overwrite"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Second paste reuses",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    },
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "relativePath",
     "op": "is",
     "value": "note.assets/shot-6b7fa434f92a.png"
    },
    {
     "step": "r",
     "observe": "reusedExisting",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "rollbackToken",
     "op": "is",
     "value": null
    }
   ]
  },
  {
   "id": "N1",
   "title": "Different file holds the name",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     },
     {
      "name": "d/note.assets/shot-6b7fa434f92a.png",
      "text": "someone else's"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "relativePath",
     "op": "is_not",
     "value": "note.assets/shot-6b7fa434f92a.png"
    },
    {
     "step": "r",
     "observe": "reusedExisting",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "file:d/note.assets/shot-6b7fa434f92a.png",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-043",
 "title": "Assets folder stays inside the document folder",
 "state": "current",
 "statement": "The app refuses an assets folder that is absolute, contains '..' or leads through a link outside the document's folder.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 142,
   "kind": "contract",
   "says": "no path outside"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 118,
   "kind": "contract",
   "says": "containment helper"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Dot-dot",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png",
      "folder": "../out"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:out",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "Absolute",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png",
      "folder": "/tmp/vr-x"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Linked folder",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "folders": [
     "out"
    ],
    "state": {
     "open": [
      "d/note.md"
     ],
     "symlink": "d/note.assets -> out"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:out/shot-6b7fa434f92a.png",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P1",
   "title": "Nested child allowed",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png",
      "folder": "img/pasted"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "relativePath",
     "op": "is",
     "value": "img/pasted/shot-6b7fa434f92a.png"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-044",
 "title": "Unsafe SVG is refused",
 "state": "current",
 "statement": "The app refuses a pasted SVG containing script, foreignObject, entity declarations, event handlers, javascript: or data:text/html links, even when character references disguise them.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 80,
   "kind": "contract",
   "says": "current filter list"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 82,
   "kind": "doc",
   "says": "unsafe SVG rejected"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Plain drawing",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0IHdpZHRoPSIxIiBoZWlnaHQ9IjEiLz48L3N2Zz4=",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  },
  {
   "id": "N1",
   "title": "script",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxzY3JpcHQ+YSgpPC9zY3JpcHQ+PC9zdmc+",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "handler after a quote",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0IGlkPSJhIm9ubG9hZD0iYSgpIi8+PC9zdmc+",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N3",
   "title": "entity-encoded javascript URL",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxhIGhyZWY9ImphdiYjeDYxO3NjcmlwdCZjb2xvbjthKCkiPng8L2E+PC9zdmc+",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N4",
   "title": "foreignObject",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxmb3JlaWduT2JqZWN0Lz48L3N2Zz4=",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N5",
   "title": "Not an SVG at all",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "R0lGODlh",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-045",
 "title": "SVG with remote references is refused",
 "state": "pending",
 "statement": "The app checks SVG with a parser and refuses external references such as remote <use>, <image> or CSS @import.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 142,
   "kind": "contract",
   "says": "proposed"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 80,
   "kind": "contract",
   "says": "defect"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Remote use",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjx1c2UgaHJlZj0iaHR0cHM6Ly9lLmV4YW1wbGUvYS5zdmcjeCIvPjwvc3ZnPg==",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "Remote image",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxpbWFnZSBocmVmPSJodHRwczovL2UuZXhhbXBsZS90LnBuZyIvPjwvc3ZnPg==",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N3",
   "title": "CSS import",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxzdHlsZT5AaW1wb3J0IHVybChodHRwczovL2UuZXhhbXBsZS9hLmNzcyk7PC9zdHlsZT48L3N2Zz4=",
      "hint": "v.svg",
      "mime": "svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-046",
 "title": "Rollback removes only the untouched new file",
 "state": "current",
 "statement": "The app's rollback deletes the staged asset only if it is unchanged since creation, never a reused or modified or committed file, and a token works once.",
 "sources": [
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 84,
   "kind": "doc",
   "says": "rolls back only new unchanged asset"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 85,
   "kind": "doc",
   "says": "cannot delete reused or modified"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 118,
   "kind": "contract",
   "says": "types, 20 MiB, naming, reuse, rollback token"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Rollback",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    },
    {
     "as": "r",
     "action": "rollback_asset",
     "inputs": {
      "token": {
       "from": "a.rollbackToken"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "removed",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets/shot-6b7fa434f92a.png",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N1",
   "title": "Changed, same length",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    },
    {
     "as": "w",
     "action": "overwrite_file",
     "inputs": {
      "file": {
       "path": "d/note.assets/shot-6b7fa434f92a.png"
      },
      "text": "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"
     }
    },
    {
     "as": "r",
     "action": "rollback_asset",
     "inputs": {
      "token": {
       "from": "a.rollbackToken"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets/shot-6b7fa434f92a.png",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N2",
   "title": "Changed length",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    },
    {
     "as": "w",
     "action": "overwrite_file",
     "inputs": {
      "file": {
       "path": "d/note.assets/shot-6b7fa434f92a.png"
      },
      "text": "mine"
     }
    },
    {
     "as": "r",
     "action": "rollback_asset",
     "inputs": {
      "token": {
       "from": "a.rollbackToken"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "r",
     "observe": "file:d/note.assets/shot-6b7fa434f92a.png",
     "op": "is",
     "value": "mine"
    }
   ]
  },
  {
   "id": "N3",
   "title": "After commit",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    },
    {
     "as": "c",
     "action": "commit_asset",
     "inputs": {
      "token": {
       "from": "a.rollbackToken"
      }
     }
    },
    {
     "as": "r",
     "action": "rollback_asset",
     "inputs": {
      "token": {
       "from": "a.rollbackToken"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "removed",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets/shot-6b7fa434f92a.png",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "Second rollback does nothing",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    },
    {
     "as": "one",
     "action": "rollback_asset",
     "inputs": {
      "token": {
       "from": "a.rollbackToken"
      }
     }
    },
    {
     "as": "r",
     "action": "rollback_asset",
     "inputs": {
      "token": {
       "from": "a.rollbackToken"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "removed",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P2",
   "title": "Commit keeps the file",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    },
    {
     "as": "r",
     "action": "commit_asset",
     "inputs": {
      "token": {
       "from": "a.rollbackToken"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "committed",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "exists:d/note.assets/shot-6b7fa434f92a.png",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-047",
 "title": "Uncommitted assets expire",
 "state": "pending",
 "statement": "The app removes a staged asset that is never committed, so no orphan file remains after a crash and next start.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 142,
   "kind": "contract",
   "says": "proposed"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 189,
   "kind": "contract",
   "says": "proof"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Kill between save and commit",
   "given": {
    "files": [
     {
      "name": "d/note.md",
      "text": "x\n"
     }
    ],
    "state": {
     "open": [
      "d/note.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "save_asset",
     "inputs": {
      "document": {
       "path": "d/note.md"
      },
      "payload": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "hint": "shot.png",
      "mime": "png"
     }
    },
    {
     "as": "k",
     "action": "restart_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "exists:d/note.assets/shot-6b7fa434f92a.png",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-048",
 "title": "Image pasted into a saved file's source",
 "state": "disputed",
 "statement": "The app turns an image pasted in the Markdown source view into either a data URI or an asset file.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 147,
   "kind": "doc",
   "says": "data URI, self-contained"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 79,
   "kind": "doc",
   "says": "saved-image paste creates a relative asset"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 83,
   "kind": "doc",
   "says": "only untitled falls back to data URI"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "When an image is pasted in the source view of a saved Markdown file, is a data URI inserted or a file stored in <doc>.assets?",
 "cases": []
}
```

## Folder index

For the link picker.

```json requirement
{
 "id": "VR-MD-050",
 "title": "Folder listing only on request",
 "state": "current",
 "statement": "The app lists a document's folder only after an explicit user action; opening a Markdown file scans nothing.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 140,
   "kind": "contract",
   "says": "explicit action only"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 76,
   "kind": "doc",
   "says": "no scan on open"
  },
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 77,
   "kind": "doc",
   "says": "consent required"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Asked",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "paths",
     "op": "contains",
     "value": "a.md"
    }
   ]
  },
  {
   "id": "N1",
   "title": "No consent",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": false,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Document not open",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     }
    ],
    "state": {
     "open": []
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Plain open does not scan",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "n/a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "folder_scans",
     "op": "is",
     "value": 0
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-051",
 "title": "What the listing covers",
 "state": "current",
 "statement": "The app lists .md, .markdown and .mdx files under the document's folder to depth 8, skipping hidden and build folders and never following links.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 116,
   "kind": "contract",
   "says": "depth, links, skipped folders"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 140,
   "kind": "contract",
   "says": "stays within parent"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Three types and a subfolder",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     },
     {
      "name": "n/b.markdown",
      "text": ""
     },
     {
      "name": "n/s/c.mdx",
      "text": ""
     },
     {
      "name": "n/s/d.MD",
      "text": ""
     },
     {
      "name": "n/s/e.txt",
      "text": ""
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "paths",
     "op": "length",
     "value": 4
    },
    {
     "step": "r",
     "observe": "paths",
     "op": "contains",
     "value": "s/c.mdx"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Skipped folders",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     },
     {
      "name": "n/node_modules/x.md",
      "text": ""
     },
     {
      "name": "n/.hid/y.md",
      "text": ""
     },
     {
      "name": "n/dist/z.md",
      "text": ""
     },
     {
      "name": "n/target/w.md",
      "text": ""
     },
     {
      "name": "o.md",
      "text": ""
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "paths",
     "op": "length",
     "value": 1
    }
   ]
  },
  {
   "id": "N2",
   "title": "Linked folder not followed",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     },
     {
      "name": "out/q.md",
      "text": ""
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ],
     "symlink": "n/l -> out"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "paths",
     "op": "length",
     "value": 1
    }
   ]
  },
  {
   "id": "B1",
   "title": "Depth 8 in, depth 9 out",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     },
     {
      "name": "n/1/2/3/4/5/6/7/in.md",
      "text": ""
     },
     {
      "name": "n/1/2/3/4/5/6/7/8/out.md",
      "text": ""
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "paths",
     "op": "contains",
     "value": "1/2/3/4/5/6/7/in.md"
    },
    {
     "step": "r",
     "observe": "paths",
     "op": "not_contains",
     "value": "1/2/3/4/5/6/7/8/out.md"
    }
   ]
  },
  {
   "id": "B2",
   "title": "Not recursive",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "# Alpha\n"
     },
     {
      "name": "n/s/c.md",
      "text": ""
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": false
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "paths",
     "op": "length",
     "value": 1
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-052",
 "title": "Listing over its caps",
 "state": "disputed",
 "statement": "The app bounds the listing at 1,000 files, 20 MiB total and 2 MiB per file, and either fails or truncates beyond that.",
 "sources": [
  {
   "path": "docs/plans/viewright-markdown-architecture-v2-packetized/reference/ACCEPTANCE-MATRIX.md",
   "line": 78,
   "kind": "doc",
   "says": "bounded and hard-fails rather than truncating"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 140,
   "kind": "contract",
   "says": "proposes partial result with truncated:true"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 77,
   "kind": "contract",
   "says": "failing is listed as a defect"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Over 1,000 files, 20 MiB total or 2 MiB for one file, must the index refuse the request (FS-005) or return a partial list with truncated:true (C9)?",
 "cases": []
}
```

```json requirement
{
 "id": "VR-MD-053",
 "title": "Titles ignore code fences",
 "state": "pending",
 "statement": "The app titles a listed file by its first level-1 heading, not a '# ' line inside a code block.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 78,
   "kind": "contract",
   "says": "known defect"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Comment in a fence",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "```sh\n# not a title\n```\n\n# Real\n"
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "titles",
     "op": "contains",
     "value": "Real"
    },
    {
     "step": "r",
     "observe": "titles",
     "op": "not_contains",
     "value": "not a title"
    }
   ]
  },
  {
   "id": "P1",
   "title": "BOM before heading",
   "given": {
    "files": [
     {
      "name": "n/a.md",
      "text": "﻿# Marked\n"
     }
    ],
    "state": {
     "open": [
      "n/a.md"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "index_folder",
     "inputs": {
      "document": {
       "path": "n/a.md"
      },
      "consent": true,
      "recursive": true
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "titles",
     "op": "contains",
     "value": "Marked"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-054",
 "title": "H2 as fallback title",
 "state": "disputed",
 "statement": "The app titles a file with no H1 by its first H2.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/markdown_index.rs",
   "line": 154,
   "kind": "code",
   "says": "comment promises H2 fallback"
  },
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 78,
   "kind": "contract",
   "says": "only H1 is implemented"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Should a file with no H1 take its first H2 as title, or have none?",
 "cases": []
}
```

## Remote images

Opt-in per origin and document.

```json requirement
{
 "id": "VR-MD-060",
 "title": "Remote images are blocked until allowed",
 "state": "current",
 "statement": "The app loads no remote Markdown image until the user allows its origin for that document.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 57,
   "kind": "doc",
   "says": "blocked then allowed per origin"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Open requests nothing",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "network_requests",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "Fetch without permission",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com/p.png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Fetch after allowing",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com/p.png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "r",
     "observe": "mime",
     "op": "is",
     "value": "image/png"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Another origin stays blocked",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://other.example.com/p.png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Same host, other port is another origin",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com:8443/p.png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N4",
   "title": "Withdrawn",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "w",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": false,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com/p.png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-061",
 "title": "Permission belongs to one document opening",
 "state": "current",
 "statement": "The app clears an image permission when the user switches documents; it never carries to another document or a later opening.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 58,
   "kind": "doc",
   "says": "cleared on switch"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Other document",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     },
     {
      "name": "b.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md",
      "b.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "b.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com/p.png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Other session id",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "22222222-2222-2222-2222-222222222222",
      "url": "https://img.example.com/p.png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Not an open document",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": []
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-062",
 "title": "Only still PNG or JPEG",
 "state": "current",
 "statement": "The app shows allowed remote images only when they are static PNG or JPEG.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 58,
   "kind": "doc",
   "says": "types"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "GIF",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png",
     "/a.gif": "a GIF served as image/gif"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com/a.gif"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N2",
   "title": "SVG",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png",
     "/a.svg": "an SVG served as image/svg+xml"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com/a.svg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Animated PNG",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png",
     "/anim.png": "a two-frame APNG served as image/png"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com/anim.png"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "P1",
   "title": "JPEG",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ],
    "state": {
     "open": [
      "a.md"
     ],
     "img.example.com": "public server returning a valid 1x1 still PNG at /p.png as image/png",
     "/a.jpg": "a valid JPEG served as image/jpeg"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "allow_image_origin",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "origin": "https://img.example.com",
      "allowed": true,
      "session": "11111111-1111-1111-1111-111111111111"
     }
    },
    {
     "as": "r",
     "action": "fetch_image",
     "inputs": {
      "document": {
       "path": "a.md"
      },
      "session": "11111111-1111-1111-1111-111111111111",
      "url": "https://img.example.com/a.jpg"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "mime",
     "op": "is",
     "value": "image/jpeg"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-MD-063",
 "title": "Remote image safety limits",
 "state": "unknown",
 "statement": "The app fetches images only from public addresses, follows redirects only within the origin (3), caps them at 4 MiB, 8192 px a side and 16 megapixels, with 10 s, 16 origins and 32 pending requests, and rejects URLs with credentials or a mismatched content type.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/remote_images.rs",
   "line": 3,
   "kind": "code",
   "says": "code-only limits"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Are these remote-image limits (public addresses only, same-origin redirects, 4 MiB, 8192 px, 16 MP, 10 s, 16 origins, 32 requests, no credentials) the required behaviour?",
 "cases": []
}
```

```json requirement
{
 "id": "VR-MD-064",
 "title": "Print reuses only approved images",
 "state": "current",
 "statement": "The app's print of a Markdown document uses remote images already approved and displayed, and does not load unapproved ones.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 59,
   "kind": "doc",
   "says": "print rule"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Unapproved image not fetched by print",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "![x](https://img.example.com/p.png)\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_markdown",
     "inputs": {
      "file": {
       "path": "a.md"
      },
      "settings": {
       "action_after_open": "print"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "network_requests",
     "op": "length",
     "value": 0
    }
   ]
  }
 ]
}
```
