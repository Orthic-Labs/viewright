# Settings, legal assent and update

Preferences, the first-run terms record and in-app updates. ViewRight has been free since 25 December 2026: every licence rule in the 29 October contract is retired. The update source is UPDATE-TIER-ROUTING.md (GitHub releases); the api.orthiclabs.com feed still named in ARCHITECTURE.md, FEATURES.md and contract C12 is superseded.

## Actions

```json actions
[
 {
  "name": "start_app",
  "means": "Start the app on the case's app root (settings and receipt files)",
  "inputs": {},
  "answers": {
   "settings": "effective settings as JSON",
   "settings_v2": "stored new document values as JSON",
   "running": "window opened",
   "read_only": "true when settings cannot be saved",
   "first_event_logged": "true when a native event was written",
   "update_requests": "update requests made"
  },
  "interface": "window"
 },
 {
  "name": "settings_patch",
  "means": "Call a settings command",
  "inputs": {
   "changes": "key/value object",
   "expected_revision": "revision read",
   "window": "main | print_preview",
   "command": "get | patch | reset | describe"
  },
  "answers": {
   "revision": "new revision",
   "value": "stored values"
  },
  "interface": "internal"
 },
 {
  "name": "settings_record_get",
  "means": "Read through the explorer record command",
  "inputs": {
   "key": "key"
  },
  "answers": {
   "value": "text"
  },
  "interface": "internal"
 },
 {
  "name": "open_settings",
  "means": "Open Settings",
  "inputs": {
   "section": "section name"
  },
  "answers": {
   "sections": "section names",
   "text": "visible text",
   "links": "link targets"
  },
  "interface": "window"
 },
 {
  "name": "legal_status",
  "means": "Start the app and observe the first-run gate",
  "inputs": {},
  "answers": {
   "gate_shown": "true when the terms gate blocks the workspace",
   "documents": "document titles the gate lists",
   "receipt_version": "accepted version",
   "receipt_time": "accepted time"
  },
  "interface": "window"
 },
 {
  "name": "legal_accept",
  "means": "Accept in the gate",
  "inputs": {
   "version": "version the page declares",
   "renderer_time": "clock the page claims"
  },
  "answers": {
   "receipt_time": "stored time"
  },
  "interface": "window"
 },
 {
  "name": "legal_receipt_call",
  "means": "Call a receipt command",
  "inputs": {
   "command": "read | create | reset",
   "window": "main | print_preview"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "check_updates",
  "means": "Check for updates",
  "inputs": {},
  "answers": {
   "status": "current | available | failed",
   "offered_version": "version offered",
   "requested_urls": "URLs requested",
   "sent_headers": "request header names",
   "toast": "announcement",
   "download_requests": "installer downloads started",
   "installed": "true if anything was installed"
  },
  "interface": "window"
 },
 {
  "name": "install_update",
  "means": "Install the offered update",
  "inputs": {},
  "answers": {
   "status": "installing | failed",
   "installed": "true when installed",
   "manual_download": "URL offered",
   "logged": "log event names",
   "action_offered": "visible action"
  },
  "interface": "window"
 },
 {
  "name": "manual_download",
  "means": "Use Download installer in About",
  "inputs": {},
  "answers": {
   "opened_url": "URL opened in the browser"
  },
  "interface": "window"
 },
 {
  "name": "stored_credentials",
  "means": "Look in the OS credential store",
  "inputs": {},
  "answers": {
   "items": "ViewRight items present"
  },
  "interface": "internal"
 }
]
```

## Requirements

### VR-SET-001 Older settings are imported once

```json requirement
{
 "id": "VR-SET-001",
 "title": "Older settings are imported once",
 "state": "current",
 "statement": "On the first launch without settings-v2.json the app copies the older settings.json top-level keys into it once and never writes or deletes the older file.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 170,
   "kind": "decision",
   "says": "approved migration to settings-v2.json"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "values carry over",
   "given": {
    "state": {
     "older_settings_document": {
      "themeId": "suite-dark",
      "restoreSession": false
     },
     "settings_v2": "absent"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "settings_v2",
     "op": "contains",
     "value": "\"themeId\":\"suite-dark\""
    },
    {
     "step": "a",
     "observe": "settings_v2",
     "op": "contains",
     "value": "\"restoreSession\":false"
    }
   ]
  },
  {
   "id": "N1",
   "title": "an existing new document is not overwritten",
   "given": {
    "state": {
     "older_settings_document": {
      "themeId": "suite-dark"
     },
     "settings_v2_document": {
      "themeId": "suite-light"
     }
    }
   },
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "settings_v2",
     "op": "contains",
     "value": "suite-light"
    },
    {
     "step": "a",
     "observe": "settings_v2",
     "op": "not_contains",
     "value": "suite-dark"
    }
   ]
  },
  {
   "id": "B1",
   "title": "a corrupt older file starts on defaults and is kept",
   "given": {
    "files": [
     {
      "name": "settings.json",
      "text": "{not json"
     }
    ]
   },
   "when": [
    {
     "as": "a",
     "action": "start_app",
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
     "observe": "settings",
     "op": "contains",
     "value": "\"diagnostics\":true"
    },
    {
     "step": "a",
     "observe": "file:settings.json",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-SET-002 Unreadable older settings are not hidden

```json requirement
{
 "id": "VR-SET-002",
 "title": "Unreadable older settings are not hidden",
 "state": "current",
 "statement": "If the older settings file cannot be read (lock or I/O error), settings are read-only for that session, no new document is created, and the next launch retries.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 172,
   "kind": "decision",
   "says": "read-only session"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "locked older file",
   "given": {
    "files": [
     {
      "name": "settings.json",
      "text": "{}"
     }
    ],
    "state": {
     "settings.json": "locked against reading"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    },
    {
     "as": "p",
     "action": "settings_patch",
     "inputs": {
      "changes": {
       "wordWrap": false
      },
      "command": "patch"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "read_only",
     "op": "is",
     "value": true
    },
    {
     "step": "p",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "p",
     "observe": "exists:settings-v2.json",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P1",
   "title": "next launch imports",
   "given": {
    "state": {
     "older_settings_document": {
      "themeId": "suite-dark"
     },
     "lock": "held only during the first launch"
    }
   },
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    },
    {
     "as": "b",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "settings_v2",
     "op": "contains",
     "value": "suite-dark"
    }
   ]
  }
 ]
}
```

### VR-SET-003 Defaults

```json requirement
{
 "id": "VR-SET-003",
 "title": "Defaults",
 "state": "current",
 "statement": "With nothing stored, diagnostics is on, automatic update checks are off and session restore is on.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 70,
   "kind": "contract",
   "says": "diagnostics on, autoCheck off"
  },
  {
   "path": "PRODUCT.md",
   "line": 132,
   "kind": "doc",
   "says": "restoreSession true"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "fresh data",
   "given": {},
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "settings",
     "op": "contains",
     "value": "\"diagnostics\":true"
    },
    {
     "step": "a",
     "observe": "settings",
     "op": "contains",
     "value": "\"autoCheckUpdates\":false"
    },
    {
     "step": "a",
     "observe": "settings",
     "op": "contains",
     "value": "\"restoreSession\":true"
    }
   ]
  }
 ]
}
```

### VR-SET-004 Writes are compare-and-swap

```json requirement
{
 "id": "VR-SET-004",
 "title": "Writes are compare-and-swap",
 "state": "current",
 "statement": "A settings save with a stale revision is refused and writes nothing; saved values survive a restart.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 97,
   "kind": "contract",
   "says": "owner's compare-and-swap"
  },
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 138,
   "kind": "contract",
   "says": "persist; stale write refused"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "value persists",
   "given": {},
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    },
    {
     "as": "p",
     "action": "settings_patch",
     "inputs": {
      "changes": {
       "wordWrap": false
      },
      "expected_revision": 0,
      "command": "patch"
     }
    },
    {
     "as": "b",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "settings",
     "op": "contains",
     "value": "\"wordWrap\":false"
    }
   ]
  },
  {
   "id": "N1",
   "title": "stale revision refused",
   "given": {},
   "when": [
    {
     "as": "p",
     "action": "settings_patch",
     "inputs": {
      "changes": {
       "themeId": "suite-dark"
      },
      "expected_revision": 0,
      "command": "patch"
     }
    },
    {
     "as": "q",
     "action": "settings_patch",
     "inputs": {
      "changes": {
       "themeId": "suite-light"
      },
      "expected_revision": 0,
      "command": "patch"
     }
    },
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "q",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "a",
     "observe": "settings",
     "op": "contains",
     "value": "suite-dark"
    }
   ]
  }
 ]
}
```

### VR-SET-005 Only the main window manages settings

```json requirement
{
 "id": "VR-SET-005",
 "title": "Only the main window manages settings",
 "state": "current",
 "statement": "Only the main window may read, change or subscribe to settings; reset and describe are refused, the renderer may write only known setting keys, and the explorer-record command refuses the settings key.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 100,
   "kind": "contract",
   "says": "main window only"
  },
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 170,
   "kind": "decision",
   "says": "only get, patch, subscribe; record command refuses old key"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "print preview refused",
   "given": {},
   "when": [
    {
     "as": "p",
     "action": "settings_patch",
     "inputs": {
      "changes": {
       "wordWrap": false
      },
      "window": "print_preview",
      "command": "patch"
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N2",
   "title": "reset refused",
   "given": {},
   "when": [
    {
     "as": "p",
     "action": "settings_patch",
     "inputs": {
      "command": "reset",
      "window": "main"
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N3",
   "title": "unknown key refused",
   "given": {},
   "when": [
    {
     "as": "p",
     "action": "settings_patch",
     "inputs": {
      "changes": {
       "notASetting": 1
      },
      "command": "patch"
     }
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  },
  {
   "id": "N4",
   "title": "old settings key refused on the record command",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "settings_record_get",
     "inputs": {
      "key": "vr.settings.v1"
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
  },
  {
   "id": "P1",
   "title": "explorer record key accepted",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "settings_record_get",
     "inputs": {
      "key": "vr.explorer.v1"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  },
  {
   "id": "B1",
   "title": "an unknown imported key is kept after another save",
   "given": {
    "state": {
     "older_settings_document": {
      "futureKey": 7
     }
    }
   },
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    },
    {
     "as": "p",
     "action": "settings_patch",
     "inputs": {
      "changes": {
       "wordWrap": false
      },
      "command": "patch"
     }
    },
    {
     "as": "b",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "settings_v2",
     "op": "contains",
     "value": "futureKey"
    }
   ]
  }
 ]
}
```

### VR-SET-006 Diagnostics off holds from the first event

```json requirement
{
 "id": "VR-SET-006",
 "title": "Diagnostics off holds from the first event",
 "state": "current",
 "statement": "After diagnostics is turned off, no native event is written on the next launch, including the earliest startup events.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 138,
   "kind": "contract",
   "says": "off survives relaunch before first native event"
  },
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 172,
   "kind": "decision",
   "says": "early read uses the new document"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "off",
   "given": {},
   "when": [
    {
     "as": "p",
     "action": "settings_patch",
     "inputs": {
      "changes": {
       "diagnostics": false
      },
      "command": "patch"
     }
    },
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "first_event_logged",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N1",
   "title": "on by default logs",
   "given": {},
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "first_event_logged",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "off only in the older file applies on the importing launch",
   "given": {
    "state": {
     "older_settings_document": {
      "diagnostics": false
     }
    }
   },
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "first_event_logged",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-SET-007 Settings sections

```json requirement
{
 "id": "VR-SET-007",
 "title": "Settings sections",
 "state": "current",
 "statement": "Settings offers About, File associations, Diagnostics, Theme, Typography, Editor and Privacy, with update controls inside About and no licence section.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 71,
   "kind": "contract",
   "says": "section list"
  },
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 3,
   "kind": "decision",
   "says": "licence rules retired"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "sections",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "open_settings",
     "inputs": {
      "section": "About"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "sections",
     "op": "contains",
     "value": "Privacy"
    },
    {
     "step": "s",
     "observe": "text",
     "op": "contains",
     "value": "Automatic update checks"
    }
   ]
  },
  {
   "id": "N1",
   "title": "no licence key field",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "open_settings",
     "inputs": {
      "section": "About"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "text",
     "op": "not_contains",
     "value": "license key"
    },
    {
     "step": "s",
     "observe": "sections",
     "op": "not_contains",
     "value": "License"
    }
   ]
  }
 ]
}
```

### VR-LEGAL-001 Terms gate before the workspace

```json requirement
{
 "id": "VR-LEGAL-001",
 "title": "Terms gate before the workspace",
 "state": "current",
 "statement": "A fresh install shows a gate asking to read the privacy notice before the workspace, and stores the acceptance with native UTC time in legal-receipt.json.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 13,
   "kind": "doc",
   "says": "only privacy notice"
  },
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 166,
   "kind": "decision",
   "says": "native receipt, native time"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "fresh data shows the gate",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "gate_shown",
     "op": "is",
     "value": true
    },
    {
     "step": "s",
     "observe": "documents",
     "op": "contains",
     "value": "ViewRight Privacy Notice"
    },
    {
     "step": "s",
     "observe": "exists:legal-receipt.json",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P2",
   "title": "accepted gate stays away",
   "given": {},
   "when": [
    {
     "as": "a",
     "action": "legal_accept",
     "inputs": {
      "version": "viewright-2026-12-25-v4"
     }
    },
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "gate_shown",
     "op": "is",
     "value": false
    },
    {
     "step": "s",
     "observe": "receipt_version",
     "op": "is",
     "value": "viewright-2026-12-25-v4"
    },
    {
     "step": "s",
     "observe": "exists:legal-receipt.json",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "the page's clock is ignored",
   "given": {},
   "when": [
    {
     "as": "a",
     "action": "legal_accept",
     "inputs": {
      "version": "viewright-2026-12-25-v4",
      "renderer_time": "1999-01-01T00:00:00Z"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "receipt_time",
     "op": "not_contains",
     "value": "1999"
    }
   ]
  },
  {
   "id": "N2",
   "title": "a declaration of other terms is refused",
   "given": {},
   "when": [
    {
     "as": "a",
     "action": "legal_accept",
     "inputs": {
      "version": "viewright-2026-07-17-v3"
     }
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "a",
     "observe": "exists:legal-receipt.json",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-LEGAL-002 Changed terms ask again

```json requirement
{
 "id": "VR-LEGAL-002",
 "title": "Changed terms ask again",
 "state": "current",
 "statement": "Acceptance is current only for the shipped acceptance version and document hash; a change shows the gate again.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 103,
   "kind": "contract",
   "says": "re-gate on manifest change"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "old version receipt",
   "given": {
    "state": {
     "receipt": {
      "version": "viewright-2026-07-17-v3",
      "hash": "older",
      "accepted_at": "2026-08-01T00:00:00Z"
     }
    }
   },
   "when": [
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "gate_shown",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "same version, other hash",
   "given": {
    "state": {
     "receipt": {
      "version": "viewright-2026-12-25-v4",
      "hash": "0000000000000000000000000000000000000000000000000000000000000000",
      "accepted_at": "2026-12-26T00:00:00Z"
     }
    }
   },
   "when": [
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "gate_shown",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-LEGAL-003 Older acceptance is imported

```json requirement
{
 "id": "VR-LEGAL-003",
 "title": "Older acceptance is imported",
 "state": "current",
 "statement": "With no native receipt, the four older settings keys are imported once when version and hash match and the time is canonical UTC; the keys are never written or removed.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 168,
   "kind": "decision",
   "says": "one-time import rules"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "matching record imported",
   "given": {
    "state": {
     "older_settings_document": {
      "legalAcceptanceVersion": "viewright-2026-12-25-v4",
      "legalMaterialSha256": "<shipped material hash>",
      "legalAcceptedAt": "2026-12-26T10:00:00Z",
      "legalEligibilityBasis": "individual"
     }
    }
   },
   "when": [
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "gate_shown",
     "op": "is",
     "value": false
    },
    {
     "step": "s",
     "observe": "receipt_time",
     "op": "is",
     "value": "2026-12-26T10:00:00Z"
    }
   ]
  },
  {
   "id": "N1",
   "title": "old version re-prompts",
   "given": {
    "state": {
     "older_settings_document": {
      "legalAcceptanceVersion": "viewright-2026-07-17-v3",
      "legalMaterialSha256": "<shipped material hash>",
      "legalAcceptedAt": "2026-12-26T10:00:00Z",
      "legalEligibilityBasis": "individual"
     }
    }
   },
   "when": [
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "gate_shown",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N2",
   "title": "hash mismatch re-prompts",
   "given": {
    "state": {
     "older_settings_document": {
      "legalAcceptanceVersion": "viewright-2026-12-25-v4",
      "legalMaterialSha256": "0000000000000000000000000000000000000000000000000000000000000000",
      "legalAcceptedAt": "2026-12-26T10:00:00Z",
      "legalEligibilityBasis": "individual"
     }
    }
   },
   "when": [
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "gate_shown",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "non-canonical time re-prompts",
   "given": {
    "state": {
     "older_settings_document": {
      "legalAcceptanceVersion": "viewright-2026-12-25-v4",
      "legalMaterialSha256": "<shipped material hash>",
      "legalAcceptedAt": "26/12/2026 10:00",
      "legalEligibilityBasis": "individual"
     }
    }
   },
   "when": [
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "gate_shown",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-LEGAL-004 Receipt cannot be reset

```json requirement
{
 "id": "VR-LEGAL-004",
 "title": "Receipt cannot be reset",
 "state": "current",
 "statement": "The page can only read and create the receipt, from the main window.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 168,
   "kind": "decision",
   "says": "trust"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "reset refused",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "legal_receipt_call",
     "inputs": {
      "command": "reset",
      "window": "main"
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
   "title": "print preview refused",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "legal_receipt_call",
     "inputs": {
      "command": "create",
      "window": "print_preview"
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
   "title": "main may read",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "legal_receipt_call",
     "inputs": {
      "command": "read",
      "window": "main"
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
  }
 ]
}
```

### VR-LEGAL-005 About lists every legal document

```json requirement
{
 "id": "VR-LEGAL-005",
 "title": "About lists every legal document",
 "state": "current",
 "statement": "About lists every document in the legal manifest with its public address; the gate leaves out the third-party notices.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 103,
   "kind": "contract",
   "says": "C7"
  },
  {
   "path": "legal/legal-manifest.json",
   "line": 18,
   "kind": "doc",
   "says": "two documents"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "both links in About",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "open_settings",
     "inputs": {
      "section": "About"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "links",
     "op": "contains",
     "value": "https://viewright.cc/privacy/"
    },
    {
     "step": "s",
     "observe": "links",
     "op": "contains",
     "value": "https://viewright.cc/legal/third-party/"
    }
   ]
  },
  {
   "id": "N1",
   "title": "gate omits third-party notices",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "legal_status",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "documents",
     "op": "not_contains",
     "value": "ViewRight Third-Party Notices"
    }
   ]
  },
  {
   "id": "P2",
   "title": "licence name and contact shown",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "open_settings",
     "inputs": {
      "section": "About"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "text",
     "op": "contains",
     "value": "Apache License 2.0"
    },
    {
     "step": "s",
     "observe": "text",
     "op": "contains",
     "value": "hello@viewright.cc"
    }
   ]
  }
 ]
}
```

### VR-UPDATE-001 Updates come free from GitHub releases

```json requirement
{
 "id": "VR-UPDATE-001",
 "title": "Updates come free from GitHub releases",
 "state": "current",
 "statement": "Update checks read latest.json from the repository's latest GitHub release and send no key.",
 "sources": [
  {
   "path": "docs/UPDATE-TIER-ROUTING.md",
   "line": 7,
   "kind": "decision",
   "says": "GitHub releases, no server"
  },
  {
   "path": "docs/UPDATE-TIER-ROUTING.md",
   "line": 3,
   "kind": "decision",
   "says": "no key"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "newer release offered",
   "given": {
    "state": {
     "installed_version": "0.1.170",
     "feed_version": "9.9.9"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "status",
     "op": "is",
     "value": "available"
    },
    {
     "step": "c",
     "observe": "offered_version",
     "op": "is",
     "value": "9.9.9"
    },
    {
     "step": "c",
     "observe": "requested_urls",
     "op": "contains",
     "value": "https://github.com/Orthic-Labs/viewright/releases/latest/download/latest.json"
    },
    {
     "step": "c",
     "observe": "requested_urls",
     "op": "not_contains",
     "value": "api.orthiclabs.com"
    }
   ]
  },
  {
   "id": "N1",
   "title": "no key or device header",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "sent_headers",
     "op": "not_contains",
     "value": "Authorization"
    },
    {
     "step": "c",
     "observe": "sent_headers",
     "op": "not_contains",
     "value": "X-ViewRight-Device"
    }
   ]
  },
  {
   "id": "B1",
   "title": "same version is current",
   "given": {
    "state": {
     "installed_version": "0.1.170",
     "feed_version": "0.1.170"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "status",
     "op": "is",
     "value": "current"
    }
   ]
  },
  {
   "id": "B2",
   "title": "older feed version is not offered",
   "given": {
    "state": {
     "installed_version": "0.1.170",
     "feed_version": "0.1.169"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "status",
     "op": "is",
     "value": "current"
    }
   ]
  },
  {
   "id": "N2",
   "title": "unreachable feed fails visibly",
   "given": {
    "state": {
     "network": "offline"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "status",
     "op": "is",
     "value": "failed"
    },
    {
     "step": "c",
     "observe": "installed",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-UPDATE-002 Downloads are trusted by signature

```json requirement
{
 "id": "VR-UPDATE-002",
 "title": "Downloads are trusted by signature",
 "state": "current",
 "statement": "An update installs only if its signature matches the suite's updater key, wherever it was downloaded from.",
 "sources": [
  {
   "path": "docs/UPDATE-TIER-ROUTING.md",
   "line": 7,
   "kind": "decision",
   "says": "signature rule"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "wrong signature",
   "given": {
    "state": {
     "feed_version": "9.9.9",
     "signature": "made with another key"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    },
    {
     "as": "i",
     "action": "install_update",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "installed",
     "op": "is",
     "value": false
    },
    {
     "step": "i",
     "observe": "status",
     "op": "is",
     "value": "failed"
    }
   ]
  },
  {
   "id": "P1",
   "title": "good signature",
   "given": {
    "state": {
     "feed_version": "9.9.9",
     "signature": "suite key"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    },
    {
     "as": "i",
     "action": "install_update",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "installed",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-UPDATE-003 Installs wait for the user

```json requirement
{
 "id": "VR-UPDATE-003",
 "title": "Installs wait for the user",
 "state": "current",
 "statement": "Automatic checks are off by default, run once per run when on, announce an update and never install it.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 112,
   "kind": "decision",
   "says": "owner-chat resolution"
  },
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 88,
   "kind": "contract",
   "says": "once, toast"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "default makes no request",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "update_requests",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "P1",
   "title": "on: announced, not installed",
   "given": {
    "state": {
     "autoCheckUpdates": true,
     "feed_version": "9.9.9",
     "trigger": "automatic check at launch"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "toast",
     "op": "matches",
     "value": ".+"
    },
    {
     "step": "c",
     "observe": "installed",
     "op": "is",
     "value": false
    },
    {
     "step": "c",
     "observe": "download_requests",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "B1",
   "title": "on: one request per run",
   "given": {
    "state": {
     "autoCheckUpdates": true,
     "observed_for": "one run with repeated settings changes"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "update_requests",
     "op": "is",
     "value": 1
    }
   ]
  }
 ]
}
```

### VR-UPDATE-004 Old licence items are removed

```json requirement
{
 "id": "VR-UPDATE-004",
 "title": "Old licence items are removed",
 "state": "current",
 "statement": "On first start the app removes the licence key, device id and clock items that earlier builds put in the OS credential store.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 11,
   "kind": "doc",
   "says": "removed on first start"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 145,
   "kind": "doc",
   "says": "removed"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "items gone",
   "given": {
    "state": {
     "credential_items": [
      "cc.viewright.updates/activation",
      "cc.viewright.device/device-id",
      "cc.viewright.license-clock/highest-seen-unix"
     ]
    }
   },
   "when": [
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    },
    {
     "as": "c",
     "action": "stored_credentials",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "items",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "B1",
   "title": "none present starts normally",
   "given": {},
   "when": [
    {
     "as": "a",
     "action": "start_app",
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

### VR-UPDATE-005 Manual download

```json requirement
{
 "id": "VR-UPDATE-005",
 "title": "Manual download",
 "state": "current",
 "statement": "Manual download opens the newest GitHub release page.",
 "sources": [
  {
   "path": "docs/UPDATE-TIER-ROUTING.md",
   "line": 7,
   "kind": "decision",
   "says": "releases page"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "opens the page",
   "given": {},
   "when": [
    {
     "as": "m",
     "action": "manual_download",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "m",
     "observe": "opened_url",
     "op": "is",
     "value": "https://github.com/Orthic-Labs/viewright/releases/latest"
    }
   ]
  }
 ]
}
```

### VR-UPDATE-006 A failed install offers the manual download

```json requirement
{
 "id": "VR-UPDATE-006",
 "title": "A failed install offers the manual download",
 "state": "current",
 "statement": "When an install fails, the app shows the error, offers the manual download and records update:install-failed.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 114,
   "kind": "contract",
   "says": "stage manual URL, log"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "failure path",
   "given": {
    "state": {
     "feed_version": "9.9.9",
     "installer": "download returns HTTP 500"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    },
    {
     "as": "i",
     "action": "install_update",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "manual_download",
     "op": "contains",
     "value": "github.com/Orthic-Labs/viewright/releases"
    },
    {
     "step": "i",
     "observe": "logged",
     "op": "contains",
     "value": "update:install-failed"
    },
    {
     "step": "i",
     "observe": "installed",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-UPDATE-007 A failed relaunch is shown

```json requirement
{
 "id": "VR-UPDATE-007",
 "title": "A failed relaunch is shown",
 "state": "pending",
 "statement": "After a successful install, a failed relaunch is shown with a visible action.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 113,
   "kind": "contract",
   "says": "visible failure proposed (D3)"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "action offered",
   "given": {
    "state": {
     "feed_version": "9.9.9",
     "relaunch": "fails"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    },
    {
     "as": "i",
     "action": "install_update",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "installed",
     "op": "is",
     "value": true
    },
    {
     "step": "i",
     "observe": "action_offered",
     "op": "matches",
     "value": "(?i)restart|quit|relaunch"
    }
   ]
  }
 ]
}
```

### VR-UPDATE-008 Update keeps identity and data

```json requirement
{
 "id": "VR-UPDATE-008",
 "title": "Update keeps identity and data",
 "state": "pending",
 "statement": "An update replaces the app in place under the same id and signing identity and keeps the user's settings and files.",
 "sources": [
  {
   "path": "docs/contracts/settings-licensing-update.md",
   "line": 115,
   "kind": "contract",
   "says": "proposed"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "settings kept",
   "given": {
    "state": {
     "feed_version": "9.9.9",
     "saved_themeId": "suite-dark"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "check_updates",
     "inputs": {}
    },
    {
     "as": "i",
     "action": "install_update",
     "inputs": {}
    },
    {
     "as": "a",
     "action": "start_app",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "a",
     "observe": "settings",
     "op": "contains",
     "value": "suite-dark"
    }
   ]
  }
 ]
}
```
