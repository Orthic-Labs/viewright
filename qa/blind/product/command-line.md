# Command line

viewright-cli lets a terminal, right-ctl or another app describe a file or hand it to the app. Built 22 December 2026: contract, info and open.

## Actions

```json actions
[
 {
  "name": "cli",
  "means": "Run viewright-cli with arguments (exit codes 0 done, 1 state not reached, 2 refused or bad usage, 3 no result known)",
  "inputs": {
   "args": "argument list; {path} entries are files in the case folder"
  },
  "answers": {
   "exit_code": "process exit code",
   "stdout": "printed output",
   "app_started": "true when the app was launched by this call",
   "running_instances": "app processes afterwards",
   "tabs": "open tabs afterwards",
   "app": "contract field",
   "bundle_id": "contract field",
   "tools": "tool names",
   "path": "info field",
   "format": "info field",
   "size": "info field, bytes",
   "modified": "info field",
   "code": "error code",
   "accepted": "open answer"
  },
  "interface": "cli"
 },
 {
  "name": "installed_path",
  "means": "Look for viewright-cli on PATH",
  "inputs": {
   "step": "installed | uninstalled"
  },
  "answers": {
   "on_path": "true/false"
  },
  "interface": "cli"
 }
]
```

## Requirements

### VR-CLI-001 Contract listing

```json requirement
{
 "id": "VR-CLI-001",
 "title": "Contract listing",
 "state": "current",
 "statement": "`viewright-cli contract --json` prints the tool list (contract, info, open) for app app.viewright with the app closed and starts nothing.",
 "sources": [
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 5,
   "kind": "doc",
   "says": "built commands"
  },
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 72,
   "kind": "contract",
   "says": "manifest fields"
  },
  {
   "path": "README.md",
   "line": 31,
   "kind": "doc",
   "says": "three commands"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "manifest",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "cli",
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
     "observe": "exit_code",
     "op": "is",
     "value": 0
    },
    {
     "step": "c",
     "observe": "app",
     "op": "is",
     "value": "viewright"
    },
    {
     "step": "c",
     "observe": "bundle_id",
     "op": "is",
     "value": "app.viewright"
    },
    {
     "step": "c",
     "observe": "tools",
     "op": "contains",
     "value": "info"
    },
    {
     "step": "c",
     "observe": "tools",
     "op": "contains",
     "value": "open"
    },
    {
     "step": "c",
     "observe": "app_started",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N1",
   "title": "unbuilt tools are not listed",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "cli",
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
     "observe": "tools",
     "op": "not_contains",
     "value": "render"
    },
    {
     "step": "c",
     "observe": "tools",
     "op": "not_contains",
     "value": "convert"
    },
    {
     "step": "c",
     "observe": "tools",
     "op": "not_contains",
     "value": "ocr"
    },
    {
     "step": "c",
     "observe": "tools",
     "op": "not_contains",
     "value": "status"
    }
   ]
  },
  {
   "id": "B1",
   "title": "help exits 0",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "--help"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "exit_code",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "an unknown command",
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
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "delete",
       {
        "path": "a.txt"
       }
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-CLI-002 info describes a file with the app closed

```json requirement
{
 "id": "VR-CLI-002",
 "title": "info describes a file with the app closed",
 "state": "current",
 "statement": "`viewright-cli info <file>` returns the path, format, size and modified time without opening the app or returning content.",
 "sources": [
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 5,
   "kind": "doc",
   "says": "info fields"
  },
  {
   "path": "README.md",
   "line": 31,
   "kind": "doc",
   "says": "describes a file"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "markdown",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "# zebra!\n"
     }
    ]
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info",
       {
        "path": "a.md"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "exit_code",
     "op": "is",
     "value": 0
    },
    {
     "step": "c",
     "observe": "format",
     "op": "is",
     "value": "md"
    },
    {
     "step": "c",
     "observe": "size",
     "op": "is",
     "value": 9
    },
    {
     "step": "c",
     "observe": "path",
     "op": "matches",
     "value": "a\\.md$"
    },
    {
     "step": "c",
     "observe": "app_started",
     "op": "is",
     "value": false
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "not_contains",
     "value": "zebra"
    }
   ]
  },
  {
   "id": "P2",
   "title": "image group",
   "given": {
    "files": [
     {
      "name": "p.png",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info",
       {
        "path": "p.png"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "format",
     "op": "is",
     "value": "image"
    }
   ]
  },
  {
   "id": "B1",
   "title": "empty file",
   "given": {
    "files": [
     {
      "name": "e.txt",
      "text": ""
     }
    ]
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info",
       {
        "path": "e.txt"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "exit_code",
     "op": "is",
     "value": 0
    },
    {
     "step": "c",
     "observe": "size",
     "op": "is",
     "value": 0
    },
    {
     "step": "c",
     "observe": "format",
     "op": "is",
     "value": "txt"
    }
   ]
  },
  {
   "id": "B2",
   "title": "name with spaces and non-ASCII",
   "given": {
    "files": [
     {
      "name": "my café notes.md",
      "text": "x"
     }
    ]
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info",
       {
        "path": "my café notes.md"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "exit_code",
     "op": "is",
     "value": 0
    },
    {
     "step": "c",
     "observe": "path",
     "op": "contains",
     "value": "my café notes.md"
    }
   ]
  },
  {
   "id": "N1",
   "title": "missing file",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info",
       {
        "path": "gone.md"
       }
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "contains",
     "value": "does not exist"
    }
   ]
  },
  {
   "id": "N2",
   "title": "a folder",
   "given": {
    "folders": [
     "d"
    ]
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info",
       {
        "path": "d"
       }
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "contains",
     "value": "not a file"
    }
   ]
  },
  {
   "id": "N3",
   "title": "no file named",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info"
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "contains",
     "value": "name one file"
    }
   ]
  }
 ]
}
```

### VR-CLI-003 open hands a file to the app

```json requirement
{
 "id": "VR-CLI-003",
 "title": "open hands a file to the app",
 "state": "current",
 "statement": "`viewright-cli open <file>` hands one file to the app, starting it in the background when closed, and answers accepted without a second instance.",
 "sources": [
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 5,
   "kind": "doc",
   "says": "one file; accepted once the app took it"
  },
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 137,
   "kind": "contract",
   "says": "background start, adds tab, no second instance"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "app running",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ],
    "state": {
     "app": "running, terms accepted"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "open",
       {
        "path": "a.md"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "exit_code",
     "op": "is",
     "value": 0
    },
    {
     "step": "c",
     "observe": "accepted",
     "op": "is",
     "value": true
    },
    {
     "step": "c",
     "observe": "tabs",
     "op": "contains",
     "value": "a.md"
    },
    {
     "step": "c",
     "observe": "app_started",
     "op": "is",
     "value": false
    },
    {
     "step": "c",
     "observe": "running_instances",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "P2",
   "title": "app closed",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ],
    "state": {
     "app": "closed, terms accepted"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "open",
       {
        "path": "a.md"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "accepted",
     "op": "is",
     "value": true
    },
    {
     "step": "c",
     "observe": "app_started",
     "op": "is",
     "value": true
    },
    {
     "step": "c",
     "observe": "tabs",
     "op": "contains",
     "value": "a.md"
    }
   ]
  },
  {
   "id": "N1",
   "title": "missing file",
   "given": {
    "state": {
     "app": "running, terms accepted"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "open",
       {
        "path": "gone.md"
       }
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "a folder",
   "given": {
    "folders": [
     "d"
    ],
    "state": {
     "app": "running, terms accepted"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "open",
       {
        "path": "d"
       }
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "N3",
   "title": "a script type ViewRight does not open",
   "given": {
    "files": [
     {
      "name": "x.bat",
      "text": "echo"
     }
    ],
    "state": {
     "app": "running, terms accepted"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "open",
       {
        "path": "x.bat"
       }
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "contains",
     "value": "does not open this format"
    },
    {
     "step": "c",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "B1",
   "title": "two files",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     },
     {
      "name": "b.md",
      "text": "x"
     }
    ],
    "state": {
     "app": "running, terms accepted"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "open",
       {
        "path": "a.md"
       },
       {
        "path": "b.md"
       }
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "tabs",
     "op": "length",
     "value": 0
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "contains",
     "value": "name one file"
    }
   ]
  }
 ]
}
```

### VR-CLI-004 open is locked until the terms are accepted

```json requirement
{
 "id": "VR-CLI-004",
 "title": "open is locked until the terms are accepted",
 "state": "current",
 "statement": "While the legal gate is unanswered, `open` is refused with code locked, exit 2, and opens nothing.",
 "sources": [
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 75,
   "kind": "decision",
   "says": "locked exit 2"
  },
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 135,
   "kind": "contract",
   "says": "opens after acceptance"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "not accepted",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ],
    "state": {
     "app": "fresh data, gate showing"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "open",
       {
        "path": "a.md"
       }
      ]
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
     "observe": "exit_code",
     "op": "is",
     "value": 2
    },
    {
     "step": "c",
     "observe": "code",
     "op": "is",
     "value": "locked"
    },
    {
     "step": "c",
     "observe": "tabs",
     "op": "length",
     "value": 0
    }
   ]
  },
  {
   "id": "P1",
   "title": "after acceptance",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ],
    "state": {
     "app": "terms accepted"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "open",
       {
        "path": "a.md"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "accepted",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "info is not locked",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "x"
     }
    ],
    "state": {
     "app": "fresh data, gate showing"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info",
       {
        "path": "a.md"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "exit_code",
     "op": "is",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-CLI-005 Installers put the command on PATH

```json requirement
{
 "id": "VR-CLI-005",
 "title": "Installers put the command on PATH",
 "state": "current",
 "statement": "The Windows installer adds viewright-cli to the user PATH and removes it on uninstall; the Homebrew cask links it.",
 "sources": [
  {
   "path": "README.md",
   "line": 62,
   "kind": "doc",
   "says": "Windows PATH"
  },
  {
   "path": "README.md",
   "line": 60,
   "kind": "doc",
   "says": "brew"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "installed",
   "given": {},
   "when": [
    {
     "as": "c",
     "action": "installed_path",
     "inputs": {
      "step": "installed"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "on_path",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "Windows uninstall removes it",
   "given": {
    "state": {
     "os": "windows"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "installed_path",
     "inputs": {
      "step": "uninstalled"
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "on_path",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-CLI-006 More headless tools

```json requirement
{
 "id": "VR-CLI-006",
 "title": "More headless tools",
 "state": "pending",
 "statement": "The command line later offers status, render, convert and ocr.",
 "sources": [
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 86,
   "kind": "contract",
   "says": "proposed tools"
  },
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 5,
   "kind": "doc",
   "says": "not built"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "status while running",
   "given": {
    "state": {
     "app": "running, terms accepted"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "status"
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "exit_code",
     "op": "is",
     "value": 0
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "not_contains",
     "value": "token"
    }
   ]
  }
 ]
}
```

### VR-CLI-007 Richer info

```json requirement
{
 "id": "VR-CLI-007",
 "title": "Richer info",
 "state": "pending",
 "statement": "`info` also reports text encoding, fingerprint, and for PDFs page count and encryption.",
 "sources": [
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 85,
   "kind": "contract",
   "says": "proposed fields"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "encoding reported, content not",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "zebra é"
     }
    ]
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
     "inputs": {
      "args": [
       "info",
       {
        "path": "a.txt"
       }
      ]
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "stdout",
     "op": "matches",
     "value": "(?i)utf-?8"
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "not_contains",
     "value": "zebra"
    }
   ]
  }
 ]
}
```

### VR-CLI-008 Installed-app registry entry

```json requirement
{
 "id": "VR-CLI-008",
 "title": "Installed-app registry entry",
 "state": "pending",
 "statement": "The installer and each launch write a viewright.json registry entry with the app and CLI paths and version, so right-ctl lists ViewRight.",
 "sources": [
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 74,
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
   "title": "entry after launch",
   "given": {
    "state": {
     "installed_and_launched_once": true,
     "case_folder": "suite folder"
    }
   },
   "when": [
    {
     "as": "c",
     "action": "cli",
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
     "observe": "exists:shared/apps/viewright.json",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-CLI-009 info on unsupported or very large files

```json requirement
{
 "id": "VR-CLI-009",
 "title": "info on unsupported or very large files",
 "state": "unknown",
 "statement": "`info` answers for a file of a format ViewRight does not open, and for a file over the open size limits.",
 "sources": [
  {
   "path": "src-tauri/cli/src/files.rs",
   "line": 24,
   "kind": "code",
   "says": "wording exists, command behaviour is in a shared crate"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Should `info` refuse an unsupported or over-limit file, or describe it?",
 "cases": []
}
```

### VR-CLI-010 Who may call the open service

```json requirement
{
 "id": "VR-CLI-010",
 "title": "Who may call the open service",
 "state": "unknown",
 "statement": "The app's local open service answers only right-ctl and viewright-cli and returns no file content or path.",
 "sources": [
  {
   "path": "src-tauri/src/document_host.rs",
   "line": 20,
   "kind": "code",
   "says": "caller list"
  },
  {
   "path": "docs/contracts/cli-contract.md",
   "line": 19,
   "kind": "contract",
   "says": "engines must not refuse other callers"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Is limiting the local open service to right-ctl and viewright-cli a requirement, given the engine rule that engines must not refuse other callers?",
 "cases": []
}
```
