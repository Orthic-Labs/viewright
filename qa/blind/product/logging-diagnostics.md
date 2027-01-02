# Logging, diagnostics and crash reporting

A local, bounded, redacted log the user can choose to send when reporting a problem. Nothing is uploaded. The case folder `appdata` stands for the app's per-user data folder.


## Actions

```json actions
[
 {
  "name": "launch",
  "means": "Start the app",
  "inputs": {},
  "answers": {
   "stderr": "text"
  },
  "interface": "window"
 },
 {
  "name": "relaunch",
  "means": "Start again",
  "inputs": {},
  "answers": {},
  "interface": "window"
 },
 {
  "name": "launch_test_profile",
  "means": "Start a test or QA build",
  "inputs": {},
  "answers": {
   "installed_log_changed": "bool"
  },
  "interface": "internal"
 },
 {
  "name": "open_document",
  "means": "Open a file",
  "inputs": {
   "path": "file"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "network_requests",
  "means": "Hosts the app contacted",
  "inputs": {},
  "answers": {
   "hosts": "list"
  },
  "interface": "internal"
 },
 {
  "name": "force_panic",
  "means": "Cause a native panic",
  "inputs": {
   "message": "text"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "force_window_error",
  "means": "Throw an unhandled window error",
  "inputs": {
   "message": "text"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "record_native_detail",
  "means": "A native event with free text",
  "inputs": {
   "event": "name",
   "detail": "text"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "record_renderer_event",
  "means": "A renderer event",
  "inputs": {
   "label": "name",
   "detail": "text"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "emit_events",
  "means": "Many events",
  "inputs": {
   "label": "name",
   "count": "number",
   "detail_bytes": "size"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "export_log",
  "means": "The bundle Copy log produces",
  "inputs": {},
  "answers": {
   "text": "bundle"
  },
  "interface": "window"
 },
 {
  "name": "read_log",
  "means": "Read events.jsonl",
  "inputs": {},
  "answers": {
   "text": "file text"
  },
  "interface": "internal"
 },
 {
  "name": "log_file",
  "means": "Log file size (0 when absent)",
  "inputs": {},
  "answers": {
   "bytes": "size"
  },
  "interface": "internal"
 },
 {
  "name": "list_log_folder",
  "means": "List the logs folder",
  "inputs": {},
  "answers": {
   "names": "list"
  },
  "interface": "internal"
 },
 {
  "name": "set_diagnostics",
  "means": "Toggle in Settings > Privacy",
  "inputs": {
   "enabled": "bool"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "view_diagnostics",
  "means": "Open Settings > Diagnostics",
  "inputs": {},
  "answers": {
   "entries": "list",
   "message": "text",
   "actions": "button labels"
  },
  "interface": "window"
 },
 {
  "name": "email_support",
  "means": "Press Email to support",
  "inputs": {},
  "answers": {
   "mail_to": "address",
   "mail_subject": "text",
   "mail_opened": "bool",
   "mail_sent": "bool",
   "clipboard": "text",
   "failure_shown": "bool"
  },
  "interface": "window"
 },
 {
  "name": "copy_log",
  "means": "Press Copy log",
  "inputs": {},
  "answers": {
   "clipboard": "text",
   "failure_shown": "bool"
  },
  "interface": "window"
 },
 {
  "name": "clear_log",
  "means": "Press Clear",
  "inputs": {
   "section": "Diagnostics or Privacy"
  },
  "answers": {
   "error_shown": "bool",
   "success_shown": "bool"
  },
  "interface": "window"
 },
 {
  "name": "wait",
  "means": "Let time pass",
  "inputs": {
   "seconds": "time"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "call_log_command",
  "means": "Call a log command from a window",
  "inputs": {
   "window": "label",
   "command": "name"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "uninstall",
  "means": "Run the Windows uninstaller",
  "inputs": {
   "delete_app_data": "bool"
  },
  "answers": {
   "log_folder_exists": "bool",
   "dev_folder_exists": "bool"
  },
  "interface": "window"
 },
 {
  "name": "run_cli",
  "means": "Run viewright-cli",
  "inputs": {
   "args": "arguments"
  },
  "answers": {
   "stdout": "text"
  },
  "interface": "cli"
 }
]
```

## Current behaviour

### VR-LOG-001 Diagnostics stay on the device

```json requirement
{
 "id": "VR-LOG-001",
 "title": "Diagnostics stay on the device",
 "state": "current",
 "statement": "The app never uploads logs, crash data or events; they leave the device only by the user's own copy or email action.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 74,
   "kind": "decision",
   "says": "Resolved: recorded locally, sent only by the user"
  },
  {
   "path": "legal/PRIVACY_NOTICE.md",
   "line": 25,
   "kind": "doc",
   "says": "No uploader"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Normal use makes no diagnostic request",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true,
     "auto_update_check": false
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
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
     "as": "n",
     "action": "network_requests",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "n",
     "observe": "hosts",
     "op": "is",
     "value": []
    }
   ]
  },
  {
   "id": "N1",
   "title": "A crash is not sent",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true,
     "auto_update_check": false
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "c",
     "action": "force_window_error",
     "inputs": {
      "message": "boom"
     }
    },
    {
     "as": "r",
     "action": "relaunch",
     "inputs": {}
    },
    {
     "as": "n",
     "action": "network_requests",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "n",
     "observe": "hosts",
     "op": "is",
     "value": []
    }
   ]
  }
 ]
}
```

### VR-LOG-002 One bounded log file

```json requirement
{
 "id": "VR-LOG-002",
 "title": "One bounded log file",
 "state": "current",
 "statement": "The app writes its diagnostics to logs/events.jsonl in its per-user data folder, never growing past 4 MiB; a test run never writes under the installed app's folder.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 53,
   "kind": "doc",
   "says": "Path, 4 MiB cap"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 80,
   "kind": "contract",
   "says": "4 MiB, 80 entries, queue 1024"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 89,
   "kind": "contract",
   "says": "Tests never write the installed folder"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Start is recorded",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "file:appdata/logs/events.jsonl",
     "op": "contains",
     "value": "app_started"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Full log stays within the cap",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "emit_events",
     "inputs": {
      "label": "app_started",
      "count": 5000,
      "detail_bytes": 2048
     }
    },
    {
     "as": "f",
     "action": "log_file",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "bytes",
     "op": "at_most",
     "value": 4194304
    }
   ]
  },
  {
   "id": "N1",
   "title": "Test profile does not touch the installed log",
   "given": {
    "state": {
     "installed_app_log": "exists"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch_test_profile",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "installed_log_changed",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-LOG-003 On by default; off is honoured from startup

```json requirement
{
 "id": "VR-LOG-003",
 "title": "On by default; off is honoured from startup",
 "state": "current",
 "statement": "The app records diagnostics unless the user turned them off, and after a relaunch records nothing of any kind when they are off.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 77,
   "kind": "contract",
   "says": "No native, renderer, panic or window record when off"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 76,
   "kind": "decision",
   "says": "Absent key means on"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 276,
   "kind": "doc",
   "says": "Can be turned off"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "No stored choice records",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "settings": "none stored"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "file:appdata/logs/events.jsonl",
     "op": "contains",
     "value": "app_started"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Off records nothing at start",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": false
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "exists:appdata/logs/events.jsonl",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "Off covers panic and window error",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": false
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "p",
     "action": "force_panic",
     "inputs": {
      "message": "boom"
     }
    },
    {
     "as": "r",
     "action": "relaunch",
     "inputs": {}
    },
    {
     "as": "w",
     "action": "force_window_error",
     "inputs": {
      "message": "bang"
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "exists:appdata/logs/events.jsonl",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B1",
   "title": "Off also covers a startup failure",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": false,
     "database_cannot_open": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "exists:appdata/logs/events.jsonl",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P2",
   "title": "Choice survives relaunch",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "t",
     "action": "set_diagnostics",
     "inputs": {
      "enabled": false
     }
    },
    {
     "as": "r",
     "action": "relaunch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_native_detail",
     "inputs": {
      "event": "after_off",
      "detail": "x"
     }
    },
    {
     "as": "f",
     "action": "read_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "text",
     "op": "not_contains",
     "value": "after_off"
    }
   ]
  }
 ]
}
```

### VR-LOG-004 Panics and window errors are recorded scrubbed

```json requirement
{
 "id": "VR-LOG-004",
 "title": "Panics and window errors are recorded scrubbed",
 "state": "current",
 "statement": "The app records a native panic as rust_panic and a window error as renderer_crash, with scrubbed message and location, no backtrace and no report file.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 83,
   "kind": "contract",
   "says": "Event names, scrub, no backtrace or report file"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Panic",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "p",
     "action": "force_panic",
     "inputs": {
      "message": "kaboom"
     }
    },
    {
     "as": "x",
     "action": "export_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "text",
     "op": "contains",
     "value": "rust_panic"
    },
    {
     "step": "x",
     "observe": "text",
     "op": "contains",
     "value": "kaboom"
    },
    {
     "step": "x",
     "observe": "text",
     "op": "not_contains",
     "value": "stack backtrace"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Window error",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "w",
     "action": "force_window_error",
     "inputs": {
      "message": "bang"
     }
    },
    {
     "as": "x",
     "action": "export_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "text",
     "op": "contains",
     "value": "renderer_crash"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Home path in a panic message is masked on disk",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "p",
     "action": "force_panic",
     "inputs": {
      "message": "cannot read /Users/ada/secret.txt"
     }
    },
    {
     "as": "f",
     "action": "read_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "text",
     "op": "not_contains",
     "value": "/Users/ada"
    }
   ]
  },
  {
   "id": "N2",
   "title": "No crash report file appears",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "p",
     "action": "force_panic",
     "inputs": {
      "message": "x"
     }
    },
    {
     "as": "d",
     "action": "list_log_folder",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "d",
     "observe": "names",
     "op": "is",
     "value": [
      "events.jsonl"
     ]
    }
   ]
  }
 ]
}
```

### VR-LOG-005 Startup failures are recorded

```json requirement
{
 "id": "VR-LOG-005",
 "title": "Startup failures are recorded",
 "state": "current",
 "statement": "The app records a startup failure that happens after its data folder is settled; a failure to settle it is only shown and written to stderr.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 84,
   "kind": "contract",
   "says": "Recorded through the early path; earlier ones alert only"
  },
  {
   "path": "src-tauri/src/lib.rs",
   "line": 248,
   "kind": "code",
   "says": "Event name"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Database cannot open",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true,
     "database_cannot_open": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "file:appdata/logs/events.jsonl",
     "op": "contains",
     "value": "startup_db_fatal"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Data folder unavailable",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true,
     "data_folder_unavailable": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "stderr",
     "op": "contains",
     "value": "ViewRight: "
    },
    {
     "step": "l",
     "observe": "exists:appdata/logs/events.jsonl",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-LOG-006 Exported log holds no private text

```json requirement
{
 "id": "VR-LOG-006",
 "title": "Exported log holds no private text",
 "state": "current",
 "statement": "The copied or exported log holds no home directory, account name, document path or document text.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 39,
   "kind": "doc",
   "says": "Bundle is key-redacted and scrubbed"
  },
  {
   "path": "CHANGELOG.md",
   "line": 130,
   "kind": "doc",
   "says": "detail holds paths and names and is stripped from renderer telemetry"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 78,
   "kind": "contract",
   "says": "No home directory, account or document text; masked shapes allowed"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Home path in a native detail",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_native_detail",
     "inputs": {
      "event": "saved_tabs",
      "detail": "could not open /Users/ada/Private/plan.txt"
     }
    },
    {
     "as": "x",
     "action": "export_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "text",
     "op": "not_contains",
     "value": "/Users/ada"
    },
    {
     "step": "x",
     "observe": "text",
     "op": "contains",
     "value": "saved_tabs"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Renderer detail with a file name is dropped",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_renderer_event",
     "inputs": {
      "label": "react:boundary",
      "detail": "/Users/ada/plan.txt"
     }
    },
    {
     "as": "x",
     "action": "export_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "text",
     "op": "not_contains",
     "value": "plan.txt"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Document text never appears",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "ZEBRA-SECRET\n"
     }
    ],
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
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
     "as": "x",
     "action": "export_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "text",
     "op": "not_contains",
     "value": "ZEBRA-SECRET"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Windows home path",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_native_detail",
     "inputs": {
      "event": "saved_tabs",
      "detail": "C:\\Users\\ada\\notes.txt"
     }
    },
    {
     "as": "x",
     "action": "export_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "text",
     "op": "not_contains",
     "value": "Users\\\\ada"
    },
    {
     "step": "x",
     "observe": "text",
     "op": "not_contains",
     "value": "Users\\ada"
    }
   ]
  }
 ]
}
```

### VR-LOG-007 Only known renderer events are kept

```json requirement
{
 "id": "VR-LOG-007",
 "title": "Only known renderer events are kept",
 "state": "current",
 "statement": "The app records only renderer events whose label is on its fixed list, with kind, surface, duration and name, and keeps the last 80 in the list it shows.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 79,
   "kind": "contract",
   "says": "Allowlist"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 61,
   "kind": "doc",
   "says": "80-entry ring, four fields"
  },
  {
   "path": "CHANGELOG.md",
   "line": 125,
   "kind": "doc",
   "says": "Events are named"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Listed label is named",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_renderer_event",
     "inputs": {
      "label": "react:boundary",
      "detail": ""
     }
    },
    {
     "as": "x",
     "action": "export_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "text",
     "op": "contains",
     "value": "react:boundary"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Unlisted label is dropped",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_renderer_event",
     "inputs": {
      "label": "made-up:label",
      "detail": ""
     }
    },
    {
     "as": "x",
     "action": "export_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "x",
     "observe": "text",
     "op": "not_contains",
     "value": "made-up:label"
    }
   ]
  },
  {
   "id": "B1",
   "title": "81 events keep 80",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "emit_events",
     "inputs": {
      "label": "react:boundary",
      "count": 81,
      "detail_bytes": 0
     }
    },
    {
     "as": "v",
     "action": "view_diagnostics",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "v",
     "observe": "entries",
     "op": "length",
     "value": 80
    }
   ]
  }
 ]
}
```

### VR-LOG-008 Diagnostics settings and email

```json requirement
{
 "id": "VR-LOG-008",
 "title": "Diagnostics settings and email",
 "state": "current",
 "statement": "Settings offers Email to support, Copy log, Refresh and Clear log with the recent entries; email copies the log and opens a message to hello@viewright.cc that the user sends; when diagnostics are off it only says so.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 65,
   "kind": "doc",
   "says": "Buttons, list, off message, address"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 27,
   "kind": "decision",
   "says": "ViewRight uses hello@viewright.cc"
  },
  {
   "path": "src/settings/sections/DiagnosticsSection.tsx",
   "line": 21,
   "kind": "code",
   "says": "Off wording"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Email to support",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "e",
     "action": "email_support",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "e",
     "observe": "mail_to",
     "op": "is",
     "value": "hello@viewright.cc"
    },
    {
     "step": "e",
     "observe": "mail_subject",
     "op": "contains",
     "value": "diagnostics"
    },
    {
     "step": "e",
     "observe": "clipboard",
     "op": "contains",
     "value": "app_started"
    },
    {
     "step": "e",
     "observe": "mail_sent",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P2",
   "title": "Copy log",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "c",
     "action": "copy_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "clipboard",
     "op": "contains",
     "value": "app_started"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Off shows no actions",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": false
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "v",
     "action": "view_diagnostics",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "v",
     "observe": "message",
     "op": "contains",
     "value": "currently off"
    },
    {
     "step": "v",
     "observe": "actions",
     "op": "is",
     "value": []
    }
   ]
  }
 ]
}
```

### VR-LOG-009 Log commands answer only the main window

```json requirement
{
 "id": "VR-LOG-009",
 "title": "Log commands answer only the main window",
 "state": "current",
 "statement": "The app lets only its main window write, collect or clear the log and report window crashes.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 86,
   "kind": "contract",
   "says": "Main window only"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Main window",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "c",
     "action": "call_log_command",
     "inputs": {
      "window": "main",
      "command": "collect"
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
   "id": "N1",
   "title": "Other window",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "c",
     "action": "call_log_command",
     "inputs": {
      "window": "print-preview",
      "command": "clear"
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
     "observe": "file:appdata/logs/events.jsonl",
     "op": "contains",
     "value": "app_started"
    }
   ]
  }
 ]
}
```

## Pending and target behaviour

### VR-LOG-010 Unreadable settings mean diagnostics on, early and late

```json requirement
{
 "id": "VR-LOG-010",
 "title": "Unreadable settings mean diagnostics on, early and late",
 "state": "pending",
 "statement": "When the settings cannot be opened, the app records diagnostics both before and after setup.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 76,
   "kind": "decision",
   "says": "Unreadable means on in both; code change pending"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Corrupt settings document",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "settings": "both settings documents unreadable"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_native_detail",
     "inputs": {
      "event": "saved_tabs",
      "detail": "late"
     }
    },
    {
     "as": "f",
     "action": "read_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "text",
     "op": "contains",
     "value": "app_started"
    },
    {
     "step": "f",
     "observe": "text",
     "op": "contains",
     "value": "saved_tabs"
    }
   ]
  }
 ]
}
```

### VR-LOG-011 Stored log is scrubbed before writing

```json requirement
{
 "id": "VR-LOG-011",
 "title": "Stored log is scrubbed before writing",
 "state": "pending",
 "statement": "Every free-form string is scrubbed before it reaches the log file on disk.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 78,
   "kind": "contract",
   "says": "Native record_detail callers must meet it"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 39,
   "kind": "doc",
   "says": "Known defect: on-disk file keeps unscrubbed detail"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Native detail with a home path",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_native_detail",
     "inputs": {
      "event": "saved_tabs",
      "detail": "could not open /Users/ada/Private/plan.txt"
     }
    },
    {
     "as": "f",
     "action": "read_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "text",
     "op": "not_contains",
     "value": "/Users/ada"
    },
    {
     "step": "f",
     "observe": "text",
     "op": "contains",
     "value": "saved_tabs"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Early startup failure with a path",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true,
     "database_cannot_open": true,
     "account_name": "ada"
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "f",
     "action": "read_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "f",
     "observe": "text",
     "op": "not_contains",
     "value": "ada"
    }
   ]
  }
 ]
}
```

### VR-LOG-012 Clear means empty

```json requirement
{
 "id": "VR-LOG-012",
 "title": "Clear means empty",
 "state": "pending",
 "statement": "Clear log reports success only after queued records are drained and the log is empty, and reports an error otherwise, in both places that offer it.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 81,
   "kind": "contract",
   "says": "Drain first; failure keeps the log and says so"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 36,
   "kind": "doc",
   "says": "Known defect"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Clear after a burst",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "emit_events",
     "inputs": {
      "label": "react:boundary",
      "count": 500,
      "detail_bytes": 0
     }
    },
    {
     "as": "c",
     "action": "clear_log",
     "inputs": {
      "section": "Diagnostics"
     }
    },
    {
     "as": "w",
     "action": "wait",
     "inputs": {
      "seconds": 2
     }
    },
    {
     "as": "f",
     "action": "log_file",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "f",
     "observe": "bytes",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "N1",
   "title": "Drain fails",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true,
     "log_drain_fails": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "c",
     "action": "clear_log",
     "inputs": {
      "section": "Privacy"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "error_shown",
     "op": "is",
     "value": true
    },
    {
     "step": "c",
     "observe": "success_shown",
     "op": "is",
     "value": false
    },
    {
     "step": "c",
     "observe": "file:appdata/logs/events.jsonl",
     "op": "contains",
     "value": "app_started"
    }
   ]
  }
 ]
}
```

### VR-LOG-013 Copy and email tell the truth

```json requirement
{
 "id": "VR-LOG-013",
 "title": "Copy and email tell the truth",
 "state": "pending",
 "statement": "Every copy action reports a clipboard failure; Email to support copies the entries the user sees and opens the mail client only after a successful copy, else offers a fallback.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 82,
   "kind": "contract",
   "says": "Proposed; fixes D2 and D5"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Clipboard denied on email",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true,
     "clipboard_denied": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "e",
     "action": "email_support",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "e",
     "observe": "mail_opened",
     "op": "is",
     "value": false
    },
    {
     "step": "e",
     "observe": "failure_shown",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N2",
   "title": "Clipboard denied on Privacy copy",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true,
     "clipboard_denied": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "c",
     "action": "copy_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "failure_shown",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P1",
   "title": "A native record that is copied is also listed",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "diagnostics": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "m",
     "action": "record_native_detail",
     "inputs": {
      "event": "saved_tabs",
      "detail": "x"
     }
    },
    {
     "as": "v",
     "action": "view_diagnostics",
     "inputs": {}
    },
    {
     "as": "c",
     "action": "copy_log",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "clipboard",
     "op": "contains",
     "value": "saved_tabs"
    },
    {
     "step": "v",
     "observe": "entries",
     "op": "contains",
     "value": "saved_tabs"
    }
   ]
  }
 ]
}
```

### VR-LOG-014 Uninstall with Delete app data removes the log

```json requirement
{
 "id": "VR-LOG-014",
 "title": "Uninstall with Delete app data removes the log",
 "state": "pending",
 "statement": "When the user ticks Delete app data, the Windows uninstaller deletes the ViewRight and ViewRightDev folders in Roaming and Local app data.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 85,
   "kind": "decision",
   "says": "Delete both folders"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Ticked",
   "given": {
    "state": {
     "installed": true,
     "log": "exists"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "uninstall",
     "inputs": {
      "delete_app_data": true
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "log_folder_exists",
     "op": "is",
     "value": false
    },
    {
     "step": "u",
     "observe": "dev_folder_exists",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N1",
   "title": "Not ticked keeps the data",
   "given": {
    "state": {
     "installed": true,
     "log": "exists"
    }
   },
   "when": [
    {
     "as": "u",
     "action": "uninstall",
     "inputs": {
      "delete_app_data": false
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "log_folder_exists",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-LOG-015 Command line exposes no log content unsafely

```json requirement
{
 "id": "VR-LOG-015",
 "title": "Command line exposes no log content unsafely",
 "state": "pending",
 "statement": "Any command-line tool that returns log or crash content is read-only and scrubbed.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 88,
   "kind": "contract",
   "says": "Read effect and scrubbed; proposed"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Contract has no unscrubbed log tool",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "run_cli",
     "inputs": {
      "args": [
       "contract",
       "--json"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "stdout",
     "op": "not_contains",
     "value": "clear_log"
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "not_contains",
     "value": "events.jsonl"
    }
   ]
  }
 ]
}
```

## Unknown

### VR-LOG-016 Native faults and lost web view processes

```json requirement
{
 "id": "VR-LOG-016",
 "title": "Native faults and lost web view processes",
 "state": "unknown",
 "statement": "A panic before the hook, an abort, a native fault or a gone web view process leaves no record.",
 "sources": [
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 43,
   "kind": "doc",
   "says": "Unrecorded failure kinds"
  },
  {
   "path": "docs/contracts/logging-diagnostics-crash.md",
   "line": 95,
   "kind": "contract",
   "says": "Only a recommendation to ask RightKit"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Must a native fault, abort or lost web view process leave a local record?",
 "cases": []
}
```
