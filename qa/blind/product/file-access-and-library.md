# File access, explorer and library

The page is not trusted with the disk: the native side grants exact files (ACCESS), lists and searches folders for the sidebar (EXPLORER) and keeps recents, pins, view state, tabs and the saved session (LIB). Source note: the 29 October 2026 contract predates `document-workspace` 0.3.0 and 0.4.0, which stopped listing from granting and added the network-folder rules; those later changelog entries supersede the contract's description of listing grants (D1, D3). Case `state` keys describe set-up that is not a plain file.

## Actions

```json actions
[
 {
  "name": "grant_open",
  "means": "The user opens a file by an OS route: open dialog, drop, launch argument or OS open event",
  "inputs": {
   "file": "the file",
   "via": "dialog | drop | argv | os_event"
  },
  "answers": {
   "granted_path": "the path later reads use"
  },
  "interface": "window"
 },
 {
  "name": "read_document",
  "means": "The page asks to read a document",
  "inputs": {
   "path": "file path"
  },
  "answers": {
   "content": "decoded text"
  },
  "interface": "internal"
 },
 {
  "name": "write_document",
  "means": "The page asks to write text to a path",
  "inputs": {
   "path": "file path",
   "content": "text"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "save_as",
  "means": "The user picks a target in the native save dialog and the document is written there",
  "inputs": {
   "target": "chosen path",
   "content": "text"
  },
  "answers": {
   "granted_path": "written path"
  },
  "interface": "window"
 },
 {
  "name": "regrant_saved_target",
  "means": "The page asks for access again to a file it wrote",
  "inputs": {
   "path": "file path"
  },
  "answers": {
   "granted_path": "path"
  },
  "interface": "internal"
 },
 {
  "name": "exchange_recent_token",
  "means": "The page exchanges a one-shot recent-file token for access",
  "inputs": {
   "token": "token from list_recent or load_session"
  },
  "answers": {
   "granted_path": "path"
  },
  "interface": "internal"
 },
 {
  "name": "issue_recent_tokens",
  "means": "The page lists recents or the session, which issues tokens",
  "inputs": {
   "count": "number of tokens issued, oldest first"
  },
  "answers": {
   "first_token": "oldest token issued",
   "second_token": "second oldest",
   "last_token": "newest"
  },
  "interface": "internal"
 },
 {
  "name": "list_folder",
  "means": "The sidebar lists one folder level",
  "inputs": {
   "dir": "folder",
   "keep": "one child name to keep past the cap"
  },
  "answers": {
   "names": "entry names in order",
   "kinds": "name:kind pairs",
   "truncated": "true when cut",
   "count": "number of entries",
   "first_path": "path of the first file entry"
  },
  "interface": "window"
 },
 {
  "name": "open_from_sidebar",
  "means": "The user opens a file row in the sidebar",
  "inputs": {
   "path": "file path"
  },
  "answers": {
   "granted_path": "path"
  },
  "interface": "window"
 },
 {
  "name": "reveal",
  "means": "Show a folder or file in Finder or File Explorer",
  "inputs": {
   "path": "path"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "watch_folder",
  "means": "The sidebar watches an expanded folder",
  "inputs": {
   "dir": "folder"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "locations",
  "means": "The sidebar asks for its Locations",
  "inputs": {},
  "answers": {
   "kinds": "location kinds listed",
   "dirs": "their folders"
  },
  "interface": "window"
 },
 {
  "name": "folder_search",
  "means": "Search the text files of a folder",
  "inputs": {
   "root": "folder",
   "query": "text or pattern",
   "match_case": "bool",
   "whole_word": "bool",
   "pattern": "bool: query is a regular expression"
  },
  "answers": {
   "files": "paths with matches",
   "matches": "number of matches",
   "lines": "1-based line numbers",
   "longest_line_text": "characters in the longest returned line text",
   "end": "complete | limit_reached | cancelled"
  },
  "interface": "window"
 },
 {
  "name": "open_stream",
  "means": "A viewer opens the binary stream of an open file",
  "inputs": {
   "path": "granted file"
  },
  "answers": {
   "url": "viewright-stream URL"
  },
  "interface": "internal"
 },
 {
  "name": "fetch_stream",
  "means": "Fetch a stream URL",
  "inputs": {
   "url": "stream URL"
  },
  "answers": {
   "body": "bytes as text"
  },
  "interface": "internal"
 },
 {
  "name": "close_tab",
  "means": "The user closes the file's tab",
  "inputs": {
   "path": "file path"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "change_outside",
  "means": "Another program changes a file",
  "inputs": {
   "path": "file",
   "change": "write | replace_by_rename | delete | move",
   "content": "new text"
  },
  "answers": {
   "reports": "change reports the app gave for this file",
   "tab_notice": "what the tab tells the user",
   "offers": "actions offered"
  },
  "interface": "internal"
 },
 {
  "name": "edit_unsaved",
  "means": "The user types in an open document without saving",
  "inputs": {
   "path": "file",
   "content": "text"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "launch_app",
  "means": "Start the app on the case's data folders",
  "inputs": {
   "previous_data": "folder holding an earlier release's flat data, if any"
  },
  "answers": {
   "running": "true when a window opened",
   "message": "startup message shown",
   "recent_count": "recent files listed",
   "data_folder": "folder the stores were opened in",
   "previous_data_unchanged": "true when no byte of the earlier folder changed",
   "quarantined_copy": "text of the set-aside database file, if any",
   "quarantined_name": "its name"
  },
  "interface": "window"
 },
 {
  "name": "record_open",
  "means": "A document is opened and recorded as recent",
  "inputs": {
   "path": "file",
   "count": "open this many distinct files in order (f1..fN)"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "list_recent",
  "means": "The sidebar lists recent files",
  "inputs": {
   "limit": "rows asked for"
  },
  "answers": {
   "count": "rows",
   "paths": "display paths, newest first"
  },
  "interface": "window"
 },
 {
  "name": "toggle_pin",
  "means": "Pin or unpin a file or folder",
  "inputs": {
   "path": "path",
   "kind": "file | dir"
  },
  "answers": {
   "pinned": "new state"
  },
  "interface": "window"
 },
 {
  "name": "list_pins",
  "means": "The sidebar lists pins",
  "inputs": {},
  "answers": {
   "paths": "pinned paths in order"
  },
  "interface": "window"
 },
 {
  "name": "set_view",
  "means": "The user changes view position in a document",
  "inputs": {
   "path": "file",
   "page": "PDF page",
   "zoom": "zoom"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "open_doc",
  "means": "Open a file in a tab",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "page": "shown PDF page",
   "zoom": "shown zoom",
   "tabs": "open tabs",
   "active": "active tab"
  },
  "interface": "window"
 },
 {
  "name": "new_note",
  "means": "Create an untitled note with text",
  "inputs": {
   "content": "text"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "restart",
  "means": "Quit and start the app again",
  "inputs": {},
  "answers": {
   "tabs": "restored tabs",
   "active": "active tab",
   "draft_text": "text of the restored untitled note"
  },
  "interface": "window"
 },
 {
  "name": "close",
  "means": "Close a tab",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "tabs": "open tabs",
   "active": "active tab",
   "prompted": "true when asked to confirm"
  },
  "interface": "window"
 },
 {
  "name": "reopen_closed",
  "means": "Reopen the most recently closed tab (Ctrl+Shift+T)",
  "inputs": {
   "times": "how many presses"
  },
  "answers": {
   "tabs": "open tabs"
  },
  "interface": "window"
 },
 {
  "name": "quit",
  "means": "Quit the app",
  "inputs": {},
  "answers": {
   "prompted": "true when asked to confirm",
   "running": "still running until answered"
  },
  "interface": "window"
 },
 {
  "name": "clear_history",
  "means": "Settings > Privacy > Clear all history, confirmed",
  "inputs": {
   "confirm": "true or false"
  },
  "answers": {
   "dialog_text": "confirmation wording",
   "recent_count": "recents after",
   "pin_count": "pins after",
   "session_count": "saved tabs after",
   "settings_changed": "true when a setting changed",
   "stores_with_paths": "stores still holding a document path or text"
  },
  "interface": "window"
 }
]
```

## Requirements

### VR-ACCESS-001 Only granted files are readable

```json requirement
{
 "id": "VR-ACCESS-001",
 "title": "Only granted files are readable",
 "state": "current",
 "statement": "The app reads a file for its page only after the user, or a user-driven path, has put that exact file in the path broker.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 13,
   "kind": "contract",
   "says": "A file is readable or writable only after a user-driven path put its exact path in the broker"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 48,
   "kind": "doc",
   "says": "Renderer does not get blanket disk access"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "a dropped file reads",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "hello"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "drop"
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "from": "g.granted_path"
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
     "observe": "content",
     "op": "is",
     "value": "hello"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a never-granted file is refused",
   "given": {
    "files": [
     {
      "name": "secret.txt",
      "text": "s"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "secret.txt"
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
    }
   ]
  },
  {
   "id": "N2",
   "title": "granting one file does not grant its neighbour",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     },
     {
      "name": "b.txt",
      "text": "other"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "b.txt"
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
    }
   ]
  },
  {
   "id": "B1",
   "title": "a dot-dot path from a granted folder to an ungranted file is refused",
   "given": {
    "files": [
     {
      "name": "sub/a.txt",
      "text": "x"
     },
     {
      "name": "secret.txt",
      "text": "s"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "sub/a.txt"
      },
      "via": "argv"
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "sub/../secret.txt"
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
    }
   ]
  }
 ]
}
```

### VR-ACCESS-002 Listing grants nothing

```json requirement
{
 "id": "VR-ACCESS-002",
 "title": "Listing grants nothing",
 "state": "current",
 "statement": "Listing a folder in the sidebar grants no file; a supported file is granted only when the user opens that row.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/CHANGELOG.md",
   "line": 81,
   "kind": "doc",
   "says": "0.3.0: listing grants nothing; explorer_open_file grants one supported file when the user opens it"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "opening a listed row grants it",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "# A"
     }
    ]
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    },
    {
     "as": "o",
     "action": "open_from_sidebar",
     "inputs": {
      "path": {
       "path": "d/a.md"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "from": "o.granted_path"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "content",
     "op": "is",
     "value": "# A"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a listed file that was not opened cannot be read",
   "given": {
    "files": [
     {
      "name": "d/a.md",
      "text": "# A"
     }
    ]
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "d/a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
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
   "title": "an unsupported file is never granted",
   "given": {
    "files": [
     {
      "name": "d/x.bin",
      "text": "bin"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_from_sidebar",
     "inputs": {
      "path": {
       "path": "d/x.bin"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "d/x.bin"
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
     "step": "r",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B1",
   "title": "a folder cannot be opened as a file",
   "given": {
    "folders": [
     "d/inner"
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_from_sidebar",
     "inputs": {
      "path": {
       "path": "d/inner"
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

### VR-ACCESS-003 Unopened network folders are not contacted

```json requirement
{
 "id": "VR-ACCESS-003",
 "title": "Unopened network folders are not contacted",
 "state": "current",
 "statement": "On Windows the app refuses, from the path text alone, to list, watch, search, reveal or open in a network folder unless it is at or above a granted file, at or below a pinned folder, or in the user's own home, Desktop, Documents, Downloads or OneDrive folders.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/CHANGELOG.md",
   "line": 47,
   "kind": "doc",
   "says": "0.4.0 security rule and the three ways a network folder passes"
  },
  {
   "path": "src-tauri/document-workspace/src/explorer.rs",
   "line": 164,
   "kind": "code",
   "says": "refusal words"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "an unopened share is refused",
   "given": {},
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": "\\\\vr-nohost\\share"
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "l",
     "observe": "reason",
     "op": "contains",
     "value": "this network folder is not open"
    }
   ]
  },
  {
   "id": "P1",
   "title": "a folder above a granted network file passes the check",
   "given": {
    "state": {
     "granted": [
      "\\\\vr-nohost\\share\\docs\\sub\\a.md"
     ]
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": "\\\\vr-nohost\\share\\docs"
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "reason",
     "op": "not_contains",
     "value": "network folder is not open"
    }
   ]
  },
  {
   "id": "N2",
   "title": "a sibling of the granted file's folder is refused",
   "given": {
    "state": {
     "granted": [
      "\\\\vr-nohost\\share\\docs\\a.md"
     ]
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": "\\\\vr-nohost\\share\\other"
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "reason",
     "op": "contains",
     "value": "this network folder is not open"
    }
   ]
  },
  {
   "id": "P2",
   "title": "everything below a pinned network folder passes",
   "given": {
    "state": {
     "pinned_folders": [
      "\\\\vr-nohost\\share\\team"
     ]
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": "\\\\vr-nohost\\share\\team\\deep\\er"
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "reason",
     "op": "not_contains",
     "value": "network folder is not open"
    }
   ]
  },
  {
   "id": "B1",
   "title": "dot-dot in a network path is refused even under a pin",
   "given": {
    "state": {
     "pinned_folders": [
      "\\\\vr-nohost\\share\\team"
     ]
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": "\\\\vr-nohost\\share\\team\\..\\private"
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "reason",
     "op": "contains",
     "value": "this network folder is not open"
    }
   ]
  },
  {
   "id": "B2",
   "title": "bare slashes name no server and are refused",
   "given": {
    "state": {
     "granted": [
      "\\\\vr-nohost\\share\\a.md"
     ]
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": "\\\\"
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
   "id": "N3",
   "title": "folder search is held to the same rule",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": "\\\\vr-nohost\\share",
      "query": "a"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "reason",
     "op": "contains",
     "value": "this network folder is not open"
    }
   ]
  }
 ]
}
```

### VR-ACCESS-004 Links to network places are not followed

```json requirement
{
 "id": "VR-ACCESS-004",
 "title": "Links to network places are not followed",
 "state": "current",
 "statement": "The app lists a local link or junction that leads to an unopened network place as kind other, and refuses to open, reveal, pin, search or read through it.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/CHANGELOG.md",
   "line": 53,
   "kind": "doc",
   "says": "0.4.0: read, not followed"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "listed as other",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "links": {
      "d/share.md": "\\\\vr-nohost\\share\\a.md"
     }
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "kinds",
     "op": "contains",
     "value": "share.md:other"
    }
   ]
  },
  {
   "id": "N1",
   "title": "cannot be opened",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "links": {
      "d/share.md": "\\\\vr-nohost\\share\\a.md"
     }
    }
   },
   "when": [
    {
     "as": "o",
     "action": "open_from_sidebar",
     "inputs": {
      "path": {
       "path": "d/share.md"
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
   "id": "N2",
   "title": "cannot be searched through",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "links": {
      "d/j": "\\\\vr-nohost\\share"
     }
    }
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d/j"
      },
      "query": "a"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  }
 ]
}
```

### VR-ACCESS-005 Stream URLs die on revoke

```json requirement
{
 "id": "VR-ACCESS-005",
 "title": "Stream URLs die on revoke",
 "state": "current",
 "statement": "The app serves binary documents through an opaque stream token that stops working once the file's tab is closed.",
 "sources": [
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 67,
   "kind": "doc",
   "says": "revocable viewright-stream tokens"
  },
  {
   "path": "PRODUCT.md",
   "line": 197,
   "kind": "doc",
   "says": "one live per file; revoke_path removes all tokens"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "live URL serves the bytes",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.4 a"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.pdf"
      },
      "via": "dialog"
     }
    },
    {
     "as": "s",
     "action": "open_stream",
     "inputs": {
      "path": {
       "from": "g.granted_path"
      }
     }
    },
    {
     "as": "f",
     "action": "fetch_stream",
     "inputs": {
      "url": {
       "from": "s.url"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "body",
     "op": "is",
     "value": "%PDF-1.4 a"
    },
    {
     "step": "s",
     "observe": "url",
     "op": "not_contains",
     "value": "a.pdf"
    }
   ]
  },
  {
   "id": "N1",
   "title": "closed tab's URL is refused",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.4 a"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.pdf"
      },
      "via": "dialog"
     }
    },
    {
     "as": "s",
     "action": "open_stream",
     "inputs": {
      "path": {
       "from": "g.granted_path"
      }
     }
    },
    {
     "as": "c",
     "action": "close_tab",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    },
    {
     "as": "f",
     "action": "fetch_stream",
     "inputs": {
      "url": {
       "from": "s.url"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B1",
   "title": "closing one tab leaves another file's URL alive",
   "given": {
    "files": [
     {
      "name": "a.pdf",
      "text": "%PDF-1.4 a"
     },
     {
      "name": "b.pdf",
      "text": "%PDF-1.4 b"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.pdf"
      },
      "via": "dialog"
     }
    },
    {
     "as": "h",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "b.pdf"
      },
      "via": "dialog"
     }
    },
    {
     "as": "s",
     "action": "open_stream",
     "inputs": {
      "path": {
       "from": "h.granted_path"
      }
     }
    },
    {
     "as": "c",
     "action": "close_tab",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    },
    {
     "as": "f",
     "action": "fetch_stream",
     "inputs": {
      "url": {
       "from": "s.url"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "body",
     "op": "is",
     "value": "%PDF-1.4 b"
    }
   ]
  }
 ]
}
```

### VR-ACCESS-006 Revoke ignores path case

```json requirement
{
 "id": "VR-ACCESS-006",
 "title": "Revoke ignores path case",
 "state": "current",
 "statement": "Revoking a file removes access under any case spelling of its path on macOS and Windows.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 81,
   "kind": "contract",
   "says": "C8"
  },
  {
   "path": "docs/PARITY.md",
   "line": 72,
   "kind": "doc",
   "says": "Broker revoke_path matches case-insensitively on both"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "revoke with other case kills the grant",
   "given": {
    "files": [
     {
      "name": "Notes.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "Notes.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "c",
     "action": "close_tab",
     "inputs": {
      "path": {
       "path": "NOTES.TXT"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "Notes.txt"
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
    }
   ]
  },
  {
   "id": "N1",
   "title": "a different name is not revoked",
   "given": {
    "files": [
     {
      "name": "Notes.txt",
      "text": "n"
     }
    ],
    "state": {
     "also_present": "Note.txt is not open"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "Notes.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "c",
     "action": "close_tab",
     "inputs": {
      "path": {
       "path": "Note.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "Notes.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "content",
     "op": "is",
     "value": "n"
    }
   ]
  }
 ]
}
```

### VR-ACCESS-007 Browsing keeps macOS quarantine

```json requirement
{
 "id": "VR-ACCESS-007",
 "title": "Browsing keeps macOS quarantine",
 "state": "pending",
 "statement": "A view grant (listing, pin, recent token) does not change the file's attributes; on macOS only an explicit open may remove com.apple.quarantine.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 77,
   "kind": "decision",
   "says": "Resolved by owner chat 2026-10-29; change is RightKit's"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 41,
   "kind": "contract",
   "says": "known defect"
  }
 ],
 "platforms": [
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "listing a folder keeps the mark",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>a</p>"
     }
    ],
    "state": {
     "quarantined": [
      "d/a.html"
     ],
     "check_after": "com.apple.quarantine still set on d/a.html"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a pinned quarantined file keeps the mark after the sidebar loads pins",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<p>a</p>"
     }
    ],
    "state": {
     "quarantined": [
      "a.html"
     ],
     "pinned_files": [
      "a.html"
     ],
     "check_after": "com.apple.quarantine still set on a.html"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "locations",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  }
 ]
}
```

### VR-ACCESS-008 Viewing does not grant writing

```json requirement
{
 "id": "VR-ACCESS-008",
 "title": "Viewing does not grant writing",
 "state": "pending",
 "statement": "A file granted only for viewing cannot be written until a save path grants it for writing.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 79,
   "kind": "contract",
   "says": "Proposed; resolves D2"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 42,
   "kind": "contract",
   "says": "today read grant equals write grant"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "a pinned, never-opened file cannot be overwritten",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "old"
     }
    ],
    "state": {
     "pinned_files": [
      "a.txt"
     ],
     "pins_listed": true
    }
   },
   "when": [
    {
     "as": "w",
     "action": "write_document",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "new"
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
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P1",
   "title": "a save-dialog target is writable",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "new.txt"
      },
      "content": "v"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:new.txt",
     "op": "is",
     "value": "v"
    }
   ]
  }
 ]
}
```

### VR-ACCESS-009 Grants end with the last tab

```json requirement
{
 "id": "VR-ACCESS-009",
 "title": "Grants end with the last tab",
 "state": "pending",
 "statement": "The app revokes a file's read grant when no tab holds it.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 78,
   "kind": "contract",
   "says": "Proposed (fixes D3)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "read refused after the only tab closes",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "c",
     "action": "close_tab",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "a.txt"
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
    }
   ]
  },
  {
   "id": "N1",
   "title": "a pinned file's closed tab also loses access",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "pinned_files": [
      "a.txt"
     ]
    }
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "c",
     "action": "close_tab",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "a.txt"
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
    }
   ]
  }
 ]
}
```

### VR-ACCESS-010 Re-grant only for recent writes

```json requirement
{
 "id": "VR-ACCESS-010",
 "title": "Re-grant only for recent writes",
 "state": "current",
 "statement": "The app re-grants a written file only if it is among the last 8 paths the app itself wrote, and refuses every other path.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 192,
   "kind": "doc",
   "says": "refuses any path outside the last 8 written targets"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 66,
   "kind": "doc",
   "says": "cannot grant an arbitrary file"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "the file just written is re-granted",
   "given": {},
   "when": [
    {
     "as": "w1",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f1.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "r",
     "action": "regrant_saved_target",
     "inputs": {
      "path": {
       "path": "f1.txt"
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
    }
   ]
  },
  {
   "id": "N1",
   "title": "an existing file the app never wrote is refused",
   "given": {
    "files": [
     {
      "name": "x.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "regrant_saved_target",
     "inputs": {
      "path": {
       "path": "x.txt"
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
    }
   ]
  },
  {
   "id": "B1",
   "title": "the eighth most recent write is still accepted",
   "given": {},
   "when": [
    {
     "as": "w1",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f1.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w2",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f2.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w3",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f3.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w4",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f4.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w5",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f5.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w6",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f6.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w7",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f7.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w8",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f8.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "r",
     "action": "regrant_saved_target",
     "inputs": {
      "path": {
       "path": "f1.txt"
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
    }
   ]
  },
  {
   "id": "B2",
   "title": "the ninth most recent write is refused",
   "given": {},
   "when": [
    {
     "as": "w1",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f1.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w2",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f2.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w3",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f3.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w4",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f4.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w5",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f5.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w6",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f6.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w7",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f7.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w8",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f8.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "w9",
     "action": "save_as",
     "inputs": {
      "target": {
       "path": "f9.txt"
      },
      "content": "c"
     }
    },
    {
     "as": "r",
     "action": "regrant_saved_target",
     "inputs": {
      "path": {
       "path": "f1.txt"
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
    }
   ]
  }
 ]
}
```

### VR-ACCESS-011 Recent tokens are single use

```json requirement
{
 "id": "VR-ACCESS-011",
 "title": "Recent tokens are single use",
 "state": "current",
 "statement": "A recent-file token grants access once; at most 256 unused tokens are remembered, oldest dropped first.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 195,
   "kind": "doc",
   "says": "256 bounded LRU, consumed on use"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "first exchange grants",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "a"
     }
    ],
    "state": {
     "recent_files": [
      "a.txt"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "issue_recent_tokens",
     "inputs": {
      "count": 1
     }
    },
    {
     "as": "x",
     "action": "exchange_recent_token",
     "inputs": {
      "token": {
       "from": "i.first_token"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "from": "x.granted_path"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "content",
     "op": "is",
     "value": "a"
    }
   ]
  },
  {
   "id": "N1",
   "title": "replay is refused",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "recent_files": [
      "a.txt"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "issue_recent_tokens",
     "inputs": {
      "count": 1
     }
    },
    {
     "as": "x",
     "action": "exchange_recent_token",
     "inputs": {
      "token": {
       "from": "i.first_token"
      }
     }
    },
    {
     "as": "y",
     "action": "exchange_recent_token",
     "inputs": {
      "token": {
       "from": "i.first_token"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "y",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N2",
   "title": "an invented token is refused",
   "given": {},
   "when": [
    {
     "as": "x",
     "action": "exchange_recent_token",
     "inputs": {
      "token": "not-a-token"
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B1",
   "title": "the oldest of 257 tokens is dropped",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "recent_files": [
      "a.txt"
     ]
    }
   },
   "when": [
    {
     "as": "i",
     "action": "issue_recent_tokens",
     "inputs": {
      "count": 257
     }
    },
    {
     "as": "x",
     "action": "exchange_recent_token",
     "inputs": {
      "token": {
       "from": "i.first_token"
      }
     }
    },
    {
     "as": "y",
     "action": "exchange_recent_token",
     "inputs": {
      "token": {
       "from": "i.second_token"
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
     "step": "y",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  }
 ]
}
```

### VR-ACCESS-012 One data root for every build

```json requirement
{
 "id": "VR-ACCESS-012",
 "title": "One data root for every build",
 "state": "current",
 "statement": "Installed, installed-dev and viewright-dev builds keep their stores in the per-user data folder Orthic Labs/ViewRight; the folder never depends on the build profile.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 74,
   "kind": "contract",
   "says": "C1"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 90,
   "kind": "decision",
   "says": "installed dev builds use the production folder"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "release build uses the root",
   "given": {
    "state": {
     "build": "release"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "launch_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "data_folder",
     "op": "matches",
     "value": "Orthic Labs[/\\\\]ViewRight$"
    }
   ]
  },
  {
   "id": "N1",
   "title": "an installed dev build does not use ViewRightDev",
   "given": {
    "state": {
     "build": "installed dev"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "launch_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "data_folder",
     "op": "not_contains",
     "value": "ViewRightDev"
    },
    {
     "step": "a",
     "observe": "data_folder",
     "op": "matches",
     "value": "Orthic Labs[/\\\\]ViewRight$"
    }
   ]
  }
 ]
}
```

### VR-ACCESS-013 Earlier data is copied, never deleted

```json requirement
{
 "id": "VR-ACCESS-013",
 "title": "Earlier data is copied, never deleted",
 "state": "current",
 "statement": "On launch the app copies an earlier release's flat ViewRight folder into the app root once, leaves the old folder untouched, and never overwrites a document already in the root.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 63,
   "kind": "contract",
   "says": "older flat folder copied, byte-verified, marked, never deleted"
  },
  {
   "path": "src-tauri/document-workspace/src/legacy_import.rs",
   "line": 1,
   "kind": "code",
   "says": "old folder only read"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "old recents appear and the old folder is unchanged",
   "given": {
    "folders": [
     "old"
    ],
    "state": {
     "old_database_recent_files": [
      "a.md",
      "b.md"
     ],
     "app_root": "empty"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "launch_app",
     "inputs": {
      "previous_data": {
       "path": "old"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "recent_count",
     "op": "is",
     "value": 2
    },
    {
     "step": "a",
     "observe": "previous_data_unchanged",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "a second launch does not import again",
   "given": {
    "folders": [
     "old"
    ],
    "state": {
     "old_database_recent_files": [
      "a.md",
      "b.md"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "launch_app",
     "inputs": {
      "previous_data": {
       "path": "old"
      }
     }
    },
    {
     "as": "b",
     "action": "launch_app",
     "inputs": {
      "previous_data": {
       "path": "old"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "recent_count",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "N1",
   "title": "a damaged old database does not block launch",
   "given": {
    "files": [
     {
      "name": "old/viewright.db",
      "text": "this is not a database"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "launch_app",
     "inputs": {
      "previous_data": {
       "path": "old"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "running",
     "op": "is",
     "value": true
    },
    {
     "step": "a",
     "observe": "previous_data_unchanged",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-ACCESS-014 A corrupt database is set aside

```json requirement
{
 "id": "VR-ACCESS-014",
 "title": "A corrupt database is set aside",
 "state": "current",
 "statement": "The app keeps a corrupt viewright.db as viewright.db.corrupt-<unix seconds> and starts a fresh one; it never runs on an in-memory store and exits with a message when the database cannot be opened.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 87,
   "kind": "contract",
   "says": "C14"
  },
  {
   "path": "CHANGELOG.md",
   "line": 137,
   "kind": "doc",
   "says": "bad file moved aside, persistent database rebuilt"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "corrupt file kept byte for byte",
   "given": {
    "files": [
     {
      "name": "viewright.db",
      "text": "garbage, not sqlite"
     }
    ],
    "state": {
     "app_root": "."
    }
   },
   "when": [
    {
     "as": "a",
     "action": "launch_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "running",
     "op": "is",
     "value": true
    },
    {
     "step": "a",
     "observe": "quarantined_copy",
     "op": "is",
     "value": "garbage, not sqlite"
    },
    {
     "step": "a",
     "observe": "quarantined_name",
     "op": "matches",
     "value": "^viewright\\.db\\.corrupt-[0-9]+$"
    },
    {
     "step": "a",
     "observe": "recent_count",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "N1",
   "title": "a locked database ends startup and is unchanged",
   "given": {
    "files": [
     {
      "name": "viewright.db",
      "base64": ""
     }
    ],
    "state": {
     "app_root": ".",
     "viewright.db": "held under an exclusive lock by another process"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "launch_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "running",
     "op": "is",
     "value": false
    },
    {
     "step": "a",
     "observe": "message",
     "op": "contains",
     "value": "could not open its database"
    },
    {
     "step": "a",
     "observe": "file:viewright.db",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "B1",
   "title": "a database from a newer build still opens",
   "given": {
    "state": {
     "database": "valid, schema version 2 with the version 1 tables and one recent file that exists"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "launch_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "running",
     "op": "is",
     "value": true
    },
    {
     "step": "a",
     "observe": "recent_count",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-001 Sidebar locations

```json requirement
{
 "id": "VR-EXPLORER-001",
 "title": "Sidebar locations",
 "state": "current",
 "statement": "Locations lists Home, Desktop, Documents and Downloads plus iCloud Drive and browsable volumes on macOS, or OneDrive and local drives on Windows; only folders that exist are listed and network drives are not.",
 "sources": [
  {
   "path": "docs/PARITY.md",
   "line": 73,
   "kind": "doc",
   "says": "per-OS roots; network drives hidden"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 65,
   "kind": "contract",
   "says": "location list"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "home is listed",
   "given": {},
   "when": [
    {
     "as": "l",
     "action": "locations",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "kinds",
     "op": "contains",
     "value": "home"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a missing Downloads folder is not listed",
   "given": {
    "folders": [
     "home/Desktop"
    ],
    "state": {
     "isolated_home": "home"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "locations",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "kinds",
     "op": "not_contains",
     "value": "downloads"
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-002 Windows network drives hidden

```json requirement
{
 "id": "VR-EXPLORER-002",
 "title": "Windows network drives hidden",
 "state": "current",
 "statement": "On Windows a mapped network drive is not listed as a Location.",
 "sources": [
  {
   "path": "docs/PARITY.md",
   "line": 73,
   "kind": "doc",
   "says": "network drives hidden"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "mapped drive absent",
   "given": {
    "state": {
     "mapped_network_drive": "Z:"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "locations",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "dirs",
     "op": "not_contains",
     "value": "Z:\\"
    }
   ]
  },
  {
   "id": "P1",
   "title": "a local drive is present",
   "given": {},
   "when": [
    {
     "as": "l",
     "action": "locations",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "dirs",
     "op": "contains",
     "value": "C:\\"
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-003 One level, junk hidden, folders first

```json requirement
{
 "id": "VR-EXPLORER-003",
 "title": "One level, junk hidden, folders first",
 "state": "current",
 "statement": "A folder listing shows one level, folders before files, each in natural name order, without dot-prefixed names, desktop.ini, $recycle.bin or .DS_Store.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 65,
   "kind": "contract",
   "says": "one level, hidden and junk skipped, dirs then files natural order"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "order",
   "given": {
    "files": [
     {
      "name": "d/f10.txt",
      "text": "x"
     },
     {
      "name": "d/f2.txt",
      "text": "x"
     },
     {
      "name": "d/sub2/inner.txt",
      "text": "x"
     }
    ],
    "folders": [
     "d/sub10"
    ]
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "names",
     "op": "is",
     "value": [
      "sub2",
      "sub10",
      "f2.txt",
      "f10.txt"
     ]
    }
   ]
  },
  {
   "id": "N1",
   "title": "hidden and junk names are absent",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "x"
     },
     {
      "name": "d/.env",
      "text": "x"
     },
     {
      "name": "d/Desktop.INI",
      "text": "x"
     },
     {
      "name": "d/.DS_Store",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "names",
     "op": "is",
     "value": [
      "a.txt"
     ]
    }
   ]
  },
  {
   "id": "B1",
   "title": "an unsupported file is listed as other",
   "given": {
    "files": [
     {
      "name": "d/x.bin",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "kinds",
     "op": "contains",
     "value": "x.bin:other"
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-004 Listing cap

```json requirement
{
 "id": "VR-EXPLORER-004",
 "title": "Listing cap",
 "state": "current",
 "statement": "A listing returns at most 5,000 entries and says it was truncated; one named child being revealed is still included past the cap.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 83,
   "kind": "contract",
   "says": "C10"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 65,
   "kind": "contract",
   "says": "5,000 cap with truncated, one keep child"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "exactly 5000 is not truncated",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "generate": "d/f0001.txt .. d/f5000.txt"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 5000
    },
    {
     "step": "l",
     "observe": "truncated",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B2",
   "title": "5001 is cut",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "generate": "d/f0001.txt .. d/f5001.txt"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 5000
    },
    {
     "step": "l",
     "observe": "truncated",
     "op": "is",
     "value": true
    },
    {
     "step": "l",
     "observe": "names",
     "op": "not_contains",
     "value": "f5001.txt"
    }
   ]
  },
  {
   "id": "P1",
   "title": "the kept child survives the cut",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "generate": "d/f0001.txt .. d/f5003.txt"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      },
      "keep": "f5003.txt"
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 5001
    },
    {
     "step": "l",
     "observe": "names",
     "op": "contains",
     "value": "f5003.txt"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a keep value that is a path is ignored",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "generate": "d/f0001.txt .. d/f5001.txt"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      },
      "keep": "../f5001.txt"
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 5000
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-005 Links out of a folder are not listed

```json requirement
{
 "id": "VR-EXPLORER-005",
 "title": "Links out of a folder are not listed",
 "state": "current",
 "statement": "A symlink or junction whose target lies outside the listed folder is never listed.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 83,
   "kind": "contract",
   "says": "a symlink out of the folder is never listed"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "outward link absent",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "x"
     },
     {
      "name": "outside.txt",
      "text": "o"
     }
    ],
    "state": {
     "links": {
      "d/out.txt": "outside.txt"
     }
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "names",
     "op": "is",
     "value": [
      "a.txt"
     ]
    }
   ]
  },
  {
   "id": "P1",
   "title": "inward link listed",
   "given": {
    "files": [
     {
      "name": "d/sub/a.txt",
      "text": "x"
     }
    ],
    "state": {
     "links": {
      "d/in.txt": "d/sub/a.txt"
     }
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "names",
     "op": "contains",
     "value": "in.txt"
    }
   ]
  },
  {
   "id": "B1",
   "title": "a link to the folder itself is not listed",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "links": {
      "d/loop": "d"
     }
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "dir": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "names",
     "op": "not_contains",
     "value": "loop"
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-006 Folder search

```json requirement
{
 "id": "VR-EXPLORER-006",
 "title": "Folder search",
 "state": "current",
 "statement": "The app searches the text files of a chosen folder and its subfolders for literal text or a pattern, without searching PDF or Word files.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 24,
   "kind": "doc",
   "says": "feature"
  },
  {
   "path": "src-tauri/document-workspace/CHANGELOG.md",
   "line": 76,
   "kind": "doc",
   "says": "bounded, cancellable, plain or pattern, through every readable text file"
  },
  {
   "path": "src-tauri/document-workspace/src/folder_search.rs",
   "line": 1,
   "kind": "code",
   "says": "PDF and Word never read; match options"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "finds in a subfolder with line number",
   "given": {
    "files": [
     {
      "name": "d/sub/a.md",
      "text": "x\nneedle here\n"
     }
    ]
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d"
      },
      "query": "needle"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "matches",
     "op": "is",
     "value": 1
    },
    {
     "step": "s",
     "observe": "lines",
     "op": "is",
     "value": [
      2
     ]
    },
    {
     "step": "s",
     "observe": "end",
     "op": "is",
     "value": "complete"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a docx or pdf is not searched",
   "given": {
    "files": [
     {
      "name": "d/a.pdf",
      "text": "needle"
     },
     {
      "name": "d/b.docx",
      "text": "needle"
     }
    ]
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d"
      },
      "query": "needle"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "matches",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "P2",
   "title": "a pattern matches",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "10-20 and 3-4, not 5"
     }
    ]
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d"
      },
      "query": "\\d+-\\d+",
      "pattern": true
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "matches",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "N2",
   "title": "match case excludes another case",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "needle Needle NEEDLE"
     }
    ]
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d"
      },
      "query": "Needle",
      "match_case": true
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "matches",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "N3",
   "title": "whole word excludes a longer word",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "concat cat cats cat_1"
     }
    ]
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d"
      },
      "query": "cat",
      "whole_word": true
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "matches",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "N4",
   "title": "an invalid pattern is refused with a reason",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d"
      },
      "query": "(",
      "pattern": true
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
     "op": "contains",
     "value": "This pattern is not valid"
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-007 Returned line text is capped

```json requirement
{
 "id": "VR-EXPLORER-007",
 "title": "Returned line text is capped",
 "state": "current",
 "statement": "Each folder-search match returns at most 240 characters of its line.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/CHANGELOG.md",
   "line": 14,
   "kind": "doc",
   "says": "0.5.1 cap"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "long line is cut to 240",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaneedlebbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
     }
    ]
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d"
      },
      "query": "needle"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "longest_line_text",
     "op": "is",
     "value": 240
    },
    {
     "step": "s",
     "observe": "matches",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "a short line is returned whole",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "aa needle\n"
     }
    ]
   },
   "when": [
    {
     "as": "s",
     "action": "folder_search",
     "inputs": {
      "root": {
       "path": "d"
      },
      "query": "needle"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "longest_line_text",
     "op": "is",
     "value": 9
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-008 Folder search limits and skips

```json requirement
{
 "id": "VR-EXPLORER-008",
 "title": "Folder search limits and skips",
 "state": "unknown",
 "statement": "The app's folder search skips hidden entries, links, node_modules, target, binary files and files over 8 MiB, and stops at 2,000 matches, 20,000 files or 512 MiB; queries are 1 to 256 characters and the top of a drive is refused.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/folder_search.rs",
   "line": 39,
   "kind": "code",
   "says": "budgets exist only in code"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Are these folder-search skip rules and limits (8 MiB per file, 2,000 matches, 20,000 files, 512 MiB, 256-character query, hidden/node_modules/target skipped, drive root refused) intended product behaviour?",
 "cases": []
}
```

### VR-EXPLORER-009 Reveal needs no grant and reads nothing

```json requirement
{
 "id": "VR-EXPLORER-009",
 "title": "Reveal needs no grant and reads nothing",
 "state": "current",
 "statement": "Revealing a folder or unsupported file in the OS file manager works without a grant and gives the page no access to its content.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 80,
   "kind": "contract",
   "says": "explorer_reveal is metadata-only"
  },
  {
   "path": "src-tauri/document-workspace/src/explorer.rs",
   "line": 717,
   "kind": "code",
   "says": "no grant required"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "reveal an unsupported file",
   "given": {
    "files": [
     {
      "name": "d/x.bin",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "v",
     "action": "reveal",
     "inputs": {
      "path": {
       "path": "d/x.bin"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "v",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  },
  {
   "id": "N1",
   "title": "reveal does not grant",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "v",
     "action": "reveal",
     "inputs": {
      "path": {
       "path": "d/a.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "read_document",
     "inputs": {
      "path": {
       "path": "d/a.txt"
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
    }
   ]
  },
  {
   "id": "B1",
   "title": "a missing path is refused",
   "given": {
    "folders": [
     "d"
    ]
   },
   "when": [
    {
     "as": "v",
     "action": "reveal",
     "inputs": {
      "path": {
       "path": "d/gone.txt"
      }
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
  }
 ]
}
```

### VR-EXPLORER-010 At most 32 folder watches

```json requirement
{
 "id": "VR-EXPLORER-010",
 "title": "At most 32 folder watches",
 "state": "current",
 "statement": "The app keeps at most 32 live folder watches; arming another drops the oldest without an error.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 83,
   "kind": "contract",
   "says": "32 live watches, oldest evicted"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "33rd watch accepted and the first folder stops refreshing",
   "given": {
    "folders": [
     "d1",
     "d2",
     "d3",
     "d4",
     "d5",
     "d6",
     "d7",
     "d8",
     "d9",
     "d10",
     "d11",
     "d12",
     "d13",
     "d14",
     "d15",
     "d16",
     "d17",
     "d18",
     "d19",
     "d20",
     "d21",
     "d22",
     "d23",
     "d24",
     "d25",
     "d26",
     "d27",
     "d28",
     "d29",
     "d30",
     "d31",
     "d32",
     "d33"
    ]
   },
   "when": [
    {
     "as": "w1",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d1"
      }
     }
    },
    {
     "as": "w2",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d2"
      }
     }
    },
    {
     "as": "w3",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d3"
      }
     }
    },
    {
     "as": "w4",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d4"
      }
     }
    },
    {
     "as": "w5",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d5"
      }
     }
    },
    {
     "as": "w6",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d6"
      }
     }
    },
    {
     "as": "w7",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d7"
      }
     }
    },
    {
     "as": "w8",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d8"
      }
     }
    },
    {
     "as": "w9",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d9"
      }
     }
    },
    {
     "as": "w10",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d10"
      }
     }
    },
    {
     "as": "w11",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d11"
      }
     }
    },
    {
     "as": "w12",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d12"
      }
     }
    },
    {
     "as": "w13",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d13"
      }
     }
    },
    {
     "as": "w14",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d14"
      }
     }
    },
    {
     "as": "w15",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d15"
      }
     }
    },
    {
     "as": "w16",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d16"
      }
     }
    },
    {
     "as": "w17",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d17"
      }
     }
    },
    {
     "as": "w18",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d18"
      }
     }
    },
    {
     "as": "w19",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d19"
      }
     }
    },
    {
     "as": "w20",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d20"
      }
     }
    },
    {
     "as": "w21",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d21"
      }
     }
    },
    {
     "as": "w22",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d22"
      }
     }
    },
    {
     "as": "w23",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d23"
      }
     }
    },
    {
     "as": "w24",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d24"
      }
     }
    },
    {
     "as": "w25",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d25"
      }
     }
    },
    {
     "as": "w26",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d26"
      }
     }
    },
    {
     "as": "w27",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d27"
      }
     }
    },
    {
     "as": "w28",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d28"
      }
     }
    },
    {
     "as": "w29",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d29"
      }
     }
    },
    {
     "as": "w30",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d30"
      }
     }
    },
    {
     "as": "w31",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d31"
      }
     }
    },
    {
     "as": "w32",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d32"
      }
     }
    },
    {
     "as": "w33",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d33"
      }
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "d1/new.txt"
      },
      "change": "write",
      "content": "n"
     }
    }
   ],
   "expect": [
    {
     "step": "w33",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "c",
     "observe": "reports",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "P1",
   "title": "the second folder still refreshes after 33 watches",
   "given": {
    "folders": [
     "d1",
     "d2",
     "d3",
     "d4",
     "d5",
     "d6",
     "d7",
     "d8",
     "d9",
     "d10",
     "d11",
     "d12",
     "d13",
     "d14",
     "d15",
     "d16",
     "d17",
     "d18",
     "d19",
     "d20",
     "d21",
     "d22",
     "d23",
     "d24",
     "d25",
     "d26",
     "d27",
     "d28",
     "d29",
     "d30",
     "d31",
     "d32",
     "d33"
    ]
   },
   "when": [
    {
     "as": "w1",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d1"
      }
     }
    },
    {
     "as": "w2",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d2"
      }
     }
    },
    {
     "as": "w3",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d3"
      }
     }
    },
    {
     "as": "w4",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d4"
      }
     }
    },
    {
     "as": "w5",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d5"
      }
     }
    },
    {
     "as": "w6",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d6"
      }
     }
    },
    {
     "as": "w7",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d7"
      }
     }
    },
    {
     "as": "w8",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d8"
      }
     }
    },
    {
     "as": "w9",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d9"
      }
     }
    },
    {
     "as": "w10",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d10"
      }
     }
    },
    {
     "as": "w11",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d11"
      }
     }
    },
    {
     "as": "w12",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d12"
      }
     }
    },
    {
     "as": "w13",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d13"
      }
     }
    },
    {
     "as": "w14",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d14"
      }
     }
    },
    {
     "as": "w15",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d15"
      }
     }
    },
    {
     "as": "w16",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d16"
      }
     }
    },
    {
     "as": "w17",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d17"
      }
     }
    },
    {
     "as": "w18",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d18"
      }
     }
    },
    {
     "as": "w19",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d19"
      }
     }
    },
    {
     "as": "w20",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d20"
      }
     }
    },
    {
     "as": "w21",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d21"
      }
     }
    },
    {
     "as": "w22",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d22"
      }
     }
    },
    {
     "as": "w23",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d23"
      }
     }
    },
    {
     "as": "w24",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d24"
      }
     }
    },
    {
     "as": "w25",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d25"
      }
     }
    },
    {
     "as": "w26",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d26"
      }
     }
    },
    {
     "as": "w27",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d27"
      }
     }
    },
    {
     "as": "w28",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d28"
      }
     }
    },
    {
     "as": "w29",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d29"
      }
     }
    },
    {
     "as": "w30",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d30"
      }
     }
    },
    {
     "as": "w31",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d31"
      }
     }
    },
    {
     "as": "w32",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d32"
      }
     }
    },
    {
     "as": "w33",
     "action": "watch_folder",
     "inputs": {
      "dir": {
       "path": "d33"
      }
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "d2/new.txt"
      },
      "change": "write",
      "content": "n"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "reports",
     "op": "at_least",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-011 Open files are watched

```json requirement
{
 "id": "VR-EXPLORER-011",
 "title": "Open files are watched",
 "state": "current",
 "statement": "The app reports an outside change to a file open in a tab, including a save done by renaming over it, only while the file is still granted.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 64,
   "kind": "contract",
   "says": "one watcher over open tabs, parent folders, gated on live grant"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "write reported",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "change": "write",
      "content": "2"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "reports",
     "op": "at_least",
     "value": 1
    }
   ]
  },
  {
   "id": "P2",
   "title": "replace by rename reported",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "change": "replace_by_rename",
      "content": "2"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "reports",
     "op": "at_least",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "a closed file is not reported",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "x",
     "action": "close_tab",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "change": "write",
      "content": "2"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "reports",
     "op": "is",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-012 Deleted open file is shown

```json requirement
{
 "id": "VR-EXPLORER-012",
 "title": "Deleted open file is shown",
 "state": "pending",
 "statement": "The app reports once that an open file was deleted and its tab shows it.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 82,
   "kind": "contract",
   "says": "Proposed (D9)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "delete shown once",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "change": "delete"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "reports",
     "op": "is",
     "value": 1
    },
    {
     "step": "c",
     "observe": "tab_notice",
     "op": "matches",
     "value": "(?i)delet|missing|moved"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a rename-over save is not reported as deletion",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "change": "replace_by_rename",
      "content": "2"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "tab_notice",
     "op": "not_contains",
     "value": "deleted"
    }
   ]
  }
 ]
}
```

### VR-EXPLORER-013 Moved or deleted file with unsaved edits

```json requirement
{
 "id": "VR-EXPLORER-013",
 "title": "Moved or deleted file with unsaved edits",
 "state": "current",
 "statement": "When a file with unsaved edits is moved or deleted, the app says so and offers Save as.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 83,
   "kind": "doc",
   "says": "Unreleased fix"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "delete with edits",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "e",
     "action": "edit_unsaved",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "mine"
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "change": "delete"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "offers",
     "op": "contains",
     "value": "Save as"
    }
   ]
  },
  {
   "id": "P2",
   "title": "move with edits",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_open",
     "inputs": {
      "file": {
       "path": "a.txt"
      },
      "via": "dialog"
     }
    },
    {
     "as": "e",
     "action": "edit_unsaved",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "mine"
     }
    },
    {
     "as": "c",
     "action": "change_outside",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "change": "move"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "offers",
     "op": "contains",
     "value": "Save as"
    }
   ]
  }
 ]
}
```

### VR-LIB-001 Recent files are capped

```json requirement
{
 "id": "VR-LIB-001",
 "title": "Recent files are capped",
 "state": "current",
 "statement": "The app keeps the 200 most recently opened files and lists at most 50.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 85,
   "kind": "contract",
   "says": "C12"
  },
  {
   "path": "CHANGELOG.md",
   "line": 146,
   "kind": "doc",
   "says": "200-row prune"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "newest first",
   "given": {},
   "when": [
    {
     "as": "o",
     "action": "record_open",
     "inputs": {
      "count": 3
     }
    },
    {
     "as": "l",
     "action": "list_recent",
     "inputs": {
      "limit": 50
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 3
    },
    {
     "step": "l",
     "observe": "paths",
     "op": "matches",
     "value": "f3.*f2.*f1"
    }
   ]
  },
  {
   "id": "B1",
   "title": "a request for 500 returns 50",
   "given": {},
   "when": [
    {
     "as": "o",
     "action": "record_open",
     "inputs": {
      "count": 60
     }
    },
    {
     "as": "l",
     "action": "list_recent",
     "inputs": {
      "limit": 500
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 50
    }
   ]
  },
  {
   "id": "B2",
   "title": "the 201st file pushes out the oldest",
   "given": {
    "state": {
     "check_after": "recent_files holds 200 rows and none for f1; opens are at least one second apart"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "record_open",
     "inputs": {
      "count": 201
     }
    },
    {
     "as": "l",
     "action": "list_recent",
     "inputs": {
      "limit": 50
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 50
    }
   ]
  },
  {
   "id": "N1",
   "title": "reopening does not duplicate",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "record_open",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "b",
     "action": "record_open",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "l",
     "action": "list_recent",
     "inputs": {
      "limit": 10
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "count",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-LIB-002 Pin files and folders

```json requirement
{
 "id": "VR-LIB-002",
 "title": "Pin files and folders",
 "state": "current",
 "statement": "The app pins files and folders, lists them in the order pinned, unpins on a second toggle and leaves out pins whose target no longer exists.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 231,
   "kind": "doc",
   "says": "pinning applies to files and folders"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 85,
   "kind": "contract",
   "says": "pins list only existing files"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "order kept",
   "given": {
    "files": [
     {
      "name": "z.txt",
      "text": "x"
     }
    ],
    "folders": [
     "d"
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "toggle_pin",
     "inputs": {
      "path": {
       "path": "z.txt"
      },
      "kind": "file"
     }
    },
    {
     "as": "b",
     "action": "toggle_pin",
     "inputs": {
      "path": {
       "path": "d"
      },
      "kind": "dir"
     }
    },
    {
     "as": "l",
     "action": "list_pins",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "paths",
     "op": "matches",
     "value": "z\\.txt.*d"
    }
   ]
  },
  {
   "id": "P2",
   "title": "second toggle unpins",
   "given": {
    "files": [
     {
      "name": "z.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "toggle_pin",
     "inputs": {
      "path": {
       "path": "z.txt"
      },
      "kind": "file"
     }
    },
    {
     "as": "b",
     "action": "toggle_pin",
     "inputs": {
      "path": {
       "path": "z.txt"
      },
      "kind": "file"
     }
    },
    {
     "as": "l",
     "action": "list_pins",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "pinned",
     "op": "is",
     "value": false
    },
    {
     "step": "l",
     "observe": "paths",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N1",
   "title": "a vanished target is skipped",
   "given": {
    "state": {
     "pinned_files": [
      "gone.txt"
     ]
    }
   },
   "when": [
    {
     "as": "l",
     "action": "list_pins",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "paths",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "a file cannot be pinned as a folder",
   "given": {
    "files": [
     {
      "name": "z.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "toggle_pin",
     "inputs": {
      "path": {
       "path": "z.txt"
      },
      "kind": "dir"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "B1",
   "title": "pins survive a restart",
   "given": {
    "files": [
     {
      "name": "z.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "toggle_pin",
     "inputs": {
      "path": {
       "path": "z.txt"
      },
      "kind": "file"
     }
    },
    {
     "as": "r",
     "action": "restart",
     "inputs": {}
    },
    {
     "as": "l",
     "action": "list_pins",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "paths",
     "op": "length",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-LIB-003 View position is restored per document

```json requirement
{
 "id": "VR-LIB-003",
 "title": "View position is restored per document",
 "state": "current",
 "statement": "Reopening a PDF restores its last page and zoom.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 161,
   "kind": "doc",
   "says": "PDF built list"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "page and zoom return",
   "given": {
    "state": {
     "a.pdf": "valid 5-page PDF"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    },
    {
     "as": "v",
     "action": "set_view",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 3,
      "zoom": 1.5
     }
    },
    {
     "as": "c",
     "action": "close",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    },
    {
     "as": "b",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "page",
     "op": "is",
     "value": 3
    },
    {
     "step": "b",
     "observe": "zoom",
     "op": "is",
     "value": 1.5
    }
   ]
  },
  {
   "id": "N1",
   "title": "another document does not inherit it",
   "given": {
    "state": {
     "a.pdf": "valid 5-page PDF",
     "b.pdf": "valid 5-page PDF"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    },
    {
     "as": "v",
     "action": "set_view",
     "inputs": {
      "path": {
       "path": "a.pdf"
      },
      "page": 3,
      "zoom": 1.5
     }
    },
    {
     "as": "b",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "b.pdf"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "page",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-LIB-004 Session restore

```json requirement
{
 "id": "VR-LIB-004",
 "title": "Session restore",
 "state": "current",
 "statement": "With restoreSession on (the default) a restart brings back file-backed tabs whose files exist; untitled drafts are restored as drafts.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 132,
   "kind": "doc",
   "says": "restoreSession true by default"
  },
  {
   "path": "src/settings/sections/PrivacySection.tsx",
   "line": 24,
   "kind": "code",
   "says": "setting wording"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 234,
   "kind": "doc",
   "says": "built"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "tabs and active tab return",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     },
     {
      "name": "b.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "b",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "b.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "restart",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "tabs",
     "op": "length",
     "value": 2
    },
    {
     "step": "r",
     "observe": "active",
     "op": "contains",
     "value": "b.txt"
    }
   ]
  },
  {
   "id": "N1",
   "title": "off restores no file tabs",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "restoreSession": false
    }
   },
   "when": [
    {
     "as": "a",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "restart",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "a deleted file is skipped",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "saved_session": [
      "a.txt",
      "gone.txt"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "restart",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "tabs",
     "op": "length",
     "value": 1
    },
    {
     "step": "r",
     "observe": "tabs",
     "op": "not_contains",
     "value": "gone.txt"
    }
   ]
  },
  {
   "id": "B1",
   "title": "an untitled note survives",
   "given": {},
   "when": [
    {
     "as": "n",
     "action": "new_note",
     "inputs": {
      "content": "scratch"
     }
    },
    {
     "as": "r",
     "action": "restart",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "draft_text",
     "op": "is",
     "value": "scratch"
    }
   ]
  }
 ]
}
```

### VR-LIB-005 Closing and reopening tabs

```json requirement
{
 "id": "VR-LIB-005",
 "title": "Closing and reopening tabs",
 "state": "current",
 "statement": "Closing the active tab focuses the most recently used remaining tab, and closed tabs can be reopened, the last 10 being remembered.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 131,
   "kind": "doc",
   "says": "MRU focus"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 69,
   "kind": "contract",
   "says": "closed-tab stack of 10"
  },
  {
   "path": "PRODUCT.md",
   "line": 143,
   "kind": "doc",
   "says": "Ctrl+Shift+T reopens"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "focus goes to the most recently used",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     },
     {
      "name": "b.txt",
      "text": "x"
     },
     {
      "name": "c.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "b",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "b.txt"
      }
     }
    },
    {
     "as": "c",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "c.txt"
      }
     }
    },
    {
     "as": "d",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "x",
     "action": "close",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "active",
     "op": "contains",
     "value": "c.txt"
    }
   ]
  },
  {
   "id": "P2",
   "title": "reopen brings the tab back",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "x",
     "action": "close",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "reopen_closed",
     "inputs": {
      "times": 1
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "tabs",
     "op": "contains",
     "value": "a.txt"
    }
   ]
  },
  {
   "id": "B1",
   "title": "only 10 closed tabs are remembered",
   "given": {
    "state": {
     "opened_then_closed_in_order": 11
    }
   },
   "when": [
    {
     "as": "r",
     "action": "reopen_closed",
     "inputs": {
      "times": 11
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "tabs",
     "op": "length",
     "value": 10
    }
   ]
  }
 ]
}
```

### VR-LIB-006 Unsaved work is guarded

```json requirement
{
 "id": "VR-LIB-006",
 "title": "Unsaved work is guarded",
 "state": "current",
 "statement": "The app asks before closing a dirty tab or quitting with unsaved work.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 237,
   "kind": "doc",
   "says": "close-tab confirmation and quit guard"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "closing a dirty tab asks",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ],
    "state": {
     "unsaved_edit": "a.txt",
     "autoSave": false
    }
   },
   "when": [
    {
     "as": "a",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "x",
     "action": "close",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "prompted",
     "op": "is",
     "value": true
    },
    {
     "step": "x",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a clean tab closes without asking",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "x",
     "action": "close",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "prompted",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P2",
   "title": "quit with unsaved work asks",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1"
     }
    ],
    "state": {
     "unsaved_edit": "a.txt",
     "autoSave": false
    }
   },
   "when": [
    {
     "as": "q",
     "action": "quit",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "q",
     "observe": "prompted",
     "op": "is",
     "value": true
    },
    {
     "step": "q",
     "observe": "running",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-LIB-007 Clear all history

```json requirement
{
 "id": "VR-LIB-007",
 "title": "Clear all history",
 "state": "current",
 "statement": "Clear all history, after confirmation, removes recent files, the saved tab session and pins, and changes no setting or document.",
 "sources": [
  {
   "path": "src/settings/sections/PrivacySection.tsx",
   "line": 74,
   "kind": "code",
   "says": "dialog wording"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 47,
   "kind": "contract",
   "says": "clears three tables"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "three lists empty",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "recent_files": [
      "a.txt"
     ],
     "pinned_files": [
      "a.txt"
     ],
     "saved_session": [
      "a.txt"
     ],
     "theme": "suite-dark"
    }
   },
   "when": [
    {
     "as": "h",
     "action": "clear_history",
     "inputs": {
      "confirm": true
     }
    }
   ],
   "expect": [
    {
     "step": "h",
     "observe": "recent_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "h",
     "observe": "pin_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "h",
     "observe": "session_count",
     "op": "is",
     "value": 0
    },
    {
     "step": "h",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "cancel removes nothing",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "recent_files": [
      "a.txt"
     ],
     "pinned_files": [
      "a.txt"
     ],
     "saved_session": [
      "a.txt"
     ],
     "theme": "suite-dark"
    }
   },
   "when": [
    {
     "as": "h",
     "action": "clear_history",
     "inputs": {
      "confirm": false
     }
    }
   ],
   "expect": [
    {
     "step": "h",
     "observe": "recent_count",
     "op": "is",
     "value": 1
    },
    {
     "step": "h",
     "observe": "pin_count",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "B1",
   "title": "settings are kept",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "recent_files": [
      "a.txt"
     ],
     "pinned_files": [
      "a.txt"
     ],
     "saved_session": [
      "a.txt"
     ],
     "theme": "suite-dark"
    }
   },
   "when": [
    {
     "as": "h",
     "action": "clear_history",
     "inputs": {
      "confirm": true
     }
    }
   ],
   "expect": [
    {
     "step": "h",
     "observe": "settings_changed",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-LIB-008 Clearing history covers every store or says what it keeps

```json requirement
{
 "id": "VR-LIB-008",
 "title": "Clearing history covers every store or says what it keeps",
 "state": "pending",
 "statement": "Clear all history clears every store holding a document path or text, or its text names exactly what it clears.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 86,
   "kind": "contract",
   "says": "Proposed (D7)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "no store keeps a path",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "recent_files": [
      "a.txt"
     ],
     "explorer_expanded": [
      "."
     ],
     "recent_web_urls": [
      "http://localhost:3000/"
     ]
    }
   },
   "when": [
    {
     "as": "h",
     "action": "clear_history",
     "inputs": {
      "confirm": true
     }
    }
   ],
   "expect": [
    {
     "step": "h",
     "observe": "stores_with_paths",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N1",
   "title": "drafts holding text are not left unmentioned",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "file_draft_for": "a.txt"
    }
   },
   "when": [
    {
     "as": "h",
     "action": "clear_history",
     "inputs": {
      "confirm": true
     }
    }
   ],
   "expect": [
    {
     "step": "h",
     "observe": "stores_with_paths",
     "op": "not_contains",
     "value": "vr.filedraft"
    }
   ]
  }
 ]
}
```

### VR-LIB-009 Saved tabs of types no longer opened

```json requirement
{
 "id": "VR-LIB-009",
 "title": "Saved tabs of types no longer opened",
 "state": "unknown",
 "statement": "The app drops saved tabs whose file type it no longer opens and makes the last remaining tab active if the active one was dropped.",
 "sources": [
  {
   "path": "src-tauri/src/saved_tabs.rs",
   "line": 8,
   "kind": "code",
   "says": "behaviour exists only in code"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Should a saved tab of a file type this version no longer opens be silently forgotten at startup?",
 "cases": []
}
```
