# Plain text, source editor and images

Edit any text-like file in a fast source editor that does not lose bytes, and view and edit common images. Encodings, saving, conflicts and size limits are in [document-io-and-save](document-io-and-save.md). Search over a folder belongs to the explorer; no search covers the whole disk.


## Actions

```json actions
[
 {
  "name": "open_document",
  "means": "Open a file",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "format": "format id",
   "highlighted": "syntax colours shown",
   "width": "pixels",
   "height": "pixels"
  },
  "interface": "window"
 },
 {
  "name": "find",
  "means": "Find in the source editor",
  "inputs": {
   "path": "file",
   "query": "text",
   "match_case": "bool",
   "whole_word": "bool",
   "regex": "bool"
  },
  "answers": {
   "count": "matches",
   "error_shown": "bool"
  },
  "interface": "window"
 },
 {
  "name": "replace_one",
  "means": "Replace the first match",
  "inputs": {
   "path": "file",
   "query": "text",
   "replacement": "text"
  },
  "answers": {
   "content": "buffer"
  },
  "interface": "window"
 },
 {
  "name": "replace_all",
  "means": "Replace all matches",
  "inputs": {
   "path": "file",
   "query": "text",
   "replacement": "text"
  },
  "answers": {
   "content": "buffer"
  },
  "interface": "window"
 },
 {
  "name": "press_save",
  "means": "Save",
  "inputs": {
   "path": "file"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "format_source",
  "means": "Run Format",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "content": "buffer",
   "dirty": "bool"
  },
  "interface": "window"
 },
 {
  "name": "lint",
  "means": "Read the editor diagnostics",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "diagnostics": "list"
  },
  "interface": "window"
 },
 {
  "name": "paste_clipboard_image",
  "means": "Paste an image into source",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "content": "buffer"
  },
  "interface": "window"
 },
 {
  "name": "show_structured_view",
  "means": "Show table or tree view",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "cells": "rows of strings",
   "tree_keys": "top-level keys"
  },
  "interface": "window"
 },
 {
  "name": "append_on_disk",
  "means": "Another program appends",
  "inputs": {
   "path": "file",
   "text": "text"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "wait",
  "means": "Let time pass",
  "inputs": {
   "seconds": "time"
  },
  "answers": {
   "content": "buffer"
  },
  "interface": "window"
 },
 {
  "name": "list_sibling_images",
  "means": "Images the viewer pages through",
  "inputs": {
   "path": "image"
  },
  "answers": {
   "names": "ordered file names"
  },
  "interface": "internal"
 },
 {
  "name": "edit_image",
  "means": "Apply an image edit",
  "inputs": {
   "path": "image",
   "operation": "name",
   "arguments": "values"
  },
  "answers": {
   "shown_size": "displayed size"
  },
  "interface": "window"
 },
 {
  "name": "export_image",
  "means": "Export the edited image",
  "inputs": {
   "target": "new file"
  },
  "answers": {
   "width": "pixels",
   "height": "pixels",
   "pixels": "RGB hex, row order",
   "is_gray": "bool"
  },
  "interface": "window"
 },
 {
  "name": "print_image",
  "means": "Print the image",
  "inputs": {
   "path": "image",
   "scale": "actual"
  },
  "answers": {
   "printed_width_inches": "number"
  },
  "interface": "window"
 },
 {
  "name": "show_camera_details",
  "means": "Show camera details and location",
  "inputs": {
   "path": "image"
  },
  "answers": {
   "camera": "model text",
   "latitude": "number or null"
  },
  "interface": "window"
 },
 {
  "name": "edit_external",
  "means": "Edit in the system image editor",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "launched": "bool"
  },
  "interface": "window"
 },
 {
  "name": "tab_through_controls",
  "means": "Tab through viewer controls",
  "inputs": {},
  "answers": {
   "controls_without_focus_ring": "list"
  },
  "interface": "window"
 },
 {
  "name": "repeat_edit",
  "means": "Apply an edit many times",
  "inputs": {
   "path": "image",
   "operation": "name",
   "times": "count"
  },
  "answers": {
   "undo_depth": "count"
  },
  "interface": "window"
 },
 {
  "name": "drag_crop",
  "means": "Drag the crop handle",
  "inputs": {
   "moves": "pointer moves",
   "frames": "animation frames"
  },
  "answers": {
   "commits": "state commits"
  },
  "interface": "window"
 }
]
```

## Current behaviour

### VR-TEXT-001 Find options

```json requirement
{
 "id": "VR-TEXT-001",
 "title": "Find options",
 "state": "current",
 "statement": "The app finds text in the source editor with match-case and whole-word options.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 101,
   "kind": "doc",
   "says": "Match case and whole word"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 98,
   "kind": "contract",
   "says": "Case, whole word, regex; invalid rejected; no filesystem search"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Default ignores case",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "Cat cat concat cat.\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "cat",
      "match_case": false,
      "whole_word": false,
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "count",
     "op": "is",
     "value": 4
    }
   ]
  },
  {
   "id": "P2",
   "title": "Match case",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "Cat cat concat cat.\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "Cat",
      "match_case": true,
      "whole_word": false,
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "count",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "B1",
   "title": "Whole word skips concat, keeps cat before a full stop",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "Cat cat concat cat.\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "cat",
      "match_case": false,
      "whole_word": true,
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "count",
     "op": "is",
     "value": 3
    }
   ]
  },
  {
   "id": "N1",
   "title": "No match",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "Cat cat concat cat.\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "dog",
      "match_case": false,
      "whole_word": false,
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "count",
     "op": "is",
     "value": 0
    },
    {
     "step": "f",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-TEXT-002 Regular-expression find

```json requirement
{
 "id": "VR-TEXT-002",
 "title": "Regular-expression find",
 "state": "current",
 "statement": "The app offers regular-expression find in the source editor and rejects an invalid pattern instead of running it.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 101,
   "kind": "doc",
   "says": "Match case and whole word"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 98,
   "kind": "contract",
   "says": "Case, whole word, regex; invalid rejected; no filesystem search"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 28,
   "kind": "decision",
   "says": "#91"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 132,
   "kind": "doc",
   "says": "Delivered"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Digit pattern",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "1-2 a 30-40 b-c\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "\\d+-\\d+",
      "match_case": false,
      "whole_word": false,
      "regex": true
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "count",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "N1",
   "title": "Invalid pattern",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "(x)\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "(",
      "match_case": false,
      "whole_word": false,
      "regex": true
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "f",
     "observe": "error_shown",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "Toggle off treats the pattern literally",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "abc a.c\n"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "a.c",
      "match_case": false,
      "whole_word": false,
      "regex": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "count",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-TEXT-003 Replace and replace all

```json requirement
{
 "id": "VR-TEXT-003",
 "title": "Replace and replace all",
 "state": "current",
 "statement": "The app replaces one match or all matches in source surfaces.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 102,
   "kind": "doc",
   "says": "Built"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Replace all, then save",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "cat cat\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "replace_all",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "cat",
      "replacement": "ox"
     }
    },
    {
     "as": "s",
     "action": "press_save",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "is",
     "value": "ox ox\n"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Replace one leaves the rest",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "cat cat\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "replace_one",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "cat",
      "replacement": "ox"
     }
    },
    {
     "as": "s",
     "action": "press_save",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "is",
     "value": "ox cat\n"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Replacement containing the query is not replaced again",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "aa\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "r",
     "action": "replace_all",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "query": "a",
      "replacement": "aa"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "content",
     "op": "is",
     "value": "aaaa\n"
    }
   ]
  }
 ]
}
```

### VR-TEXT-004 Code colouring

```json requirement
{
 "id": "VR-TEXT-004",
 "title": "Code colouring",
 "state": "current",
 "statement": "The app colours JSON, YAML, TOML, CSS, JavaScript/TypeScript, Python and Rust files, and Markdown and HTML source.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 94,
   "kind": "decision",
   "says": "Resolved: add these language packs"
  },
  {
   "path": "CHANGELOG.md",
   "line": 27,
   "kind": "doc",
   "says": "Delivered in Unreleased"
  },
  {
   "path": "README.md",
   "line": 22,
   "kind": "doc",
   "says": "Colours and folding for code"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "a.json",
   "given": {
    "files": [
     {
      "name": "a.json",
      "text": "{\"a\":1}\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.json"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "highlighted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P2",
   "title": "a.yaml",
   "given": {
    "files": [
     {
      "name": "a.yaml",
      "text": "a: 1\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.yaml"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "highlighted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P3",
   "title": "a.toml",
   "given": {
    "files": [
     {
      "name": "a.toml",
      "text": "a = 1\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.toml"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "highlighted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P4",
   "title": "a.css",
   "given": {
    "files": [
     {
      "name": "a.css",
      "text": "a{color:red}\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.css"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "highlighted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P5",
   "title": "a.ts",
   "given": {
    "files": [
     {
      "name": "a.ts",
      "text": "const a: number = 1\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.ts"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "highlighted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P6",
   "title": "a.py",
   "given": {
    "files": [
     {
      "name": "a.py",
      "text": "def f():\n    return 1\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.py"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "highlighted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P7",
   "title": "a.rs",
   "given": {
    "files": [
     {
      "name": "a.rs",
      "text": "fn main() {}\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.rs"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "highlighted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "Plain text has no syntax colouring",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "def f():\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "highlighted",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-TEXT-005 CSV table, JSON tree and following log

```json requirement
{
 "id": "VR-TEXT-005",
 "title": "CSV table, JSON tree and following log",
 "state": "current",
 "statement": "The app shows CSV files as a table and JSON as a tree, and a log view follows new lines.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 27,
   "kind": "doc",
   "says": "Added"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "CSV table",
   "given": {
    "files": [
     {
      "name": "a.csv",
      "text": "n,q\n\"apple, red\",2\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.csv"
      }
     }
    },
    {
     "as": "v",
     "action": "show_structured_view",
     "inputs": {
      "path": {
       "path": "a.csv"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "v",
     "observe": "cells",
     "op": "is",
     "value": [
      [
       "n",
       "q"
      ],
      [
       "apple, red",
       "2"
      ]
     ]
    },
    {
     "step": "v",
     "observe": "file:a.csv",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P2",
   "title": "JSON tree",
   "given": {
    "files": [
     {
      "name": "a.json",
      "text": "{\"a\":1,\"b\":[true]}\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.json"
      }
     }
    },
    {
     "as": "v",
     "action": "show_structured_view",
     "inputs": {
      "path": {
       "path": "a.json"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "v",
     "observe": "tree_keys",
     "op": "is",
     "value": [
      "a",
      "b"
     ]
    },
    {
     "step": "v",
     "observe": "file:a.json",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P3",
   "title": "Log follows appended line",
   "given": {
    "files": [
     {
      "name": "a.log",
      "text": "one\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.log"
      }
     }
    },
    {
     "as": "x",
     "action": "append_on_disk",
     "inputs": {
      "path": {
       "path": "a.log"
      },
      "text": "two\n"
     }
    },
    {
     "as": "w",
     "action": "wait",
     "inputs": {
      "seconds": 3
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "content",
     "op": "contains",
     "value": "two"
    }
   ]
  }
 ]
}
```

### VR-TEXT-006 Format trims non-HTML text

```json requirement
{
 "id": "VR-TEXT-006",
 "title": "Format trims non-HTML text",
 "state": "current",
 "statement": "On non-HTML source the Format action removes trailing whitespace and ends the text with a newline.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 73,
   "kind": "doc",
   "says": "Trim and final newline for the rest"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Trailing blanks and missing newline",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "a  \n  b\t"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "f",
     "action": "format_source",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "content",
     "op": "is",
     "value": "a\n  b\n"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Clean text unchanged",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "a\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "f",
     "action": "format_source",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "content",
     "op": "is",
     "value": "a\n"
    },
    {
     "step": "f",
     "observe": "dirty",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-TEXT-007 Lint is limited to Markdown and HTML

```json requirement
{
 "id": "VR-TEXT-007",
 "title": "Lint is limited to Markdown and HTML",
 "state": "current",
 "statement": "The app flags trailing whitespace in Markdown and HTML, and unmatched tags in HTML.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 72,
   "kind": "doc",
   "says": "Trailing-whitespace info; unmatched-tag warning for HTML"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Markdown trailing space",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "word \n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.md"
      }
     }
    },
    {
     "as": "l",
     "action": "lint",
     "inputs": {
      "path": {
       "path": "a.md"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "diagnostics",
     "op": "length",
     "value": 1
    }
   ]
  },
  {
   "id": "P2",
   "title": "Unclosed div",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<div><span>x</span>\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    },
    {
     "as": "l",
     "action": "lint",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "diagnostics",
     "op": "at_least",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "Plain text is not linted",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "word \n<div>\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "l",
     "action": "lint",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "diagnostics",
     "op": "length",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-TEXT-008 Pasted image in HTML source

```json requirement
{
 "id": "VR-TEXT-008",
 "title": "Pasted image in HTML source",
 "state": "current",
 "statement": "Pasting an image into HTML source inserts a self-contained inline image with a data URI.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 147,
   "kind": "doc",
   "says": "Inline img for HTML"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "PNG on the clipboard",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<p></p>\n"
     }
    ],
    "state": {
     "clipboard": "a PNG image"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    },
    {
     "as": "p",
     "action": "paste_clipboard_image",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "content",
     "op": "contains",
     "value": "<img"
    },
    {
     "step": "p",
     "observe": "content",
     "op": "contains",
     "value": "data:image/"
    }
   ]
  }
 ]
}
```

### VR-IMAGE-001 Supported image formats

```json requirement
{
 "id": "VR-IMAGE-001",
 "title": "Supported image formats",
 "state": "current",
 "statement": "The app opens PNG, JPEG, WebP, GIF, BMP, SVG, ICO, AVIF, HEIC and TIFF images.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 213,
   "kind": "doc",
   "says": "Nine extensions"
  },
  {
   "path": "CHANGELOG.md",
   "line": 31,
   "kind": "doc",
   "says": "HEIC and TIFF added"
  },
  {
   "path": "README.md",
   "line": 21,
   "kind": "doc",
   "says": "Includes HEIC and TIFF"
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
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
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
     "observe": "width",
     "op": "is",
     "value": 2
    },
    {
     "step": "o",
     "observe": "height",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "P2",
   "title": "GIF",
   "given": {
    "files": [
     {
      "name": "a.gif",
      "base64": "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAkQBADs="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.gif"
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
     "observe": "width",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "P3",
   "title": "SVG",
   "given": {
    "files": [
     {
      "name": "a.svg",
      "text": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"3\" height=\"2\"/>"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.svg"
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
     "observe": "width",
     "op": "is",
     "value": 3
    },
    {
     "step": "o",
     "observe": "height",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "B1",
   "title": "Upper-case extension",
   "given": {
    "files": [
     {
      "name": "A.PNG",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "A.PNG"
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
     "value": "image"
    }
   ]
  },
  {
   "id": "N1",
   "title": "PSD is not an image format here",
   "given": {
    "files": [
     {
      "name": "a.psd",
      "fill": "\u0000",
      "bytes": 64
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.psd"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "format",
     "op": "is_not",
     "value": "image"
    }
   ]
  }
 ]
}
```

### VR-IMAGE-002 Folder paging

```json requirement
{
 "id": "VR-IMAGE-002",
 "title": "Folder paging",
 "state": "current",
 "statement": "The app pages through the images of the open image's folder in natural name order, and never through a link that leads out of that folder.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 215,
   "kind": "doc",
   "says": "Paging"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 216,
   "kind": "doc",
   "says": "Natural sort"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 217,
   "kind": "doc",
   "says": "Containment"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "img2 before img10",
   "given": {
    "files": [
     {
      "name": "d/img10.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     },
     {
      "name": "d/img2.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     },
     {
      "name": "d/img1.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "d/img1.png"
      }
     }
    },
    {
     "as": "l",
     "action": "list_sibling_images",
     "inputs": {
      "path": {
       "path": "d/img1.png"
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
      "img1.png",
      "img2.png",
      "img10.png"
     ]
    }
   ]
  },
  {
   "id": "N1",
   "title": "Non-images and subfolder images are left out",
   "given": {
    "files": [
     {
      "name": "d/a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     },
     {
      "name": "d/notes.txt",
      "text": "x"
     },
     {
      "name": "d/sub/b.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "d/a.png"
      }
     }
    },
    {
     "as": "l",
     "action": "list_sibling_images",
     "inputs": {
      "path": {
       "path": "d/a.png"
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
      "a.png"
     ]
    }
   ]
  },
  {
   "id": "N2",
   "title": "Link pointing outside the folder",
   "given": {
    "files": [
     {
      "name": "d/a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     },
     {
      "name": "out/secret.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     }
    ],
    "state": {
     "symlink": "d/z.png points to out/secret.png"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "d/a.png"
      }
     }
    },
    {
     "as": "l",
     "action": "list_sibling_images",
     "inputs": {
      "path": {
       "path": "d/a.png"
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
      "a.png"
     ]
    }
   ]
  }
 ]
}
```

### VR-IMAGE-003 Image editing and export

```json requirement
{
 "id": "VR-IMAGE-003",
 "title": "Image editing and export",
 "state": "current",
 "statement": "The app crops, rotates, flips, adjusts, resizes and adds text to an image and exports the result without changing the source file.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 207,
   "kind": "doc",
   "says": "Crop, rotate, flip, adjust, resize, text overlay, export"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 222,
   "kind": "doc",
   "says": "Resize"
  },
  {
   "path": "README.md",
   "line": 21,
   "kind": "doc",
   "says": "Crop, rotate, adjust, resize, add text, export"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Quarter turn swaps dimensions",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "e",
     "action": "edit_image",
     "inputs": {
      "path": {
       "path": "a.png"
      },
      "operation": "rotate",
      "arguments": {
       "degrees": 90
      }
     }
    },
    {
     "as": "x",
     "action": "export_image",
     "inputs": {
      "target": {
       "path": "out.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "width",
     "op": "is",
     "value": 1
    },
    {
     "step": "x",
     "observe": "height",
     "op": "is",
     "value": 2
    },
    {
     "step": "x",
     "observe": "file:a.png",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Horizontal flip swaps the pixels",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "e",
     "action": "edit_image",
     "inputs": {
      "path": {
       "path": "a.png"
      },
      "operation": "flip",
      "arguments": {
       "axis": "horizontal"
      }
     }
    },
    {
     "as": "x",
     "action": "export_image",
     "inputs": {
      "target": {
       "path": "out.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "pixels",
     "op": "is",
     "value": [
      "0000ff",
      "ff0000"
     ]
    }
   ]
  },
  {
   "id": "P3",
   "title": "Resize on export",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "e",
     "action": "edit_image",
     "inputs": {
      "path": {
       "path": "a.png"
      },
      "operation": "resize",
      "arguments": {
       "width": 4,
       "height": 2
      }
     }
    },
    {
     "as": "x",
     "action": "export_image",
     "inputs": {
      "target": {
       "path": "out.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "width",
     "op": "is",
     "value": 4
    },
    {
     "step": "x",
     "observe": "height",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "B1",
   "title": "Crop to one pixel",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "e",
     "action": "edit_image",
     "inputs": {
      "path": {
       "path": "a.png"
      },
      "operation": "crop",
      "arguments": {
       "x": 0,
       "y": 0,
       "width": 1,
       "height": 1
      }
     }
    },
    {
     "as": "x",
     "action": "export_image",
     "inputs": {
      "target": {
       "path": "out.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "width",
     "op": "is",
     "value": 1
    },
    {
     "step": "x",
     "observe": "pixels",
     "op": "is",
     "value": [
      "ff0000"
     ]
    }
   ]
  },
  {
   "id": "N1",
   "title": "Grayscale removes colour",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "e",
     "action": "edit_image",
     "inputs": {
      "path": {
       "path": "a.png"
      },
      "operation": "grayscale",
      "arguments": {
       "amount": 100
      }
     }
    },
    {
     "as": "x",
     "action": "export_image",
     "inputs": {
      "target": {
       "path": "out.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "is_gray",
     "op": "is",
     "value": true
    },
    {
     "step": "x",
     "observe": "file:a.png",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-IMAGE-004 File size and print size

```json requirement
{
 "id": "VR-IMAGE-004",
 "title": "File size and print size",
 "state": "current",
 "statement": "The app shows the file's size for a very large image, keeps it right after a quarter turn, and prints at actual size.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 70,
   "kind": "doc",
   "says": "Size is that of the file and follows a turn"
  },
  {
   "path": "CHANGELOG.md",
   "line": 31,
   "kind": "doc",
   "says": "Printing at actual size"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Large image turned",
   "given": {
    "state": {
     "big.png": "a valid 6000 x 4000 PNG"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "big.png"
      }
     }
    },
    {
     "as": "e",
     "action": "edit_image",
     "inputs": {
      "path": {
       "path": "big.png"
      },
      "operation": "rotate",
      "arguments": {
       "degrees": 90
      }
     }
    }
   ],
   "expect": [
    {
     "step": "e",
     "observe": "shown_size",
     "op": "matches",
     "value": "4000\\D+6000"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Actual size print",
   "given": {
    "state": {
     "a.png": "1200 px wide PNG tagged 300 dpi"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "p",
     "action": "print_image",
     "inputs": {
      "path": {
       "path": "a.png"
      },
      "scale": "actual"
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "printed_width_inches",
     "op": "is",
     "value": 4
    }
   ]
  }
 ]
}
```

### VR-IMAGE-005 Camera details and location

```json requirement
{
 "id": "VR-IMAGE-005",
 "title": "Camera details and location",
 "state": "current",
 "statement": "The app shows an image's camera details and location when the file carries them.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 31,
   "kind": "doc",
   "says": "Added"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "JPEG with Exif and GPS",
   "given": {
    "state": {
     "a.jpg": "JPEG with Exif model TestCam and GPS 10.5 N 20.25 E"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.jpg"
      }
     }
    },
    {
     "as": "d",
     "action": "show_camera_details",
     "inputs": {
      "path": {
       "path": "a.jpg"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "d",
     "observe": "camera",
     "op": "contains",
     "value": "TestCam"
    },
    {
     "step": "d",
     "observe": "latitude",
     "op": "is",
     "value": 10.5
    }
   ]
  },
  {
   "id": "N1",
   "title": "PNG without Exif shows none",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "d",
     "action": "show_camera_details",
     "inputs": {
      "path": {
       "path": "a.png"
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
     "step": "d",
     "observe": "camera",
     "op": "is",
     "value": ""
    },
    {
     "step": "d",
     "observe": "latitude",
     "op": "is",
     "value": null
    }
   ]
  }
 ]
}
```

### VR-IMAGE-006 External editor only for pictures

```json requirement
{
 "id": "VR-IMAGE-006",
 "title": "External editor only for pictures",
 "state": "current",
 "statement": "The app hands only an opened picture to the external editor and refuses any other file.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 106,
   "kind": "contract",
   "says": "Only brokered images with an allowed extension"
  },
  {
   "path": "src-tauri/document-workspace/src/image_external.rs",
   "line": 36,
   "kind": "code",
   "says": "Refusal wording"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "PNG opens in the editor (Paint on Windows)",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "x",
     "action": "edit_external",
     "inputs": {
      "path": {
       "path": "a.png"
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
     "step": "x",
     "observe": "launched",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "Script refused",
   "given": {
    "files": [
     {
      "name": "a.bat",
      "text": "echo x"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.bat"
      }
     }
    },
    {
     "as": "x",
     "action": "edit_external",
     "inputs": {
      "path": {
       "path": "a.bat"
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
     "observe": "reason",
     "op": "contains",
     "value": "only image files"
    },
    {
     "step": "x",
     "observe": "launched",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "Picture never opened is refused",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     }
    ]
   },
   "when": [
    {
     "as": "x",
     "action": "edit_external",
     "inputs": {
      "path": {
       "path": "a.png"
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
     "observe": "launched",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

## Pending and target behaviour

### VR-TEXT-009 HTML Format and lint do no harm

```json requirement
{
 "id": "VR-TEXT-009",
 "title": "HTML Format and lint do no harm",
 "state": "pending",
 "statement": "HTML Format leaves pre, textarea, script and style contents unchanged, and HTML lint does not flag omitted optional end tags.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 96,
   "kind": "contract",
   "says": "Proposed (T3, T4)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "pre content untouched",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<div>\n<pre>  x\n      y  </pre>\n</div>\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    },
    {
     "as": "f",
     "action": "format_source",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "content",
     "op": "contains",
     "value": "<pre>  x\n      y  </pre>"
    }
   ]
  },
  {
   "id": "N2",
   "title": "script content untouched",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<script>if (a<b) {\n  s=\"</p>\";\n}</script>\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    },
    {
     "as": "f",
     "action": "format_source",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "content",
     "op": "contains",
     "value": "<script>if (a<b) {\n  s=\"</p>\";\n}</script>"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Optional li and p end tags",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<ul><li>a<li>b</ul>\n<p>c\n<p>d\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    },
    {
     "as": "l",
     "action": "lint",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "diagnostics",
     "op": "length",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-IMAGE-007 External editor list matches openable pictures

```json requirement
{
 "id": "VR-IMAGE-007",
 "title": "External editor list matches openable pictures",
 "state": "pending",
 "statement": "The external editor allow-list equals the image types the app opens that an editor can sensibly edit, with no dead entries.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 106,
   "kind": "contract",
   "says": "Equality proposed (T8)"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 57,
   "kind": "doc",
   "says": "avif excluded; tif listed (tif has since become openable)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "AVIF can be handed off",
   "given": {
    "state": {
     "a.avif": "a valid AVIF image"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.avif"
      }
     }
    },
    {
     "as": "x",
     "action": "edit_external",
     "inputs": {
      "path": {
       "path": "a.avif"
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
    }
   ]
  }
 ]
}
```

### VR-IMAGE-008 Visible keyboard focus in the image viewer

```json requirement
{
 "id": "VR-IMAGE-008",
 "title": "Visible keyboard focus in the image viewer",
 "state": "pending",
 "statement": "Every image-viewer control shows keyboard focus.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 108,
   "kind": "decision",
   "says": "Resolved: restore the ring; supersedes stays suppressed"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Tab through all controls",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "k",
     "action": "tab_through_controls",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "controls_without_focus_ring",
     "op": "length",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-IMAGE-009 Bounded image editing

```json requirement
{
 "id": "VR-IMAGE-009",
 "title": "Bounded image editing",
 "state": "pending",
 "statement": "Image editing limits its undo stack and memory and commits drag updates at most once per animation frame.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 104,
   "kind": "contract",
   "says": "Lives in media-ui (#131)"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 56,
   "kind": "doc",
   "says": "Unbounded undo, unthrottled drag upstream"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Many edits",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "e",
     "action": "repeat_edit",
     "inputs": {
      "path": {
       "path": "a.png"
      },
      "operation": "rotate",
      "times": 500
     }
    }
   ],
   "expect": [
    {
     "step": "e",
     "observe": "undo_depth",
     "op": "at_most",
     "value": 499
    }
   ]
  },
  {
   "id": "N1",
   "title": "Fast drag",
   "given": {
    "files": [
     {
      "name": "a.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    },
    {
     "as": "g",
     "action": "drag_crop",
     "inputs": {
      "moves": 100,
      "frames": 10
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "commits",
     "op": "at_most",
     "value": 10
    }
   ]
  }
 ]
}
```

## Disputed

### VR-TEXT-010 Pasted image in Markdown source

```json requirement
{
 "id": "VR-TEXT-010",
 "title": "Pasted image in Markdown source",
 "state": "disputed",
 "statement": "What pasting an image into Markdown source inserts.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 147,
   "kind": "doc",
   "says": "A Markdown image with a data URI"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 82,
   "kind": "doc",
   "says": "Markdown paste saves a local asset file"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Does pasting an image into Markdown source embed a data URI or save an asset file and link to it?",
 "cases": []
}
```

## Unknown

### VR-IMAGE-010 Decode bounds for large pictures

```json requirement
{
 "id": "VR-IMAGE-010",
 "title": "Decode bounds for large pictures",
 "state": "unknown",
 "statement": "Newer code reads up to 256 MiB, decodes up to 200 million pixels and returns at most 64 MiB of PNG.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/image_decode.rs",
   "line": 11,
   "kind": "code",
   "says": "256 MiB source bound"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 92,
   "kind": "contract",
   "says": "Image cap is 50 MiB"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "What are the required byte and pixel limits for images, including HEIC and TIFF: the contract 50 MiB or the decoder 256 MiB and 200 million pixels?",
 "cases": []
}
```

### VR-IMAGE-011 Location read only on request

```json requirement
{
 "id": "VR-IMAGE-011",
 "title": "Location read only on request",
 "state": "unknown",
 "statement": "The code reads GPS position only through a separate request.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/image_commands.rs",
   "line": 59,
   "kind": "code",
   "says": "Location is private, read on request"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Must the app read or show a picture's GPS position only after the user asks for it?",
 "cases": []
}
```

### VR-IMAGE-012 What Save writes for an edited picture

```json requirement
{
 "id": "VR-IMAGE-012",
 "title": "What Save writes for an edited picture",
 "state": "unknown",
 "statement": "No source says which format and metadata an edited picture keeps when saved.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 84,
   "kind": "doc",
   "says": "Package returns bytes which are written"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "When an edited image is saved, must it keep the source format and Exif, and what is written for HEIC, TIFF, SVG and animated GIF?",
 "cases": []
}
```
