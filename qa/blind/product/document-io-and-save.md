# Document open, save and recovery

Open a supported file without damaging it, keep typed text until it is on disk, and write only what the user meant, atomically, and only over the file that was read. Markdown asset saving is covered by the Markdown subsystem; the command line surface by the command-line subsystem.

Note: the newer image decoder code allows 256 MiB source files for some viewing paths. The contract limit (50 MiB to open) is kept; the decoder bound is asked about under VR-IMAGE.


## Actions

```json actions
[
 {
  "name": "open_document",
  "means": "Open a file in the app",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "content": "decoded text",
   "encoding": "encoding name",
   "lossy": "bool",
   "format": "format id",
   "source_sha256": "digest read",
   "notice_shown": "lossy notice visible"
  },
  "interface": "window"
 },
 {
  "name": "save_text",
  "means": "Save edited text in place",
  "inputs": {
   "path": "file",
   "content": "text",
   "encoding": "from open",
   "expected_sha256": "from open"
  },
  "answers": {
   "encoding": "written",
   "source_sha256": "written"
  },
  "interface": "internal"
 },
 {
  "name": "save_generated_text",
  "means": "Save repeated-fill text",
  "inputs": {
   "path": "file",
   "fill": "character",
   "bytes": "length",
   "expected_sha256": "from open"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "save_binary",
  "means": "Save image or Word bytes in place",
  "inputs": {
   "path": "file",
   "base64": "bytes",
   "expected_sha256": "from open"
  },
  "answers": {
   "source_sha256": "written"
  },
  "interface": "internal"
 },
 {
  "name": "save_generated_binary",
  "means": "Save repeated-fill bytes",
  "inputs": {
   "path": "file",
   "fill": "byte",
   "bytes": "length"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "save_text_and_kill",
  "means": "Save and kill the process mid-write",
  "inputs": {
   "path": "file",
   "content": "text"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "read_bytes",
  "means": "Read the file bytes",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "base64": "bytes"
  },
  "interface": "internal"
 },
 {
  "name": "file_size",
  "means": "Size on disk",
  "inputs": {
   "path": "file"
  },
  "answers": {
   "bytes": "size"
  },
  "interface": "internal"
 },
 {
  "name": "list_folder",
  "means": "List a folder",
  "inputs": {
   "path": "folder"
  },
  "answers": {
   "names": "file names joined"
  },
  "interface": "internal"
 },
 {
  "name": "change_on_disk",
  "means": "Another program rewrites the file",
  "inputs": {
   "path": "file",
   "text": "new text"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "delete_on_disk",
  "means": "Another program deletes the file",
  "inputs": {
   "path": "file"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "rename_on_disk",
  "means": "Another program renames the file",
  "inputs": {
   "path": "file",
   "to": "new path"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "set_read_only",
  "means": "Make the file unwritable",
  "inputs": {
   "path": "file"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "type_text",
  "means": "Type at the start of the document",
  "inputs": {
   "path": "document",
   "text": "typed"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "press_save",
  "means": "Press Save",
  "inputs": {
   "path": "document"
  },
  "answers": {
   "prompted": "bool",
   "dialog_offers": "button labels",
   "dirty": "bool"
  },
  "interface": "window"
 },
 {
  "name": "start_save",
  "means": "Press Save while the write is held",
  "inputs": {
   "path": "document"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "finish_save",
  "means": "Let the held write finish",
  "inputs": {
   "path": "document"
  },
  "answers": {
   "dirty": "bool",
   "content": "buffer",
   "writes_in_flight_max": "count",
   "conflict_shown": "bool"
  },
  "interface": "internal"
 },
 {
  "name": "dismiss_dialog",
  "means": "Close the open question",
  "inputs": {},
  "answers": {
   "dirty": "bool"
  },
  "interface": "window"
 },
 {
  "name": "wait",
  "means": "Let time pass",
  "inputs": {
   "seconds": "idle time"
  },
  "answers": {
   "dirty": "bool",
   "save_dialog_shown": "bool",
   "block_edit_open": "bool"
  },
  "interface": "window"
 },
 {
  "name": "new_untitled",
  "means": "New untitled document",
  "inputs": {},
  "answers": {
   "path": "its name"
  },
  "interface": "window"
 },
 {
  "name": "open_block_edit",
  "means": "Start an HTML block edit",
  "inputs": {
   "path": "page",
   "text": "typed"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "follow_link",
  "means": "Follow a link in the page",
  "inputs": {
   "target": "page"
  },
  "answers": {
   "prompted": "bool"
  },
  "interface": "window"
 },
 {
  "name": "edit_source",
  "means": "Choose Edit source",
  "inputs": {
   "path": "page"
  },
  "answers": {
   "prompted": "bool"
  },
  "interface": "window"
 },
 {
  "name": "close_tab",
  "means": "Close a tab",
  "inputs": {
   "path": "document"
  },
  "answers": {
   "prompted": "bool"
  },
  "interface": "window"
 },
 {
  "name": "quit",
  "means": "Quit the app",
  "inputs": {},
  "answers": {
   "prompted": "bool"
  },
  "interface": "window"
 },
 {
  "name": "relaunch",
  "means": "Start the app again",
  "inputs": {},
  "answers": {
   "content": "buffer of the active tab",
   "dirty": "bool"
  },
  "interface": "window"
 },
 {
  "name": "relaunch_unless_prompted",
  "means": "Relaunch if quit went through",
  "inputs": {},
  "answers": {
   "edit_preserved_or_prompted": "bool"
  },
  "interface": "window"
 },
 {
  "name": "clear_webview_profile",
  "means": "Delete the web view profile",
  "inputs": {},
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "launch",
  "means": "Start the app",
  "inputs": {},
  "answers": {
   "quarantined_files": "list",
   "backup_files": "count"
  },
  "interface": "window"
 },
 {
  "name": "inspect_database",
  "means": "Inspect the database schema",
  "inputs": {},
  "answers": {
   "partial_schema": "bool"
  },
  "interface": "internal"
 },
 {
  "name": "list_recents",
  "means": "Recent files",
  "inputs": {},
  "answers": {
   "paths": "list"
  },
  "interface": "window"
 },
 {
  "name": "run_installer",
  "means": "Run the Windows installer over the app",
  "inputs": {
   "mode": "interactive or silent"
  },
  "answers": {
   "content": "restored buffer",
   "dirty": "bool",
   "rollback_copy_exists": "bool",
   "installed_version": "old or new",
   "app_running": "bool",
   "told_to_save_or_restored": "bool",
   "waited_seconds": "number"
  },
  "interface": "window"
 },
 {
  "name": "prepare_setup",
  "means": "Ask the running app to snapshot for setup",
  "inputs": {},
  "answers": {
   "snapshot_under_app_root": "bool",
   "snapshot_under_temp": "bool"
  },
  "interface": "cli"
 },
 {
  "name": "read_without_grant",
  "means": "Read a path the user never opened",
  "inputs": {
   "path": "file"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "add_pdf_annotation",
  "means": "Annotate a PDF without saving",
  "inputs": {
   "path": "pdf"
  },
  "answers": {},
  "interface": "window"
 },
 {
  "name": "run_cli",
  "means": "Run viewright-cli",
  "inputs": {
   "args": "arguments"
  },
  "answers": {
   "exit_code": "int",
   "stdout": "text"
  },
  "interface": "cli"
 }
]
```

## Current behaviour

### VR-SAVE-001 Text opens in its real encoding

```json requirement
{
 "id": "VR-SAVE-001",
 "title": "Text opens in its real encoding",
 "state": "current",
 "statement": "The app decodes a text file as UTF-16 (byte-order mark or NUL pattern), else UTF-8, else a detected legacy encoding, and reports the encoding.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 69,
   "kind": "contract",
   "says": "Encoding order; lossy only for undecodable bytes"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 68,
   "kind": "doc",
   "says": "UTF-16, strict UTF-8, then detector"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "UTF-8 file",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "héllo ☃\n"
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
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "o",
     "observe": "content",
     "op": "is",
     "value": "héllo ☃\n"
    },
    {
     "step": "o",
     "observe": "encoding",
     "op": "is",
     "value": "UTF-8"
    },
    {
     "step": "o",
     "observe": "lossy",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P2",
   "title": "UTF-16LE with byte-order mark",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "//5oAGUAbABsAG8ADQAKAA=="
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
     "observe": "content",
     "op": "is",
     "value": "hello\r\n"
    },
    {
     "step": "o",
     "observe": "encoding",
     "op": "contains",
     "value": "UTF-16LE"
    },
    {
     "step": "o",
     "observe": "lossy",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "P3",
   "title": "Windows-1252 file is detected, not read as broken UTF-8",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "TGUgY2Fm6SBlc3QgZmVybekg4CBj9HTpIGRlIGwn6WdsaXNlLCB0cuhzIHT0dCBjZSBtYXRpbi4K"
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
     "observe": "content",
     "op": "is",
     "value": "Le café est fermé à côté de l'église, très tôt ce matin.\n"
    },
    {
     "step": "o",
     "observe": "encoding",
     "op": "is",
     "value": "windows-1252"
    },
    {
     "step": "o",
     "observe": "lossy",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B1",
   "title": "Empty file opens empty",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": ""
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
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "o",
     "observe": "content",
     "op": "is",
     "value": ""
    },
    {
     "step": "o",
     "observe": "lossy",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-SAVE-002 Unedited save keeps the bytes

```json requirement
{
 "id": "VR-SAVE-002",
 "title": "Unedited save keeps the bytes",
 "state": "current",
 "statement": "The app leaves a text file byte for byte unchanged (encoding, byte-order mark, line endings) when it is opened and saved without an edit.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 88,
   "kind": "contract",
   "says": "Open and save without editing leaves bytes unchanged"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "UTF-8 with byte-order mark and CRLF",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "77u/YWxwaGENCmJldGENCg=="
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
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": {
       "from": "o.content"
      },
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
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
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P2",
   "title": "UTF-16LE",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "//5vAG4AZQANAAoAdAB3AG8ADQAKAA=="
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
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": {
       "from": "o.content"
      },
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P3",
   "title": "Windows-1252",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "TGUgY2Fm6SBlc3QgZmVybekg4CBj9HTpIGRlIGwn6WdsaXNlLCB0cuhzIHT0dCBjZSBtYXRpbi4K"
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
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": {
       "from": "o.content"
      },
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "B1",
   "title": "LF endings and no final newline",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "one\ntwo"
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
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": {
       "from": "o.content"
      },
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-SAVE-003 Edited save keeps the encoding, else upgrades to UTF-8

```json requirement
{
 "id": "VR-SAVE-003",
 "title": "Edited save keeps the encoding, else upgrades to UTF-8",
 "state": "current",
 "statement": "The app saves in the file's original encoding, or in UTF-8 when a character does not fit, and says which encoding it wrote.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 70,
   "kind": "contract",
   "says": "Original encoding, UTF-8 upgrade is reported"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Windows-1252 stays Windows-1252",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "TGUgY2Fm6SBlc3QgZmVybekg4CBj9HTpIGRlIGwn6WdsaXNlLCB0cuhzIHT0dCBjZSBtYXRpbi4K"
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
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "Le café est fermé à côté de l'église, très tôt ce soir.\n",
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    },
    {
     "as": "b",
     "action": "read_bytes",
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
     "observe": "encoding",
     "op": "is",
     "value": "windows-1252"
    },
    {
     "step": "b",
     "observe": "base64",
     "op": "is",
     "value": "TGUgY2Fm6SBlc3QgZmVybekg4CBj9HTpIGRlIGwn6WdsaXNlLCB0cuhzIHT0dCBjZSBzb2lyLgo="
    }
   ]
  },
  {
   "id": "P2",
   "title": "UTF-16LE keeps its byte-order mark",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "//5oAGUAbABsAG8ADQAKAA=="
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
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "hello world\r\n",
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    },
    {
     "as": "b",
     "action": "read_bytes",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "b",
     "observe": "base64",
     "op": "is",
     "value": "//5oAGUAbABsAG8AIAB3AG8AcgBsAGQADQAKAA=="
    }
   ]
  },
  {
   "id": "N1",
   "title": "Character outside the encoding upgrades and says so",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "TGUgY2Fm6SBlc3QgZmVybekg4CBj9HTpIGRlIGwn6WdsaXNlLCB0cuhzIHT0dCBjZSBtYXRpbi4K"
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
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "Le café est fermé à côté de l'église, très tôt ce matin.\n漢\n",
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    },
    {
     "as": "b",
     "action": "read_bytes",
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
     "observe": "encoding",
     "op": "is",
     "value": "UTF-8"
    },
    {
     "step": "b",
     "observe": "base64",
     "op": "is",
     "value": "TGUgY2Fmw6kgZXN0IGZlcm3DqSDDoCBjw7R0w6kgZGUgbCfDqWdsaXNlLCB0csOocyB0w7R0IGNlIG1hdGluLgrmvKIK"
    }
   ]
  }
 ]
}
```

### VR-SAVE-004 A file changed elsewhere is not overwritten

```json requirement
{
 "id": "VR-SAVE-004",
 "title": "A file changed elsewhere is not overwritten",
 "state": "current",
 "statement": "The app refuses an in-place save of a text, Word or image file that changed on disk since it was read, leaves the file as it is and asks the user; closing the question does not mean keep mine.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 61,
   "kind": "doc",
   "says": "Delivered: asks first; dismiss is not keep mine"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 90,
   "kind": "contract",
   "says": "Every save checks the file is the one read"
  },
  {
   "path": "src-tauri/document-workspace/CHANGELOG.md",
   "line": 44,
   "kind": "doc",
   "says": "Binary saves carry the source digest and end in write_conflict"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Text changed outside",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "x",
     "action": "change_on_disk",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "theirs\n"
     }
    },
    {
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "mine\n",
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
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
     "op": "contains",
     "value": "write conflict"
    },
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "is",
     "value": "theirs\n"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Image changed outside",
   "given": {
    "files": [
     {
      "name": "a.svg",
      "text": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1\" height=\"1\"/>"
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
    },
    {
     "as": "x",
     "action": "change_on_disk",
     "inputs": {
      "path": {
       "path": "a.svg"
      },
      "text": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"2\" height=\"2\"/>"
     }
    },
    {
     "as": "s",
     "action": "save_binary",
     "inputs": {
      "path": {
       "path": "a.svg"
      },
      "base64": "PHN2Zy8+",
      "expected_sha256": {
       "from": "o.source_sha256"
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
     "op": "contains",
     "value": "write conflict"
    },
    {
     "step": "s",
     "observe": "file:a.svg",
     "op": "is",
     "value": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"2\" height=\"2\"/>"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Word file changed outside",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "text": "original"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.docx"
      }
     }
    },
    {
     "as": "x",
     "action": "change_on_disk",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "text": "other"
     }
    },
    {
     "as": "s",
     "action": "save_binary",
     "inputs": {
      "path": {
       "path": "a.docx"
      },
      "base64": "bWluZQ==",
      "expected_sha256": {
       "from": "o.source_sha256"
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
     "observe": "file:a.docx",
     "op": "is",
     "value": "other"
    }
   ]
  },
  {
   "id": "N4",
   "title": "Dismissing the question writes nothing",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "mine"
     }
    },
    {
     "as": "x",
     "action": "change_on_disk",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "theirs\n"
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
    },
    {
     "as": "q",
     "action": "dismiss_dialog",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "q",
     "observe": "file:a.txt",
     "op": "is",
     "value": "theirs\n"
    },
    {
     "step": "q",
     "observe": "dirty",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P1",
   "title": "Unchanged file saves, then saves again with the new digest",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "one\n",
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    },
    {
     "as": "s2",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "two\n",
      "encoding": {
       "from": "s.encoding"
      },
      "expected_sha256": {
       "from": "s.source_sha256"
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
     "step": "s2",
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "s2",
     "observe": "file:a.txt",
     "op": "is",
     "value": "two\n"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Same size change is still a conflict",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "aaaa\n"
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
     "as": "x",
     "action": "change_on_disk",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "bbbb\n"
     }
    },
    {
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "cccc\n",
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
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
     "observe": "file:a.txt",
     "op": "is",
     "value": "bbbb\n"
    }
   ]
  }
 ]
}
```

### VR-SAVE-005 A moved or deleted file with edits offers Save as

```json requirement
{
 "id": "VR-SAVE-005",
 "title": "A moved or deleted file with edits offers Save as",
 "state": "current",
 "statement": "The app says a file with unsaved edits was moved or deleted and offers Save as instead of a reload choice.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 83,
   "kind": "doc",
   "says": "Says so and offers Save as"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Deleted while edited",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "mine "
     }
    },
    {
     "as": "x",
     "action": "delete_on_disk",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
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
     "observe": "dialog_offers",
     "op": "contains",
     "value": "Save as"
    },
    {
     "step": "s",
     "observe": "exists:a.txt",
     "op": "is",
     "value": false
    },
    {
     "step": "s",
     "observe": "dirty",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "Renamed while edited",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "mine "
     }
    },
    {
     "as": "x",
     "action": "rename_on_disk",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "to": {
       "path": "b.txt"
      }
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
     "observe": "dialog_offers",
     "op": "contains",
     "value": "Save as"
    },
    {
     "step": "s",
     "observe": "file:b.txt",
     "op": "is",
     "value": "base\n"
    }
   ]
  }
 ]
}
```

### VR-SAVE-006 Writes are atomic

```json requirement
{
 "id": "VR-SAVE-006",
 "title": "Writes are atomic",
 "state": "current",
 "statement": "The app replaces a saved file atomically, so a failed or interrupted save leaves either the old file or the complete new one.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 199,
   "kind": "doc",
   "says": "Temp file, fsync, rename; a crash cannot truncate"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 29,
   "kind": "doc",
   "says": "Backup-safe saves"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 73,
   "kind": "contract",
   "says": "Temp beside target, synced, replaced; failure leaves old file"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Successful save leaves only the file",
   "given": {
    "files": [
     {
      "name": "d/a.txt",
      "text": "old\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "d/a.txt"
      }
     }
    },
    {
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "d/a.txt"
      },
      "content": "new\n",
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    },
    {
     "as": "l",
     "action": "list_folder",
     "inputs": {
      "path": {
       "path": "d"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:d/a.txt",
     "op": "is",
     "value": "new\n"
    },
    {
     "step": "l",
     "observe": "names",
     "op": "not_contains",
     "value": ".tmp"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Process killed during a save",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "fill": "a",
      "bytes": 10485760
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
     "as": "s",
     "action": "save_text_and_kill",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": {
       "from": "o.content"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Write that fails keeps the old file",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "old\n"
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
     "as": "x",
     "action": "set_read_only",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "s",
     "action": "save_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "content": "new\n",
      "encoding": {
       "from": "o.encoding"
      },
      "expected_sha256": {
       "from": "o.source_sha256"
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
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-SAVE-007 Size limits on open

```json requirement
{
 "id": "VR-SAVE-007",
 "title": "Size limits on open",
 "state": "current",
 "statement": "The app opens text up to 20 MiB, images up to 50 MiB and Word files up to 150 MiB, and refuses larger ones with a message naming the limit.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 74,
   "kind": "contract",
   "says": "20 MB text, 150 MB DOCX and binary write, 50 MB image; refusal names the limit"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 92,
   "kind": "contract",
   "says": "20 MiB, 50 MiB, 150 MiB enforced natively and shown"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Text of exactly 20 MiB",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "fill": "a",
      "bytes": 20971520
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
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Text one byte over",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "fill": "a",
      "bytes": 20971521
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
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "o",
     "observe": "reason",
     "op": "contains",
     "value": "20"
    },
    {
     "step": "o",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "B2",
   "title": "Image of exactly 50 MiB",
   "given": {
    "files": [
     {
      "name": "a.png",
      "fill": "a",
      "bytes": 52428800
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
    }
   ]
  },
  {
   "id": "N2",
   "title": "Image one byte over",
   "given": {
    "files": [
     {
      "name": "a.png",
      "fill": "a",
      "bytes": 52428801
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
     "value": "refused"
    },
    {
     "step": "o",
     "observe": "reason",
     "op": "contains",
     "value": "50"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Word file one byte over",
   "given": {
    "files": [
     {
      "name": "a.docx",
      "fill": "a",
      "bytes": 157286401
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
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
     "op": "contains",
     "value": "150"
    }
   ]
  }
 ]
}
```

### VR-SAVE-008 Size limits on save

```json requirement
{
 "id": "VR-SAVE-008",
 "title": "Size limits on save",
 "state": "current",
 "statement": "The app refuses to write more than 20 MiB of text or 150 MiB of binary content, keeps the old file and says what the limit is.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 74,
   "kind": "contract",
   "says": "20 MB text, 150 MB DOCX and binary write, 50 MB image; refusal names the limit"
  },
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 92,
   "kind": "contract",
   "says": "20 MiB, 50 MiB, 150 MiB enforced natively and shown"
  },
  {
   "path": "CHANGELOG.md",
   "line": 75,
   "kind": "doc",
   "says": "Says the size and the limit"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Text grows past 20 MiB",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "old\n"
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
     "as": "s",
     "action": "save_generated_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "fill": "a",
      "bytes": 20971521,
      "expected_sha256": {
       "from": "o.source_sha256"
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
     "op": "contains",
     "value": "20"
    },
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "is",
     "value": "old\n"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Binary content over 150 MiB",
   "given": {
    "files": [
     {
      "name": "a.png",
      "text": "old"
     }
    ],
    "state": {
     "target_granted": true
    }
   },
   "when": [
    {
     "as": "s",
     "action": "save_generated_binary",
     "inputs": {
      "path": {
       "path": "a.png"
      },
      "fill": "a",
      "bytes": 157286401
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
     "value": "150"
    },
    {
     "step": "s",
     "observe": "file:a.png",
     "op": "is",
     "value": "old"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Text of exactly 20 MiB saves",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "old\n"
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
     "as": "s",
     "action": "save_generated_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "fill": "a",
      "bytes": 20971520,
      "expected_sha256": {
       "from": "o.source_sha256"
      }
     }
    },
    {
     "as": "f",
     "action": "file_size",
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
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "f",
     "observe": "bytes",
     "op": "is",
     "value": 20971520
    }
   ]
  }
 ]
}
```

### VR-SAVE-009 Binary content is refused as text

```json requirement
{
 "id": "VR-SAVE-009",
 "title": "Binary content is refused as text",
 "state": "current",
 "statement": "The app refuses to open a text-format file whose first 64 KB hold NUL or control bytes that are not UTF-16 text.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 57,
   "kind": "doc",
   "says": "NUL or control bytes in the first 64 KB are refused"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 68,
   "kind": "doc",
   "says": "Unsupported binaries are rejected"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "NUL bytes at odd and even positions",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "TVoAAAABAgMAAAAAYWJjTVoAAAABAgMAAAAAYWJjTVoAAAABAgMAAAAAYWJjTVoAAAABAgMAAAAAYWJjTVoAAAABAgMAAAAAYWJjTVoAAAABAgMAAAAAYWJjTVoAAAABAgMAAAAAYWJjTVoAAAABAgMAAAAAYWJj"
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
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "o",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Tabs and CRLF are ordinary text",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "a\tb\r\nc\r\n"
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
     "observe": "outcome",
     "op": "is",
     "value": "accepted"
    },
    {
     "step": "o",
     "observe": "content",
     "op": "is",
     "value": "a\tb\r\nc\r\n"
    }
   ]
  }
 ]
}
```

### VR-SAVE-010 Format comes from the name

```json requirement
{
 "id": "VR-SAVE-010",
 "title": "Format comes from the name",
 "state": "current",
 "statement": "The app takes a file's format from its extension, and treats a name with no extension or a dotfile as plain text.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 56,
   "kind": "doc",
   "says": "Table by extension; extensionless and dotfile are txt"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "No extension",
   "given": {
    "files": [
     {
      "name": "Makefile",
      "text": "all:\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "Makefile"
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
     "value": "txt"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Dotfile",
   "given": {
    "files": [
     {
      "name": ".gitignore",
      "text": "target\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": ".gitignore"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "format",
     "op": "is",
     "value": "txt"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Upper-case extension",
   "given": {
    "files": [
     {
      "name": "A.MD",
      "text": "# t\n"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "A.MD"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "o",
     "observe": "format",
     "op": "is",
     "value": "md"
    }
   ]
  }
 ]
}
```

### VR-SAVE-011 A lossy decode is shown

```json requirement
{
 "id": "VR-SAVE-011",
 "title": "A lossy decode is shown",
 "state": "current",
 "statement": "The app shows a notice when a file could not be decoded cleanly and replacement characters were substituted.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 88,
   "kind": "contract",
   "says": "Lossy decode is shown before an edit is saved"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 69,
   "kind": "contract",
   "says": "lossy is true only for undecodable bytes"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Unpaired surrogate in UTF-16",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "//5BAADYQgA="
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
     "observe": "lossy",
     "op": "is",
     "value": true
    },
    {
     "step": "o",
     "observe": "content",
     "op": "contains",
     "value": "�"
    },
    {
     "step": "o",
     "observe": "notice_shown",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "Clean file shows no notice",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "AB\n"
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
     "observe": "lossy",
     "op": "is",
     "value": false
    },
    {
     "step": "o",
     "observe": "notice_shown",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-SAVE-012 Autosave

```json requirement
{
 "id": "VR-SAVE-012",
 "title": "Autosave",
 "state": "current",
 "statement": "The app autosaves only when the user has turned it on, after 1 second idle, only file-backed documents, without committing an open block edit or overwriting a conflict.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 107,
   "kind": "doc",
   "says": "Opt-in, 1 s idle, file-backed only; untitled waits"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 77,
   "kind": "contract",
   "says": "Never commits a block draft, never overwrites a conflict"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "On: saved after idle",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
     }
    ],
    "state": {
     "autosave": true
    }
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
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
     "observe": "file:a.txt",
     "op": "is",
     "value": "xbase\n"
    },
    {
     "step": "w",
     "observe": "dirty",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N1",
   "title": "Default is off",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
     }
    ],
    "state": {
     "settings": "fresh install"
    }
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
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
     "observe": "file:a.txt",
     "op": "is",
     "value": "base\n"
    },
    {
     "step": "w",
     "observe": "dirty",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N2",
   "title": "File changed outside is not overwritten",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
     }
    ],
    "state": {
     "autosave": true
    }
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
     "as": "x",
     "action": "change_on_disk",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "theirs\n"
     }
    },
    {
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "mine"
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
     "observe": "file:a.txt",
     "op": "is",
     "value": "theirs\n"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Untitled note is not written to a file",
   "given": {
    "state": {
     "autosave": true
    }
   },
   "when": [
    {
     "as": "n",
     "action": "new_untitled",
     "inputs": {}
    },
    {
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "from": "n.path"
      },
      "text": "note"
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
     "observe": "save_dialog_shown",
     "op": "is",
     "value": false
    },
    {
     "step": "w",
     "observe": "dirty",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N4",
   "title": "Open block edit stays uncommitted",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<p>old</p>\n"
     }
    ],
    "state": {
     "autosave": true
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
     "as": "e",
     "action": "open_block_edit",
     "inputs": {
      "path": {
       "path": "a.html"
      },
      "text": "changed"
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
     "observe": "file:a.html",
     "op": "unchanged"
    },
    {
     "step": "w",
     "observe": "block_edit_open",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-SAVE-013 Save runs once at a time and later typing stays dirty

```json requirement
{
 "id": "VR-SAVE-013",
 "title": "Save runs once at a time and later typing stays dirty",
 "state": "current",
 "statement": "The app runs one save per file at a time and never marks clean the text typed while a write was in progress.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 78,
   "kind": "contract",
   "says": "One save per path; text typed during a write is never clean"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Typing during a slow write",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
     }
    ],
    "state": {
     "write_held": true
    }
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "one "
     }
    },
    {
     "as": "s",
     "action": "start_save",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "u",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "two "
     }
    },
    {
     "as": "d",
     "action": "finish_save",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "d",
     "observe": "file:a.txt",
     "op": "not_contains",
     "value": "two"
    },
    {
     "step": "d",
     "observe": "dirty",
     "op": "is",
     "value": true
    },
    {
     "step": "d",
     "observe": "content",
     "op": "contains",
     "value": "two"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Second save while one runs",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
     }
    ],
    "state": {
     "write_held": true
    }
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "one "
     }
    },
    {
     "as": "s",
     "action": "start_save",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "s2",
     "action": "start_save",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    },
    {
     "as": "d",
     "action": "finish_save",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "d",
     "observe": "writes_in_flight_max",
     "op": "is",
     "value": 1
    },
    {
     "step": "d",
     "observe": "conflict_shown",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-SAVE-014 Close and quit do not drop edits silently

```json requirement
{
 "id": "VR-SAVE-014",
 "title": "Close and quit do not drop edits silently",
 "state": "current",
 "statement": "The app asks before closing a dirty tab (text included) and before quitting with a dirty non-text document or open block edit; dirty text files are kept as drafts across quit.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 106,
   "kind": "doc",
   "says": "Close-tab prompt includes TXT"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 237,
   "kind": "doc",
   "says": "Quit guard"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 61,
   "kind": "doc",
   "says": "TXT not prompted at quit"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Closing a dirty text tab prompts",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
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
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "prompted",
     "op": "is",
     "value": true
    },
    {
     "step": "c",
     "observe": "file:a.txt",
     "op": "is",
     "value": "base\n"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Quit with a dirty Markdown file prompts",
   "given": {
    "files": [
     {
      "name": "a.md",
      "text": "base\n"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.md"
      },
      "text": "x"
     }
    },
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
    }
   ]
  },
  {
   "id": "N1",
   "title": "Clean tab closes without asking",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "c",
     "action": "close_tab",
     "inputs": {
      "path": {
       "path": "a.txt"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "c",
     "observe": "prompted",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B1",
   "title": "Dirty TXT at quit returns from its draft",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
     }
    },
    {
     "as": "q",
     "action": "quit",
     "inputs": {}
    },
    {
     "as": "r",
     "action": "relaunch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "q",
     "observe": "prompted",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "content",
     "op": "is",
     "value": "xbase\n"
    },
    {
     "step": "r",
     "observe": "dirty",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "file:a.txt",
     "op": "is",
     "value": "base\n"
    }
   ]
  }
 ]
}
```

### VR-SAVE-015 Drafts restore after relaunch

```json requirement
{
 "id": "VR-SAVE-015",
 "title": "Drafts restore after relaunch",
 "state": "current",
 "statement": "The app restores unsaved text, untitled notes included, as dirty after a relaunch, and applies a file draft only if the file still matches what the draft was based on.",
 "sources": [
  {
   "path": "README.md",
   "line": 29,
   "kind": "doc",
   "says": "Unsaved drafts come back"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 62,
   "kind": "doc",
   "says": "Draft applies only if base equals disk"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Untitled note returns",
   "given": {},
   "when": [
    {
     "as": "n",
     "action": "new_untitled",
     "inputs": {}
    },
    {
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "from": "n.path"
      },
      "text": "shopping"
     }
    },
    {
     "as": "w",
     "action": "wait",
     "inputs": {
      "seconds": 1
     }
    },
    {
     "as": "r",
     "action": "relaunch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "content",
     "op": "is",
     "value": "shopping"
    },
    {
     "step": "r",
     "observe": "dirty",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "Draft is not laid over a changed file",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "mine "
     }
    },
    {
     "as": "q",
     "action": "quit",
     "inputs": {}
    },
    {
     "as": "x",
     "action": "change_on_disk",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "theirs\n"
     }
    },
    {
     "as": "r",
     "action": "relaunch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "content",
     "op": "is",
     "value": "theirs\n"
    },
    {
     "step": "r",
     "observe": "file:a.txt",
     "op": "is",
     "value": "theirs\n"
    }
   ]
  }
 ]
}
```

### VR-SAVE-016 Database migration and corruption

```json requirement
{
 "id": "VR-SAVE-016",
 "title": "Database migration and corruption",
 "state": "current",
 "statement": "The app backs up its database before migrating, applies a migration completely or not at all, moves a corrupt database aside and rebuilds a persistent one, never a memory-only one.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 80,
   "kind": "contract",
   "says": "Backup before migration, quarantine, no memory fallback"
  },
  {
   "path": "CHANGELOG.md",
   "line": 137,
   "kind": "doc",
   "says": "Bad file moved aside, persistent database rebuilt"
  },
  {
   "path": "CHANGELOG.md",
   "line": 148,
   "kind": "doc",
   "says": "A failed migration leaves no partial schema"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Corrupt file is quarantined and new data persists",
   "given": {
    "files": [
     {
      "name": "appdata/viewright.db",
      "text": "this is not a database"
     },
     {
      "name": "a.txt",
      "text": "x"
     }
    ],
    "state": {
     "app_data_root": "appdata"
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
     "as": "r",
     "action": "relaunch",
     "inputs": {}
    },
    {
     "as": "h",
     "action": "list_recents",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "l",
     "observe": "quarantined_files",
     "op": "length",
     "value": 1
    },
    {
     "step": "h",
     "observe": "paths",
     "op": "contains",
     "value": "a.txt"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Older schema is backed up first",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "database": "valid database of an older schema with one recent entry"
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
     "observe": "backup_files",
     "op": "at_least",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "Interrupted migration leaves no partial schema",
   "given": {
    "state": {
     "app_data_root": "appdata",
     "database": "older schema",
     "migration_fails_partway": true
    }
   },
   "when": [
    {
     "as": "l",
     "action": "launch",
     "inputs": {}
    },
    {
     "as": "i",
     "action": "inspect_database",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "i",
     "observe": "partial_schema",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-SAVE-017 Windows setup keeps unsaved work

```json requirement
{
 "id": "VR-SAVE-017",
 "title": "Windows setup keeps unsaved work",
 "state": "current",
 "statement": "On Windows the installer has the running app snapshot dirty documents, then relaunches it with the same work restored as dirty; a failed or interrupted install restores the previous program.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 238,
   "kind": "doc",
   "says": "Dirty buffers held, app closes, reinstalls, restores; failure restores the old exe"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 83,
   "kind": "decision",
   "says": "Rollback copy is removed on success and restored on failure"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 64,
   "kind": "doc",
   "says": "Silent installs cancel"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Dirty text survives an upgrade",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
     }
    },
    {
     "as": "u",
     "action": "run_installer",
     "inputs": {
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "content",
     "op": "is",
     "value": "xbase\n"
    },
    {
     "step": "u",
     "observe": "dirty",
     "op": "is",
     "value": true
    },
    {
     "step": "u",
     "observe": "file:a.txt",
     "op": "is",
     "value": "base\n"
    },
    {
     "step": "u",
     "observe": "rollback_copy_exists",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N1",
   "title": "Failed install restores the old program and the work",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
     }
    ],
    "state": {
     "install_fails": true
    }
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
     }
    },
    {
     "as": "u",
     "action": "run_installer",
     "inputs": {
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "installed_version",
     "op": "is",
     "value": "old"
    },
    {
     "step": "u",
     "observe": "content",
     "op": "is",
     "value": "xbase\n"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Silent install over a running app cancels",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
     }
    ],
    "state": {
     "app_running": true
    }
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
     }
    },
    {
     "as": "u",
     "action": "run_installer",
     "inputs": {
      "mode": "silent"
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    },
    {
     "step": "u",
     "observe": "app_running",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-SAVE-018 The command line never writes a user document

```json requirement
{
 "id": "VR-SAVE-018",
 "title": "The command line never writes a user document",
 "state": "current",
 "statement": "The app's command line offers no command that saves or overwrites a user document.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 84,
   "kind": "contract",
   "says": "No CLI tool saves or overwrites in place"
  },
  {
   "path": "README.md",
   "line": 31,
   "kind": "doc",
   "says": "Commands are info, open and contract"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Contract lists no write-document command",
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
     "observe": "exit_code",
     "op": "is",
     "value": 0
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "not_contains",
     "value": "\"save\""
    },
    {
     "step": "c",
     "observe": "stdout",
     "op": "not_contains",
     "value": "\"convert\""
    }
   ]
  },
  {
   "id": "N1",
   "title": "save is not a command",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "keep"
     }
    ]
   },
   "when": [
    {
     "as": "c",
     "action": "run_cli",
     "inputs": {
      "args": [
       "save",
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
     "observe": "exit_code",
     "op": "is_not",
     "value": 0
    },
    {
     "step": "c",
     "observe": "file:a.txt",
     "op": "is",
     "value": "keep"
    }
   ]
  }
 ]
}
```

## Pending and target behaviour

### VR-SAVE-019 Saving a lossy file needs confirmation

```json requirement
{
 "id": "VR-SAVE-019",
 "title": "Saving a lossy file needs confirmation",
 "state": "pending",
 "statement": "The app saves or autosaves a lossy-decoded file only after an explicit confirmation that names the loss.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 71,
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
   "id": "N1",
   "title": "Autosave does not write replacement characters",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "//5BAADYQgA="
     }
    ],
    "state": {
     "autosave": true
    }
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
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
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Manual save asks first",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "base64": "//5BAADYQgA="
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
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
     "observe": "prompted",
     "op": "is",
     "value": true
    },
    {
     "step": "s",
     "observe": "file:a.txt",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

### VR-SAVE-020 A draft that cannot be stored keeps the document dirty

```json requirement
{
 "id": "VR-SAVE-020",
 "title": "A draft that cannot be stored keeps the document dirty",
 "state": "pending",
 "statement": "The app prompts at quit when a text or untitled draft could not be written, instead of losing the edit.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 75,
   "kind": "decision",
   "says": "Resolved: prompt on quit when the draft write failed"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 39,
   "kind": "contract",
   "says": "Untitled draft write has no storage-full guard"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Draft storage full, file-backed text",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "base\n"
     }
    ],
    "state": {
     "draft_storage_full": true
    }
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
     }
    },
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
    }
   ]
  },
  {
   "id": "N2",
   "title": "Draft storage full, untitled note",
   "given": {
    "state": {
     "draft_storage_full": true
    }
   },
   "when": [
    {
     "as": "n",
     "action": "new_untitled",
     "inputs": {}
    },
    {
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "from": "n.path"
      },
      "text": "note"
     }
    },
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
    }
   ]
  },
  {
   "id": "B1",
   "title": "10 MiB text edit survives quit",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "fill": "a",
      "bytes": 10485760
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "Z"
     }
    },
    {
     "as": "q",
     "action": "quit",
     "inputs": {}
    },
    {
     "as": "r",
     "action": "relaunch_unless_prompted",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "edit_preserved_or_prompted",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-SAVE-021 Drafts do not live in disposable storage

```json requirement
{
 "id": "VR-SAVE-021",
 "title": "Drafts do not live in disposable storage",
 "state": "pending",
 "statement": "The app keeps drafts where clearing the web view profile does not remove them.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 76,
   "kind": "contract",
   "says": "Proposed (D3, G2); move later"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Profile cleared between runs",
   "given": {},
   "when": [
    {
     "as": "n",
     "action": "new_untitled",
     "inputs": {}
    },
    {
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "from": "n.path"
      },
      "text": "keep me"
     }
    },
    {
     "as": "q",
     "action": "quit",
     "inputs": {}
    },
    {
     "as": "x",
     "action": "clear_webview_profile",
     "inputs": {}
    },
    {
     "as": "r",
     "action": "relaunch",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "content",
     "op": "is",
     "value": "keep me"
    }
   ]
  }
 ]
}
```

### VR-SAVE-022 Block edits are not dropped by navigation

```json requirement
{
 "id": "VR-SAVE-022",
 "title": "Block edits are not dropped by navigation",
 "state": "pending",
 "statement": "The app never discards an HTML block edit on a page change or Edit source without the user choosing Done, Discard or Stay.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 79,
   "kind": "contract",
   "says": "Proposed to close #365, #366"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Following a link to another page",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<p>old</p><a href=\"b.html\">b</a>"
     },
     {
      "name": "b.html",
      "text": "<p>b</p>"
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
     "as": "e",
     "action": "open_block_edit",
     "inputs": {
      "path": {
       "path": "a.html"
      },
      "text": "changed"
     }
    },
    {
     "as": "g",
     "action": "follow_link",
     "inputs": {
      "target": {
       "path": "b.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "prompted",
     "op": "is",
     "value": true
    },
    {
     "step": "g",
     "observe": "file:a.html",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Choosing Edit source",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<p>old</p>"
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
     "as": "e",
     "action": "open_block_edit",
     "inputs": {
      "path": {
       "path": "a.html"
      },
      "text": "changed"
     }
    },
    {
     "as": "g",
     "action": "edit_source",
     "inputs": {
      "path": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "prompted",
     "op": "is",
     "value": true
    }
   ]
  }
 ]
}
```

### VR-SAVE-023 Recovery snapshot is private and does not widen access

```json requirement
{
 "id": "VR-SAVE-023",
 "title": "Recovery snapshot is private and does not widen access",
 "state": "pending",
 "statement": "The app keeps the setup recovery snapshot in the per-user app folder, writes it atomically, and on load grants only paths that are recent or in the current session.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 81,
   "kind": "contract",
   "says": "Per-user root; grants only known paths"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 41,
   "kind": "doc",
   "says": "Known defect: temp folder and grants every listed path"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Forged snapshot names a file never opened",
   "given": {
    "files": [
     {
      "name": "secret.txt",
      "text": "s"
     }
    ],
    "state": {
     "recovery_snapshot_lists": "secret.txt",
     "recents": "empty"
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
     "action": "read_without_grant",
     "inputs": {
      "path": {
       "path": "secret.txt"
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
   "id": "P1",
   "title": "Snapshot location",
   "given": {
    "files": [
     {
      "name": "a.txt",
      "text": "b"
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
     "as": "t",
     "action": "type_text",
     "inputs": {
      "path": {
       "path": "a.txt"
      },
      "text": "x"
     }
    },
    {
     "as": "p",
     "action": "prepare_setup",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "p",
     "observe": "snapshot_under_app_root",
     "op": "is",
     "value": true
    },
    {
     "step": "p",
     "observe": "snapshot_under_temp",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```

### VR-SAVE-024 A dirty PDF does not stall setup

```json requirement
{
 "id": "VR-SAVE-024",
 "title": "A dirty PDF does not stall setup",
 "state": "pending",
 "statement": "The app either snapshots a dirty PDF or tells the user to save it before the installer waits.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 81,
   "kind": "contract",
   "says": "Proposed for the PDF part"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 50,
   "kind": "doc",
   "says": "Installer times out after about 60 s"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Upgrade with an unsaved PDF edit",
   "given": {
    "state": {
     "pdf": "a.pdf is a one-page PDF"
    }
   },
   "when": [
    {
     "as": "o",
     "action": "open_document",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    },
    {
     "as": "m",
     "action": "add_pdf_annotation",
     "inputs": {
      "path": {
       "path": "a.pdf"
      }
     }
    },
    {
     "as": "u",
     "action": "run_installer",
     "inputs": {
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "u",
     "observe": "told_to_save_or_restored",
     "op": "is",
     "value": true
    },
    {
     "step": "u",
     "observe": "waited_seconds",
     "op": "at_most",
     "value": 10
    }
   ]
  }
 ]
}
```

## Disputed

### VR-SAVE-025 Backup copy beside a saved file

```json requirement
{
 "id": "VR-SAVE-025",
 "title": "Backup copy beside a saved file",
 "state": "disputed",
 "statement": "The app may or may not keep a .bak copy when it saves.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 199,
   "kind": "doc",
   "says": "Keeps a .bak; marked not rechecked in code"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 51,
   "kind": "doc",
   "says": "write_binary_with_backup is gone"
  },
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 73,
   "kind": "contract",
   "says": "Temp, sync, replace; no backup mentioned"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Must an in-place save leave a .bak copy of the previous file beside it?",
 "cases": []
}
```

## Unknown

### VR-SAVE-026 Line endings and byte-order mark after an edit

```json requirement
{
 "id": "VR-SAVE-026",
 "title": "Line endings and byte-order mark after an edit",
 "state": "unknown",
 "statement": "What an edited save does to CRLF line endings and a UTF-8 byte-order mark.",
 "sources": [
  {
   "path": "docs/contracts/text-and-image.md",
   "line": 88,
   "kind": "contract",
   "says": "Promise covers only saving without editing"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "After an edit, must a save keep the CRLF line endings and the UTF-8 byte-order mark?",
 "cases": []
}
```

### VR-SAVE-027 Unlisted extensions

```json requirement
{
 "id": "VR-SAVE-027",
 "title": "Unlisted extensions",
 "state": "unknown",
 "statement": "An extension outside the format table is classed unknown.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 56,
   "kind": "doc",
   "says": "Classed unknown"
  },
  {
   "path": "src-tauri/document-workspace/src/tauri_host/document_io.rs",
   "line": 15,
   "kind": "code",
   "says": "Read errors on unknown become unsupported format"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Must a plain-text file with an unlisted extension (for example notes.xyz) be refused or opened as text?",
 "cases": []
}
```

### VR-SAVE-028 Malformed digest on a binary save

```json requirement
{
 "id": "VR-SAVE-028",
 "title": "Malformed digest on a binary save",
 "state": "unknown",
 "statement": "A binary save with a digest that is not 64 hex characters is refused.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/document_io.rs",
   "line": 132,
   "kind": "code",
   "says": "Malformed digest is refused, not ignored"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Is refusing a malformed expected digest (rather than saving unchecked) a required behaviour of the save interface?",
 "cases": []
}
```

### VR-SAVE-029 Durability across power loss

```json requirement
{
 "id": "VR-SAVE-029",
 "title": "Durability across power loss",
 "state": "unknown",
 "statement": "The save syncs the temp file but not the folder.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 94,
   "kind": "contract",
   "says": "Owner to be asked whether replace is durable"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Must a save that reported success survive a power cut immediately afterwards?",
 "cases": []
}
```

### VR-SAVE-030 Mac update with unsaved work

```json requirement
{
 "id": "VR-SAVE-030",
 "title": "Mac update with unsaved work",
 "state": "unknown",
 "statement": "No source says what an update does to unsaved edits on macOS.",
 "sources": [
  {
   "path": "docs/contracts/document-io-and-save.md",
   "line": 95,
   "kind": "contract",
   "says": "No Mac recovery; behaviour not read"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "On macOS, must an in-app update preserve unsaved edits, and how?",
 "cases": []
}
```
