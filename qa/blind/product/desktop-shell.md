# Desktop shell and app chrome

The thin native host and the chrome around documents: one instance, opening from the OS, file associations, DevTools policy, find, looks and setup recovery. Link opening and the preview protocol belong to the HTML and Markdown parts.

## Actions

```json actions
[
 {
  "name": "os_open",
  "means": "Open files from outside: launch argument, second launch, macOS open event or drop on a window",
  "inputs": {
   "paths": "files or folders",
   "via": "argv | second_launch | os_event | drop",
   "target": "main | print_preview | inspector"
  },
  "answers": {
   "windows": "number of main windows",
   "revealed": "true when the main window was brought forward",
   "message": "message shown to the user",
   "tabs": "open tabs"
  },
  "interface": "window"
 },
 {
  "name": "open_doc",
  "means": "Open a file in a tab",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "tabs": "open tabs"
  },
  "interface": "window"
 },
 {
  "name": "launch_app",
  "means": "Start the app",
  "inputs": {},
  "answers": {
   "running": "window opened",
   "message": "startup message",
   "exit_code": "process exit code",
   "theme": "look in use",
   "accent": "accent in use",
   "window_min": "minimum width x height",
   "chrome_font": "font of app chrome"
  },
  "interface": "window"
 },
 {
  "name": "associations",
  "means": "Settings > File associations",
  "inputs": {
   "action": "status | set | open_default_apps",
   "bundle_id": "running bundle id"
  },
  "answers": {
   "groups": "format groups offered",
   "extensions": "extensions offered",
   "result": "what happened"
  },
  "interface": "window"
 },
 {
  "name": "registered_types",
  "means": "Read what the installed app registered with the OS",
  "inputs": {},
  "answers": {
   "extensions": "registered extensions"
  },
  "interface": "internal"
 },
 {
  "name": "press_key",
  "means": "Press a key chord",
  "inputs": {
   "chord": "keys",
   "focus": "where keyboard focus is"
  },
  "answers": {
   "effect": "what happened",
   "reloaded": "true if the app page reloaded",
   "devtools": "none | content | app"
  },
  "interface": "window"
 },
 {
  "name": "find",
  "means": "Use the find bar",
  "inputs": {
   "path": "open file",
   "query": "text",
   "pattern": "regex on",
   "scope": "document | all_tabs"
  },
  "answers": {
   "matches": "match count",
   "scopes": "scopes offered",
   "skipped_tabs": "number of tabs not searched, as told to the user"
  },
  "interface": "window"
 },
 {
  "name": "inspect_chrome",
  "means": "Look at the app chrome",
  "inputs": {
   "surface": "popover | toast | find | menu | titlebar"
  },
  "answers": {
   "screenshot_approved": "owner approval"
  },
  "interface": "window"
 },
 {
  "name": "paste_open",
  "means": "Open from clipboard",
  "inputs": {
   "clipboard": "kind of content",
   "value": "content",
   "focus": "where focus is"
  },
  "answers": {
   "tabs": "new tabs",
   "kind": "file | image | web_preview | draft | pasted_into_field",
   "text": "draft text"
  },
  "interface": "window"
 },
 {
  "name": "run_setup",
  "means": "Run the Windows installer over the running app",
  "inputs": {
   "fail": "true to make setup fail"
  },
  "answers": {
   "restored_dirty": "documents restored as unsaved",
   "forced_kill": "true if the app was force-terminated",
   "app_runs": "app running afterwards"
  },
  "interface": "window"
 },
 {
  "name": "open_externally",
  "means": "Edit image externally",
  "inputs": {
   "path": "file"
  },
  "answers": {},
  "interface": "window"
 }
]
```

## Requirements

### VR-SHELL-001 One instance

```json requirement
{
 "id": "VR-SHELL-001",
 "title": "One instance",
 "state": "current",
 "statement": "A second launch never opens a second window; it brings the main window forward and opens the file it was given.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 87,
   "kind": "contract",
   "says": "one instance, reveals main"
  },
  {
   "path": "docs/PARITY.md",
   "line": 67,
   "kind": "doc",
   "says": "reveals the main window"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "second launch with a file",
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
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "a.txt"
       }
      ],
      "via": "argv"
     }
    },
    {
     "as": "b",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "b.txt"
       }
      ],
      "via": "second_launch"
     }
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "windows",
     "op": "is",
     "value": 1
    },
    {
     "step": "b",
     "observe": "revealed",
     "op": "is",
     "value": true
    },
    {
     "step": "b",
     "observe": "tabs",
     "op": "length",
     "value": 2
    }
   ]
  },
  {
   "id": "B1",
   "title": "second launch with no file",
   "given": {},
   "when": [
    {
     "as": "b",
     "action": "os_open",
     "inputs": {
      "paths": [],
      "via": "second_launch"
     }
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "windows",
     "op": "is",
     "value": 1
    },
    {
     "step": "b",
     "observe": "revealed",
     "op": "is",
     "value": true
    },
    {
     "step": "b",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-SHELL-002 Outside opens take existing files only

```json requirement
{
 "id": "VR-SHELL-002",
 "title": "Outside opens take existing files only",
 "state": "current",
 "statement": "A file from a launch argument, second launch, macOS open event or drop reaches the page only after a grant of an existing regular file.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 88,
   "kind": "contract",
   "says": "only after a broker grant of an existing regular file"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "launch argument opens",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "a.md"
       }
      ],
      "via": "argv"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "tabs",
     "op": "length",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "a missing path opens nothing",
   "given": {},
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "gone.md"
       }
      ],
      "via": "argv"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "a folder argument opens nothing",
   "given": {
    "folders": [
     "d"
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "d"
       }
      ],
      "via": "argv"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "B1",
   "title": "only the existing one of two opens",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "a.md"
       },
       {
        "path": "gone.md"
       }
      ],
      "via": "argv"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "tabs",
     "op": "length",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-SHELL-003 Drops open supported files on the workspace

```json requirement
{
 "id": "VR-SHELL-003",
 "title": "Drops open supported files on the workspace",
 "state": "current",
 "statement": "Only drops on the main workspace window grant files, and only files of a format the app opens are opened.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 73,
   "kind": "contract",
   "says": "only main window drops grant"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 242,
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
   "title": "drop opens",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "a.md"
       }
      ],
      "via": "drop",
      "target": "main"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "tabs",
     "op": "length",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "unsupported file not opened",
   "given": {
    "files": [
     {
      "name": "x.bin",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "x.bin"
       }
      ],
      "via": "drop",
      "target": "main"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "drop on Print Preview grants nothing",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "a.md"
       }
      ],
      "via": "drop",
      "target": "print_preview"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-SHELL-004 A rejected drop says why

```json requirement
{
 "id": "VR-SHELL-004",
 "title": "A rejected drop says why",
 "state": "pending",
 "statement": "Dropping a folder or an unsupported file shows a message.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 89,
   "kind": "contract",
   "says": "Proposed (fixes D9)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "folder drop",
   "given": {
    "folders": [
     "d"
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "d"
       }
      ],
      "via": "drop",
      "target": "main"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "message",
     "op": "matches",
     "value": ".+"
    },
    {
     "step": "a",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N1",
   "title": "unsupported file drop",
   "given": {
    "files": [
     {
      "name": "x.bin",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "os_open",
     "inputs": {
      "paths": [
       {
        "path": "x.bin"
       }
      ],
      "via": "drop",
      "target": "main"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "message",
     "op": "matches",
     "value": ".+"
    }
   ]
  }
 ]
}
```

### VR-SHELL-005 Seven file groups are registered

```json requirement
{
 "id": "VR-SHELL-005",
 "title": "Seven file groups are registered",
 "state": "current",
 "statement": "The app registers and reports seven format groups: Markdown, MDX, text and code, PDF, HTML, Word and images; script types .cmd and .bat are not among them.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 72,
   "kind": "contract",
   "says": "7 groups; .cmd and .bat not registered"
  },
  {
   "path": "docs/PARITY.md",
   "line": 87,
   "kind": "doc",
   "says": "7 groups on both"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "seven groups",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "associations",
     "inputs": {
      "action": "status"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "groups",
     "op": "length",
     "value": 7
    },
    {
     "step": "s",
     "observe": "extensions",
     "op": "contains",
     "value": "mdx"
    },
    {
     "step": "s",
     "observe": "extensions",
     "op": "contains",
     "value": "heic"
    }
   ]
  },
  {
   "id": "N1",
   "title": "script types are not registered",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "registered_types",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "extensions",
     "op": "not_contains",
     "value": "cmd"
    },
    {
     "step": "r",
     "observe": "extensions",
     "op": "not_contains",
     "value": "bat"
    }
   ]
  }
 ]
}
```

### VR-SHELL-006 Setting the default app

```json requirement
{
 "id": "VR-SHELL-006",
 "title": "Setting the default app",
 "state": "current",
 "statement": "On Windows the app cannot set itself as default silently and opens the Default apps list; on macOS it sets a default only when the running bundle id is app.viewright.",
 "sources": [
  {
   "path": "docs/PARITY.md",
   "line": 87,
   "kind": "doc",
   "says": "per-OS behaviour"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "matching bundle id",
   "given": {
    "state": {
     "os": "macos"
    }
   },
   "when": [
    {
     "as": "s",
     "action": "associations",
     "inputs": {
      "action": "set",
      "bundle_id": "app.viewright"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  },
  {
   "id": "N1",
   "title": "other bundle id refused",
   "given": {
    "state": {
     "os": "macos"
    }
   },
   "when": [
    {
     "as": "s",
     "action": "associations",
     "inputs": {
      "action": "set",
      "bundle_id": "com.example.other"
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
  },
  {
   "id": "N2",
   "title": "Windows opens Default apps",
   "given": {
    "state": {
     "os": "windows"
    }
   },
   "when": [
    {
     "as": "s",
     "action": "associations",
     "inputs": {
      "action": "open_default_apps"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "result",
     "op": "contains",
     "value": "Default apps"
    }
   ]
  }
 ]
}
```

### VR-SHELL-007 DevTools only for interactive HTML

```json requirement
{
 "id": "VR-SHELL-007",
 "title": "DevTools only for interactive HTML",
 "state": "current",
 "statement": "The app chrome can never be inspected; DevTools opens only for a live interactive HTML preview that has keyboard focus.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 26,
   "kind": "decision",
   "says": "owner ruling 2026-11-21"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 139,
   "kind": "doc",
   "says": "shortcuts only inside an HTML preview"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "F12 inside preview",
   "given": {
    "state": {
     "os": "windows"
    }
   },
   "when": [
    {
     "as": "k",
     "action": "press_key",
     "inputs": {
      "chord": "F12",
      "focus": "interactive HTML preview"
     }
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "devtools",
     "op": "is",
     "value": "content"
    }
   ]
  },
  {
   "id": "N1",
   "title": "F12 on chrome is consumed",
   "given": {
    "state": {
     "os": "windows"
    }
   },
   "when": [
    {
     "as": "k",
     "action": "press_key",
     "inputs": {
      "chord": "F12",
      "focus": "sidebar"
     }
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "devtools",
     "op": "is",
     "value": "none"
    }
   ]
  },
  {
   "id": "N2",
   "title": "MDX preview is not inspectable",
   "given": {
    "state": {
     "os": "windows"
    }
   },
   "when": [
    {
     "as": "k",
     "action": "press_key",
     "inputs": {
      "chord": "F12",
      "focus": "MDX preview"
     }
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "devtools",
     "op": "is",
     "value": "none"
    }
   ]
  },
  {
   "id": "B1",
   "title": "macOS chord in a Markdown tab",
   "given": {
    "state": {
     "os": "macos"
    }
   },
   "when": [
    {
     "as": "k",
     "action": "press_key",
     "inputs": {
      "chord": "Cmd+Opt+I",
      "focus": "markdown editor"
     }
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "devtools",
     "op": "is",
     "value": "none"
    }
   ]
  }
 ]
}
```

### VR-SHELL-008 DevTools edits show in the original preview

```json requirement
{
 "id": "VR-SHELL-008",
 "title": "DevTools edits show in the original preview",
 "state": "pending",
 "statement": "A DOM edit made in DevTools appears in the original HTML preview.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 104,
   "kind": "contract",
   "says": "live-preview acceptance, #375"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "inspector reads the live value",
   "given": {
    "state": {
     "os": "windows"
    }
   },
   "when": [
    {
     "as": "k",
     "action": "press_key",
     "inputs": {
      "chord": "F12",
      "focus": "interactive HTML preview whose value changed after load"
     }
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "effect",
     "op": "contains",
     "value": "inspected document shows the changed value"
    }
   ]
  }
 ]
}
```

### VR-SHELL-009 Find has patterns, not disk search

```json requirement
{
 "id": "VR-SHELL-009",
 "title": "Find has patterns, not disk search",
 "state": "current",
 "statement": "The find bar offers case, whole-word and, where the surface supports it, regular-expression search, across open tabs and folder text files but never the whole disk.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 27,
   "kind": "decision",
   "says": "regex yes, no filesystem-wide search"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 132,
   "kind": "doc",
   "says": "tabs and folder search"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "pattern matches",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "a1 a22 ab"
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
      "query": "a\\d+",
      "pattern": true
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "matches",
     "op": "is",
     "value": 2
    }
   ]
  },
  {
   "id": "N1",
   "title": "pattern off is literal",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "a1 a22 ab"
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
      "query": "a\\d+",
      "pattern": false
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "matches",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "no whole-disk scope",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "a"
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
      "query": "a",
      "scope": "all_tabs"
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "scopes",
     "op": "not_contains",
     "value": "disk"
    }
   ]
  }
 ]
}
```

### VR-SHELL-010 Cross-tab search names skipped tabs

```json requirement
{
 "id": "VR-SHELL-010",
 "title": "Cross-tab search names skipped tabs",
 "state": "pending",
 "statement": "Cross-document search results say when open tabs were not searched.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 98,
   "kind": "contract",
   "says": "'say when tabs were skipped' is proposed (D10)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "cold tab reported",
   "given": {
    "files": [
     {
      "name": "t1.txt",
      "text": "x"
     },
     {
      "name": "t2.txt",
      "text": "x"
     },
     {
      "name": "t3.txt",
      "text": "x"
     },
     {
      "name": "t4.txt",
      "text": "x"
     },
     {
      "name": "t5.txt",
      "text": "x"
     },
     {
      "name": "t6.txt",
      "text": "x"
     },
     {
      "name": "t7.txt",
      "text": "x"
     },
     {
      "name": "t8.txt",
      "text": "x"
     },
     {
      "name": "t9.txt",
      "text": "x"
     }
    ],
    "state": {
     "open_tabs": 9,
     "live_tab_limit": 8
    }
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "t9.txt"
      },
      "query": "x",
      "scope": "all_tabs"
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "skipped_tabs",
     "op": "at_least",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "nothing reported when all are searched",
   "given": {
    "files": [
     {
      "name": "t1.txt",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "f",
     "action": "find",
     "inputs": {
      "path": {
       "path": "t1.txt"
      },
      "query": "x",
      "scope": "all_tabs"
     }
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "skipped_tabs",
     "op": "is",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-SHELL-011 Reload keys never reload the app

```json requirement
{
 "id": "VR-SHELL-011",
 "title": "Reload keys never reload the app",
 "state": "current",
 "statement": "F5 and Ctrl+R never reload the app shell; Ctrl+F and Ctrl+G open the app's find, not the engine's.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 140,
   "kind": "doc",
   "says": "F5/Ctrl+R"
  },
  {
   "path": "PRODUCT.md",
   "line": 137,
   "kind": "doc",
   "says": "app find"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "F5 does not reload",
   "given": {},
   "when": [
    {
     "as": "k",
     "action": "press_key",
     "inputs": {
      "chord": "F5",
      "focus": "dirty text editor"
     }
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "reloaded",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P1",
   "title": "Ctrl+G opens app find",
   "given": {},
   "when": [
    {
     "as": "k",
     "action": "press_key",
     "inputs": {
      "chord": "Ctrl+G",
      "focus": "markdown editor"
     }
    }
   ],
   "expect": [
    {
     "step": "k",
     "observe": "effect",
     "op": "contains",
     "value": "ViewRight Find"
    }
   ]
  }
 ]
}
```

### VR-SHELL-012 Minimum window size

```json requirement
{
 "id": "VR-SHELL-012",
 "title": "Minimum window size",
 "state": "current",
 "statement": "The main window cannot be made smaller than 640 by 480 on Windows or 360 by 420 on macOS.",
 "sources": [
  {
   "path": "docs/PARITY.md",
   "line": 95,
   "kind": "doc",
   "says": "per-OS minimums"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Windows minimum",
   "given": {
    "state": {
     "os": "windows"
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
     "observe": "window_min",
     "op": "is",
     "value": "640x480"
    }
   ]
  },
  {
   "id": "B2",
   "title": "macOS minimum",
   "given": {
    "state": {
     "os": "macos"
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
     "observe": "window_min",
     "op": "is",
     "value": "360x420"
    }
   ]
  }
 ]
}
```

### VR-SHELL-013 Startup failure is explained

```json requirement
{
 "id": "VR-SHELL-013",
 "title": "Startup failure is explained",
 "state": "current",
 "statement": "When the app cannot start safely it shows a native message and exits with a failure code instead of running half started.",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 67,
   "kind": "contract",
   "says": "exits with a native message"
  },
  {
   "path": "src-tauri/src/lib.rs",
   "line": 63,
   "kind": "code",
   "says": "dialog title, closes after two minutes"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "unopenable database",
   "given": {
    "state": {
     "viewright.db": "cannot be opened (locked)"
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
     "observe": "exit_code",
     "op": "is",
     "value": 1
    },
    {
     "step": "a",
     "observe": "message",
     "op": "contains",
     "value": "could not open its database"
    }
   ]
  },
  {
   "id": "N1",
   "title": "a corrupt database is not a startup failure",
   "given": {
    "files": [
     {
      "name": "viewright.db",
      "text": "junk"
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
    }
   ]
  }
 ]
}
```

### VR-SHELL-014 Looks and accents

```json requirement
{
 "id": "VR-SHELL-014",
 "title": "Looks and accents",
 "state": "current",
 "statement": "New installs follow the OS between the Light and Dark looks with a green accent; fonts saved by earlier versions that no longer ship move to their replacements.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 246,
   "kind": "doc",
   "says": "Auto default, nine accents"
  },
  {
   "path": "CHANGELOG.md",
   "line": 15,
   "kind": "doc",
   "says": "saved font choices move"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "fresh install on a dark OS",
   "given": {
    "state": {
     "os_appearance": "dark",
     "data": "empty"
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
     "observe": "theme",
     "op": "is",
     "value": "suite-dark"
    },
    {
     "step": "a",
     "observe": "accent",
     "op": "is",
     "value": "green"
    }
   ]
  },
  {
   "id": "P2",
   "title": "fresh install on a light OS",
   "given": {
    "state": {
     "os_appearance": "light",
     "data": "empty"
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
     "observe": "theme",
     "op": "is",
     "value": "suite-light"
    }
   ]
  },
  {
   "id": "B1",
   "title": "a retired font is replaced",
   "given": {
    "state": {
     "saved_fontFamily": "Switzer"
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
     "observe": "chrome_font",
     "op": "is",
     "value": "Inter"
    }
   ]
  }
 ]
}
```

### VR-SHELL-015 Chrome font is Inter

```json requirement
{
 "id": "VR-SHELL-015",
 "title": "Chrome font is Inter",
 "state": "current",
 "statement": "Application chrome is set in Inter by default.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 151,
   "kind": "decision",
   "says": "Inter for chrome"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "default chrome",
   "given": {
    "state": {
     "data": "empty"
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
     "observe": "chrome_font",
     "op": "is",
     "value": "Inter"
    }
   ]
  }
 ]
}
```

### VR-SHELL-016 In-page glass

```json requirement
{
 "id": "VR-SHELL-016",
 "title": "In-page glass",
 "state": "disputed",
 "statement": "App chrome uses no blurred, translucent (backdrop-filter) surfaces.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 137,
   "kind": "contract",
   "says": "conflict listed for the owner"
  },
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 92,
   "kind": "contract",
   "says": "strict reading until answered"
  },
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 20,
   "kind": "decision",
   "says": "'no glass for us', said about Mica"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Is in-page CSS glass (backdrop-filter) allowed, or does Adrian's 'no glass for us' ban it as well as OS window materials?",
 "cases": []
}
```

### VR-SHELL-017 Windows title bar and menus

```json requirement
{
 "id": "VR-SHELL-017",
 "title": "Windows title bar and menus",
 "state": "pending",
 "statement": "The Windows title bar, tabs and menus reach Edge-level polish and are approved by the owner.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 21,
   "kind": "decision",
   "says": "owner's #348 dissatisfaction and acceptance"
  },
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 93,
   "kind": "contract",
   "says": "approval before #348 closes"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "approved screenshots",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "inspect_chrome",
     "inputs": {
      "surface": "titlebar"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "screenshot_approved",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-SHELL-018 Open from clipboard

```json requirement
{
 "id": "VR-SHELL-018",
 "title": "Open from clipboard",
 "state": "current",
 "statement": "Open from clipboard opens copied files and images like a drop, a web address as a live preview and other text as a new draft; in a text field the paste keys paste normally.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 74,
   "kind": "contract",
   "says": "routing"
  },
  {
   "path": "PRODUCT.md",
   "line": 144,
   "kind": "doc",
   "says": "suppression"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "a web address",
   "given": {},
   "when": [
    {
     "as": "p",
     "action": "paste_open",
     "inputs": {
      "clipboard": "text",
      "value": "https://example.com/",
      "focus": "window"
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "kind",
     "op": "is",
     "value": "web_preview"
    }
   ]
  },
  {
   "id": "P2",
   "title": "plain text becomes a draft",
   "given": {},
   "when": [
    {
     "as": "p",
     "action": "paste_open",
     "inputs": {
      "clipboard": "text",
      "value": "hello world",
      "focus": "window"
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "kind",
     "op": "is",
     "value": "draft"
    },
    {
     "step": "p",
     "observe": "text",
     "op": "is",
     "value": "hello world"
    }
   ]
  },
  {
   "id": "P3",
   "title": "a copied file",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "p",
     "action": "paste_open",
     "inputs": {
      "clipboard": "files",
      "value": {
       "path": "a.md"
      },
      "focus": "window"
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "kind",
     "op": "is",
     "value": "file"
    },
    {
     "step": "p",
     "observe": "tabs",
     "op": "length",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "inside a text field",
   "given": {},
   "when": [
    {
     "as": "p",
     "action": "paste_open",
     "inputs": {
      "clipboard": "text",
      "value": "https://example.com/",
      "focus": "text field"
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "kind",
     "op": "is",
     "value": "pasted_into_field"
    },
    {
     "step": "p",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-SHELL-019 Network paths from the clipboard

```json requirement
{
 "id": "VR-SHELL-019",
 "title": "Network paths from the clipboard",
 "state": "unknown",
 "statement": "Open from clipboard opens a copied network (UNC) file path.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 113,
   "kind": "contract",
   "says": "open gap"
  }
 ],
 "platforms": [
  "windows"
 ],
 "question": "Should a UNC path taken from the clipboard be refused, or opened as today?",
 "cases": []
}
```

### VR-SHELL-020 Setup keeps unsaved work

```json requirement
{
 "id": "VR-SHELL-020",
 "title": "Setup keeps unsaved work",
 "state": "current",
 "statement": "Installing over a running Windows app keeps unsaved work and restores it as unsaved after relaunch, including when setup fails; setup never force-terminates the app.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 238,
   "kind": "doc",
   "says": "recovery snapshot, restore on failure, no forced kill"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "dirty text returns",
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
     "as": "s",
     "action": "run_setup",
     "inputs": {
      "fail": false
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "restored_dirty",
     "op": "contains",
     "value": "a.txt"
    },
    {
     "step": "s",
     "observe": "forced_kill",
     "op": "is",
     "value": false
    },
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N1",
   "title": "failed setup still restores",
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
     "as": "s",
     "action": "run_setup",
     "inputs": {
      "fail": true
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "app_runs",
     "op": "is",
     "value": true
    },
    {
     "step": "s",
     "observe": "restored_dirty",
     "op": "contains",
     "value": "a.txt"
    }
   ]
  }
 ]
}
```

### VR-SHELL-021 External image editing needs a grant

```json requirement
{
 "id": "VR-SHELL-021",
 "title": "External image editing needs a grant",
 "state": "current",
 "statement": "Edit image externally opens only an image file the app has been granted.",
 "sources": [
  {
   "path": "docs/contracts/desktop-shell.md",
   "line": 75,
   "kind": "contract",
   "says": "only brokered image files"
  },
  {
   "path": "src-tauri/document-workspace/CHANGELOG.md",
   "line": 68,
   "kind": "doc",
   "says": "refuses any other file"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "ungranted image refused",
   "given": {
    "files": [
     {
      "name": "a.png",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "e",
     "action": "open_externally",
     "inputs": {
      "path": {
       "path": "a.png"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "e",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N2",
   "title": "a granted non-image refused",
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
     "as": "o",
     "action": "open_doc",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "e",
     "action": "open_externally",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "e",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  }
 ]
}
```
