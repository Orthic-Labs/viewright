# HTML documents and web preview

This subsystem shows local HTML as a browser would (Interactive) or inert (Safe), edits it without rewriting untouched source, grants pages their assets without handing them the disk, opens links, and previews live http(s) pages. The rules for opening linked documents are here and serve Markdown links too. Where HTML_SECURITY_INVARIANTS.md and the 2026-10-29 contract differ on how Interactive frames load, the protocol-served frame (#65 decision) governs. Command-line opening is in the command-line subsystem.

## Actions

```json actions
[
 {
  "name": "open_html",
  "means": "Open a local HTML file in a tab and look at the rendered page",
  "inputs": {
   "file": "the HTML file",
   "mode": "interactive, safe or source"
  },
  "answers": {
   "page_text": "visible text of the rendered page",
   "script_ran": "true when an authored script executed",
   "app_reached": "true when page content reached the app window, its IPC or a file",
   "network_requests": "URLs the page requested from the network",
   "sandbox": "the sandbox attribute of the preview frame",
   "notice": "notices shown with the page",
   "images_shown": "names of images that painted",
   "placeholder_text": "labels shown where an asset could not be shown"
  },
  "interface": "window"
 },
 {
  "name": "edit_html",
  "means": "Edit one block of the open page in Safe mode, or type in the source drawer",
  "inputs": {
   "file": "the HTML file",
   "target": "the block's current text",
   "new_text": "replacement text",
   "finish": "done or cancel",
   "then": "save, undo or nothing"
  },
  "answers": {
   "saved": "true when a save reported success",
   "dirty": "true when the tab shows unsaved changes",
   "editor_offered": "inline or source_only"
  },
  "interface": "window"
 },
 {
  "name": "follow_link",
  "means": "Click a link in a rendered page",
  "inputs": {
   "file": "the page",
   "link": "the link text",
   "draft": "text of an open rich edit, if any"
  },
  "answers": {
   "destination": "web_tab, document_tab, system_handler, same_page or none",
   "address": "what was opened",
   "draft_kept": "true when the open draft survives"
  },
  "interface": "window"
 },
 {
  "name": "open_linked_document",
  "means": "Ask the app to open a document referenced from inside it",
  "inputs": {
   "from": "the open source document, or absent for a path the user typed",
   "target": "the file to open",
   "origin": "the request's Origin header, if any"
  },
  "answers": {
   "granted_path": "the path the app may now read"
  },
  "interface": "internal"
 },
 {
  "name": "grant_site_root",
  "means": "Give an HTML tab its site root",
  "inputs": {
   "doc": "the open HTML file"
  },
  "answers": {
   "root": "the granted folder relative to the case folder, '.' for the case folder",
   "token": "opaque token",
   "markerFound": "true when a project marker was found"
  },
  "interface": "internal"
 },
 {
  "name": "choose_site_root",
  "means": "The user picks a folder as the site root",
  "inputs": {
   "doc": "the open HTML file",
   "folder": "the chosen folder"
  },
  "answers": {
   "root": "granted folder relative to the case folder",
   "token": "opaque token"
  },
  "interface": "window"
 },
 {
  "name": "revoke_site_root",
  "means": "Release a tab's site root (tab closed)",
  "inputs": {
   "token": "the site token"
  },
  "answers": {},
  "interface": "internal"
 },
 {
  "name": "site_request",
  "means": "Ask viewright-site://localhost/<token>/<path> as the rendered page does",
  "inputs": {
   "token": "site token",
   "path": "URL path after the token, percent-encoded as on the wire",
   "range": "optional Range header",
   "method": "load (default) or fetch from page script"
  },
  "answers": {
   "status": "HTTP status",
   "content_type": "Content-Type",
   "body": "response body as text"
  },
  "interface": "http"
 },
 {
  "name": "read_relative_asset",
  "means": "Read a file a page refers to, for inlining",
  "inputs": {
   "doc": "the open document",
   "rel": "the reference as written"
  },
  "answers": {
   "mime": "MIME type",
   "base64": "bytes in base64"
  },
  "interface": "internal"
 },
 {
  "name": "read_relative_script",
  "means": "Read a script or text module a document refers to",
  "inputs": {
   "doc": "the open document",
   "rel": "the reference"
  },
  "answers": {
   "text": "the text"
  },
  "interface": "internal"
 },
 {
  "name": "open_url",
  "means": "Type an address into Open URL",
  "inputs": {
   "url": "the typed text"
  },
  "answers": {
   "loaded_url": "address the web tab frames",
   "sandbox": "sandbox attribute of the web frame"
  },
  "interface": "window"
 },
 {
  "name": "press_devtools",
  "means": "Press the DevTools key or button",
  "inputs": {
   "surface": "interactive, safe, shell or web",
   "file": "the HTML file, if any"
  },
  "answers": {
   "inspector_open": "true when an inspector window is open",
   "inspector_count": "number of inspector windows",
   "inspector_has_ipc": "true when the inspector can call app commands",
   "inspects_visible_page": "true when the inspector shows the running page in the tab",
   "control_shown": "true when a DevTools control is visible"
  },
  "interface": "window"
 },
 {
  "name": "context_menu",
  "means": "Right-click a link or page in a preview",
  "inputs": {
   "surface": "interactive, safe or web",
   "target": "link or page"
  },
  "answers": {
   "items": "menu item labels"
  },
  "interface": "window"
 },
 {
  "name": "switch_tab_away",
  "means": "Make another tab active while a page is playing and running timers",
  "inputs": {
   "surface": "interactive or web",
   "seconds": "how long to stay away"
  },
  "answers": {
   "audio_playing": "true when the hidden page still plays",
   "interval_ticks": "setInterval(100 ms) callbacks while hidden",
   "timeouts_fired": "setTimeout callbacks run while hidden",
   "resumed": "true when paused media plays again on return"
  },
  "interface": "window"
 },
 {
  "name": "inspect_app_policy",
  "means": "Read the content security policy the app window runs under",
  "inputs": {},
  "answers": {
   "script_src": "script-src",
   "connect_src": "connect-src",
   "frame_src": "frame-src",
   "frame_ancestors": "frame-ancestors"
  },
  "interface": "internal"
 }
]
```

## Modes and isolation

Interactive runs scripts in an opaque origin; Safe runs none.

```json requirement
{
 "id": "VR-HTML-001",
 "title": "Three views of one file",
 "state": "current",
 "statement": "The app opens a local HTML file as an Interactive preview (scripts on), a Safe preview (no scripts) or its source.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 103,
   "kind": "doc",
   "says": "Interactive, Safe and source drawer"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 80,
   "kind": "contract",
   "says": "the three surfaces"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Interactive runs authored script",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o>idle</p><script>o.textContent='ran'</script>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "ran"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Safe does not run it",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o>idle</p><script>o.textContent='ran'</script>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "safe"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "idle"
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
   "id": "B1",
   "title": "Looking at source changes no byte",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<P CLASS=x >odd   spacing</p>\r\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "source"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-002",
 "title": "Interactive page is walled off",
 "state": "current",
 "statement": "The app runs Interactive HTML in a frame with sandbox 'allow-scripts' only, so page script cannot reach the app, its IPC or the disk.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 110,
   "kind": "contract",
   "says": "sandbox, protocol origin, typed messages"
  },
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 11,
   "kind": "doc",
   "says": "never allow-same-origin"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 144,
   "kind": "doc",
   "says": "the sandbox is the wall"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Sandbox value",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>x</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "sandbox",
     "op": "is",
     "value": "allow-scripts"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Script cannot touch the parent",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o></p><script>try{parent.document.title='x';o.textContent='reached'}catch(e){o.textContent='blocked'}</script>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "script_ran",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "blocked"
    },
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
   "title": "Messages with a wrong session id do nothing",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><script>parent.postMessage({type:'INTERACTIVE_HTML_PRINT_CONTENT',sessionId:'wrong',html:'<img src=x onerror=alert(1)>'},'*')</script>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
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
     "observe": "file:a.html",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-003",
 "title": "CDN content works in Interactive",
 "state": "current",
 "statement": "The app lets an Interactive page load scripts and make connections to remote http and https hosts, as a browser tab does.",
 "sources": [
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 25,
   "kind": "doc",
   "says": "preview CSP allows http/https scripts and connections"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 279,
   "kind": "doc",
   "says": "remote resources are a named network path"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Remote script runs",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><script src=\"https://cdn.example.com/lib.js\"></script>"
     }
    ],
    "state": {
     "cdn.example.com/lib.js": "reachable public script"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "network_requests",
     "op": "contains",
     "value": "https://cdn.example.com/lib.js"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Same page in Safe mode requests nothing",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><script src=\"https://cdn.example.com/lib.js\"></script><img src=\"https://cdn.example.com/p.png\">"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "safe"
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
 "id": "VR-HTML-004",
 "title": "Same-folder classic scripts run",
 "state": "current",
 "statement": "The app runs a classic script file stored in the HTML file's own folder when the page is shown Interactive.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 81,
   "kind": "contract",
   "says": "same-folder classic scripts are inlined"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Sibling script runs",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o></p><script src=\"s.js\"></script>"
     },
     {
      "name": "d/s.js",
      "text": "document.getElementById('o').textContent='from-sibling'"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "d/a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "from-sibling"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Safe mode never runs it",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o></p><script src=\"s.js\"></script>"
     },
     {
      "name": "d/s.js",
      "text": "document.getElementById('o').textContent='from-sibling'"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "d/a.html"
      },
      "mode": "safe"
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
     "op": "not_contains",
     "value": "from-sibling"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-005",
 "title": "Other local scripts",
 "state": "disputed",
 "statement": "The app runs or blocks a local script that is a module, or lives outside the HTML file's folder but inside the site root.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 81,
   "kind": "contract",
   "says": "only same-folder classic and remote scripts; the rest is blocked"
  },
  {
   "path": "src-tauri/src/site_root.rs",
   "line": 14,
   "kind": "code",
   "says": "module scripts are resolved natively from the site root"
  },
  {
   "path": "CHANGELOG.md",
   "line": 40,
   "kind": "doc",
   "says": "local pages load assets outside their folder the way a browser does"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "In Interactive mode, must <script type=module src> and <script src=\"../x.js\"> inside the site root run (browser parity), or show the blocked placeholder?",
 "cases": []
}
```

```json requirement
{
 "id": "VR-HTML-006",
 "title": "Safe preview is inert",
 "state": "current",
 "statement": "The app shows Safe HTML with sandbox 'allow-same-origin' and no scripts, strips scripts, event handlers, forms, iframes and embeds, and makes no network request for the page.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 112,
   "kind": "contract",
   "says": "scriptless, no-network, sanitized"
  },
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 68,
   "kind": "doc",
   "says": "scripts/forms/iframes/embeds stripped, no-network CSP"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 279,
   "kind": "doc",
   "says": "no network in Safe"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Ordinary markup stays",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><h1>Hello</h1>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "safe"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "Hello"
    },
    {
     "step": "r",
     "observe": "sandbox",
     "op": "is",
     "value": "allow-same-origin"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Event handler never fires",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o>idle</p><img src=\"nope.png\" onerror=\"o.textContent='ran'\">"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "safe"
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
     "value": "idle"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Form and iframe removed",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><form action=https://e.example/x><button>SEND</button></form><iframe src=https://e.example/f></iframe>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "safe"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "not_contains",
     "value": "SEND"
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
   "id": "N3",
   "title": "Remote stylesheet and image are not fetched",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><link rel=preload href=https://e.example/a.js as=script><link rel=stylesheet href=https://e.example/a.css><img src=https://e.example/p.png>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "safe"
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
 "id": "VR-HTML-007",
 "title": "A page cannot print or open files by itself",
 "state": "current",
 "statement": "The app never opens the print dialog or a local file on the say-so of page script; a request with an opaque (null) origin is refused without asking.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 102,
   "kind": "doc",
   "says": "delivered"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 65,
   "kind": "doc",
   "says": "Origin null is always refused"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Opaque origin refused",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>a</p>"
     },
     {
      "name": "d/b.md",
      "text": "# b\n"
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "d/a.html"
      },
      "target": {
       "path": "d/b.md"
      },
      "origin": "null"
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
   "title": "Same request from the app window succeeds",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>a</p>"
     },
     {
      "name": "d/b.md",
      "text": "# b\n"
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "d/a.html"
      },
      "target": {
       "path": "d/b.md"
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
   "id": "B1",
   "title": "Header case and padding do not evade",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>a</p>"
     },
     {
      "name": "d/b.md",
      "text": "# b\n"
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "d/a.html"
      },
      "target": {
       "path": "d/b.md"
      },
      "origin": " NULL "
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
   "title": "window.print() from the page shows no dialog",
   "given": {
    "files": [
     {
      "name": "p.html",
      "text": "<!doctype html><meta charset=utf-8><script>window.print()</script>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "p.html"
      },
      "mode": "interactive"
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
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-008",
 "title": "Frame markup never enters the app unsanitized",
 "state": "pending",
 "statement": "The app sanitizes, or isolates in an inert sandboxed frame, any markup a preview frame sends back (such as print content) before the app document sees it.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 114,
   "kind": "contract",
   "says": "proposed rule, H1"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 116,
   "kind": "contract",
   "says": "the fix is still to land"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Forged print message with onerror runs nothing",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><script>addEventListener('message',ev=>{if(ev.data&&ev.data.sessionId)parent.postMessage({type:'INTERACTIVE_HTML_PRINT_CONTENT',sessionId:ev.data.sessionId,html:'<img src=x onerror=\"window.pwn=1\">'},'*')})</script><p>hostile</p>"
     }
    ],
    "state": {
     "user_action": "none besides opening and zooming"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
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
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-009",
 "title": "App window policy",
 "state": "current",
 "statement": "The app window's CSP gives script-src no http:, https:, 'unsafe-eval', '*' or data:, gives connect-src no http:, https:, ws: or wss:, allows preview frames and web pages in frame-src, and sets frame-ancestors 'none'.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 116,
   "kind": "contract",
   "says": "script-src restrictions, frame-ancestors none"
  },
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 30,
   "kind": "doc",
   "says": "no remote script or connect sources"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Frames allowed and app unframeable",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "inspect_app_policy",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "frame_src",
     "op": "contains",
     "value": "viewright-preview:"
    },
    {
     "step": "r",
     "observe": "frame_src",
     "op": "contains",
     "value": "https:"
    },
    {
     "step": "r",
     "observe": "frame_ancestors",
     "op": "contains",
     "value": "'none'"
    }
   ]
  },
  {
   "id": "N1",
   "title": "No remote or eval script",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "inspect_app_policy",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "script_src",
     "op": "not_contains",
     "value": "http:"
    },
    {
     "step": "r",
     "observe": "script_src",
     "op": "not_contains",
     "value": "https:"
    },
    {
     "step": "r",
     "observe": "script_src",
     "op": "not_contains",
     "value": "'unsafe-eval'"
    },
    {
     "step": "r",
     "observe": "script_src",
     "op": "not_contains",
     "value": "data:"
    },
    {
     "step": "r",
     "observe": "script_src",
     "op": "not_contains",
     "value": "*"
    }
   ]
  },
  {
   "id": "N2",
   "title": "No remote connections",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "inspect_app_policy",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "connect_src",
     "op": "not_contains",
     "value": "https:"
    },
    {
     "step": "r",
     "observe": "connect_src",
     "op": "not_contains",
     "value": "ws:"
    },
    {
     "step": "r",
     "observe": "connect_src",
     "op": "not_contains",
     "value": "wss:"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-010",
 "title": "No inline script in the app window",
 "state": "pending",
 "statement": "The app window's script-src has no 'unsafe-inline'.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 116,
   "kind": "contract",
   "says": "decided, to follow the print fix"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "unsafe-inline gone",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "inspect_app_policy",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "script_src",
     "op": "not_contains",
     "value": "'unsafe-inline'"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-011",
 "title": "Interactive page cannot probe local services",
 "state": "pending",
 "statement": "The app keeps public hosts reachable from Interactive HTML but blocks loopback and private-LAN addresses unless the user opts in for that document.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 144,
   "kind": "decision",
   "says": "resolved by the owner chat 2026-10-29, not yet delivered"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Loopback blocked",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o></p><script>fetch('http://127.0.0.1:8765/',{mode:'no-cors'}).then(()=>o.textContent='reached',()=>o.textContent='blocked')</script>"
     }
    ],
    "state": {
     "server_on_127.0.0.1:8765": true,
     "opted_in": false
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "blocked"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Private LAN blocked",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o></p><script>fetch('http://192.168.1.1/',{mode:'no-cors'}).then(()=>o.textContent='reached',()=>o.textContent='blocked')</script>"
     }
    ],
    "state": {
     "host_192.168.1.1_answers": true,
     "opted_in": false
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "blocked"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Opted-in document reaches loopback",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p id=o></p><script>fetch('http://127.0.0.1:8765/',{mode:'no-cors'}).then(()=>o.textContent='reached',()=>o.textContent='blocked')</script>"
     }
    ],
    "state": {
     "server_on_127.0.0.1:8765": true,
     "opted_in": true
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "page_text",
     "op": "contains",
     "value": "reached"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-012",
 "title": "A frozen page does not freeze the next launch",
 "state": "current",
 "statement": "After an HTML page's script has frozen the app, the next launch opens that page with scripts off.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 85,
   "kind": "doc",
   "says": "delivered"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 125,
   "kind": "doc",
   "says": "one thread; next launch scripts off"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Reopens in Safe",
   "given": {
    "files": [
     {
      "name": "loop.html",
      "text": "<!doctype html><meta charset=utf-8><p>body text</p><script>for(;;){}</script>"
     }
    ],
    "state": {
     "between_steps": "app is force-quit and started again"
    }
   },
   "when": [
    {
     "as": "first",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "loop.html"
      },
      "mode": "interactive"
     }
    },
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "loop.html"
      },
      "mode": "interactive"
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
     "value": "body text"
    }
   ]
  },
  {
   "id": "N1",
   "title": "A well-behaved page still opens Interactive after a force quit",
   "given": {
    "files": [
     {
      "name": "ok.html",
      "text": "<!doctype html><meta charset=utf-8><script>1+1</script><p>fine</p>"
     }
    ],
    "state": {
     "between_steps": "app is force-quit and started again"
    }
   },
   "when": [
    {
     "as": "first",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "ok.html"
      },
      "mode": "interactive"
     }
    },
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "ok.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "script_ran",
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
 "id": "VR-HTML-013",
 "title": "Hidden Interactive tabs go quiet",
 "state": "current",
 "statement": "While an Interactive preview's tab is not selected or the window is hidden, the app pauses its audio and video, defers setTimeout and animation frames, runs setInterval at most once a second, and resumes on return without reloading.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 133,
   "kind": "doc",
   "says": "Interactive inactive-tab behaviour"
  },
  {
   "path": "CHANGELOG.md",
   "line": 91,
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
   "title": "Media paused then resumed",
   "given": {
    "state": {
     "page": "playing looping audio element"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "switch_tab_away",
     "inputs": {
      "surface": "interactive",
      "seconds": 10
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "audio_playing",
     "op": "is",
     "value": false
    },
    {
     "step": "r",
     "observe": "resumed",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "100 ms interval throttled",
   "given": {
    "state": {
     "page": "setInterval(count,100)"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "switch_tab_away",
     "inputs": {
      "surface": "interactive",
      "seconds": 10
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "interval_ticks",
     "op": "at_most",
     "value": 11
    }
   ]
  },
  {
   "id": "N1",
   "title": "Timeouts wait",
   "given": {
    "state": {
     "page": "setTimeout scheduled for 1 s after the tab is left"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "switch_tab_away",
     "inputs": {
      "surface": "interactive",
      "seconds": 10
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "timeouts_fired",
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
 "id": "VR-HTML-014",
 "title": "Hidden live web tabs",
 "state": "disputed",
 "statement": "The app mutes and throttles a live web page whose tab is hidden.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 126,
   "kind": "decision",
   "says": "mute and throttle, once the installed run is recorded"
  },
  {
   "path": "CHANGELOG.md",
   "line": 91,
   "kind": "doc",
   "says": "says hidden web pages go quiet"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 133,
   "kind": "doc",
   "says": "describes only Interactive previews"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Does the delivered 'web pages in hidden tabs go quiet and slow down' include live http(s) web tabs (cross-origin), or only Interactive HTML previews? If it includes them, what must be observed (audio, timer rate)?",
 "cases": []
}
```

## Site roots and assets

A page may display files under its site root and nothing else.

```json requirement
{
 "id": "VR-HTML-020",
 "title": "Site root is the nearest project folder",
 "state": "current",
 "statement": "The app grants an HTML tab the nearest enclosing folder holding a project marker (such as .git, package.json, Cargo.toml or .viewright-site-root), else the file's own folder.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 41,
   "kind": "doc",
   "says": "nearest enclosing project directory"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 120,
   "kind": "contract",
   "says": "inferred or chosen, contains the document"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 88,
   "kind": "contract",
   "says": "marker walk and fallback"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "package.json two levels up",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/site/pages/a.html",
      "text": "<p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/site/pages/a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "root",
     "op": "is",
     "value": "proj"
    },
    {
     "step": "r",
     "observe": "markerFound",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "P2",
   "title": "ViewRight's own marker",
   "given": {
    "files": [
     {
      "name": "w/.viewright-site-root",
      "text": ""
     },
     {
      "name": "w/x/a.html",
      "text": "<p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "w/x/a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "root",
     "op": "is",
     "value": "w"
    },
    {
     "step": "r",
     "observe": "markerFound",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "B1",
   "title": "Nearest of two markers wins",
   "given": {
    "files": [
     {
      "name": "o/package.json",
      "text": "{}"
     },
     {
      "name": "o/in/Cargo.toml",
      "text": ""
     },
     {
      "name": "o/in/d/a.html",
      "text": "<p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "o/in/d/a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "root",
     "op": "is",
     "value": "o/in"
    }
   ]
  },
  {
   "id": "N1",
   "title": "No marker: own folder only",
   "given": {
    "files": [
     {
      "name": "loose/d/a.html",
      "text": "<p>"
     }
    ],
    "state": {
     "no_marker_above_case_folder": true
    }
   },
   "when": [
    {
     "as": "r",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "loose/d/a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "root",
     "op": "is",
     "value": "loose/d"
    },
    {
     "step": "r",
     "observe": "markerFound",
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
 "id": "VR-HTML-021",
 "title": "Home folder is never a site root",
 "state": "current",
 "statement": "The app never grants the user's home folder or a filesystem root as a site root, even when it holds a marker.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 120,
   "kind": "contract",
   "says": "never a filesystem root or home"
  },
  {
   "path": "CHANGELOG.md",
   "line": 41,
   "kind": "doc",
   "says": "project directory by markers"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Marker in home ignored",
   "given": {
    "files": [
     {
      "name": "home/package.json",
      "text": "{}"
     },
     {
      "name": "home/docs/a.html",
      "text": "<p>"
     }
    ],
    "state": {
     "user_home_folder": "home"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "home/docs/a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "root",
     "op": "is",
     "value": "home/docs"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Project inside home still found",
   "given": {
    "files": [
     {
      "name": "home/proj/package.json",
      "text": "{}"
     },
     {
      "name": "home/proj/d/a.html",
      "text": "<p>"
     }
    ],
    "state": {
     "user_home_folder": "home"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "home/proj/d/a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "root",
     "op": "is",
     "value": "home/proj"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-022",
 "title": "User-chosen site root must contain the page",
 "state": "current",
 "statement": "The app accepts a chosen site root only when it contains the HTML file.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 88,
   "kind": "contract",
   "says": "chosen root must contain the document"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Grandparent accepted",
   "given": {
    "files": [
     {
      "name": "t/a/b/p.html",
      "text": "<p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "choose_site_root",
     "inputs": {
      "doc": {
       "path": "t/a/b/p.html"
      },
      "folder": {
       "path": "t"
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
     "observe": "root",
     "op": "is",
     "value": "t"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Own folder accepted",
   "given": {
    "files": [
     {
      "name": "t/a/p.html",
      "text": "<p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "choose_site_root",
     "inputs": {
      "doc": {
       "path": "t/a/p.html"
      },
      "folder": {
       "path": "t/a"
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
     "observe": "root",
     "op": "is",
     "value": "t/a"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Sibling refused",
   "given": {
    "files": [
     {
      "name": "t/a/p.html",
      "text": "<p>"
     }
    ],
    "folders": [
     "t/c"
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "choose_site_root",
     "inputs": {
      "doc": {
       "path": "t/a/p.html"
      },
      "folder": {
       "path": "t/c"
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
   "title": "Child folder refused",
   "given": {
    "files": [
     {
      "name": "t/a/p.html",
      "text": "<p>"
     }
    ],
    "folders": [
     "t/a/sub"
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "choose_site_root",
     "inputs": {
      "doc": {
       "path": "t/a/p.html"
      },
      "folder": {
       "path": "t/a/sub"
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

```json requirement
{
 "id": "VR-HTML-023",
 "title": "Granted assets are served",
 "state": "current",
 "statement": "The app serves allow-listed asset types anywhere under the tab's site root, decoding percent-encoded names.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 120,
   "kind": "contract",
   "says": "allow-listed types under the root"
  },
  {
   "path": "CHANGELOG.md",
   "line": 56,
   "kind": "doc",
   "says": "percent-decoded names resolve"
  },
  {
   "path": "CHANGELOG.md",
   "line": 40,
   "kind": "doc",
   "says": "assets above the file's folder load"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Stylesheet above the page folder",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/s.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is",
     "value": 200
    },
    {
     "step": "r",
     "observe": "content_type",
     "op": "contains",
     "value": "text/css"
    },
    {
     "step": "r",
     "observe": "body",
     "op": "is",
     "value": "body{color:red}"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Space and accent in name",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     },
     {
      "name": "proj/assets/my café.css",
      "text": "p{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/my%20caf%C3%A9.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is",
     "value": 200
    },
    {
     "step": "r",
     "observe": "body",
     "op": "is",
     "value": "p{}"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Missing file",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/none.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-024",
 "title": "Nothing outside the root",
 "state": "current",
 "statement": "The app refuses a site request that contains '..', names an absolute path or resolves through a link outside the root.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 120,
   "kind": "contract",
   "says": "containment after decoding and symlinks"
  },
  {
   "path": "CHANGELOG.md",
   "line": 96,
   "kind": "doc",
   "says": "symlink escapes rejected"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Encoded dot-dot",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "%2e%2e/outside/secret.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    },
    {
     "step": "r",
     "observe": "body",
     "op": "not_contains",
     "value": "SECRET"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Encoded slash and dot-dot",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/..%2F..%2Foutside%2Fsecret.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    },
    {
     "step": "r",
     "observe": "body",
     "op": "not_contains",
     "value": "SECRET"
    }
   ]
  },
  {
   "id": "N3",
   "title": "Link pointing out",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ],
    "state": {
     "symlink": "proj/assets/l.css -> outside/secret.css"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/l.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    },
    {
     "step": "r",
     "observe": "body",
     "op": "not_contains",
     "value": "SECRET"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Link staying inside is served",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ],
    "state": {
     "symlink": "proj/assets/in.css -> proj/assets/s.css"
    }
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/in.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is",
     "value": 200
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-025",
 "title": "Secrets and source files are not served",
 "state": "current",
 "statement": "The app refuses dotenv files, .npmrc, .netrc, .gitignore, .gitattributes, .editorconfig, source files, archives and unknown types through the site root.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 120,
   "kind": "contract",
   "says": "deny list"
  },
  {
   "path": "CHANGELOG.md",
   "line": 97,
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
   "id": "N1",
   "title": ".env",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     },
     {
      "name": "proj/.env",
      "text": "TOKEN=1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": ".env"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    },
    {
     "step": "r",
     "observe": "body",
     "op": "not_contains",
     "value": "TOKEN"
    }
   ]
  },
  {
   "id": "N2",
   "title": ".npmrc",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     },
     {
      "name": "proj/.npmrc",
      "text": "a=1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": ".npmrc"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    }
   ]
  },
  {
   "id": "N3",
   "title": "Rust source",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     },
     {
      "name": "proj/src/main.rs",
      "text": "fn main(){}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "src/main.rs"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    }
   ]
  },
  {
   "id": "N4",
   "title": "Archive",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     },
     {
      "name": "proj/a.zip",
      "fill": "a",
      "bytes": 10
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "a.zip"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    }
   ]
  },
  {
   "id": "B1",
   "title": "Dotenv variant",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     },
     {
      "name": "proj/.env.local",
      "text": "K=1"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": ".env.local"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-026",
 "title": "Media streams with ranges and no size ceiling",
 "state": "current",
 "statement": "The app streams audio and video in local HTML and answers byte-range requests, whatever the file size.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 47,
   "kind": "doc",
   "says": "range support, no size ceiling"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Range answered",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     },
     {
      "name": "proj/v.mp4",
      "text": "0123456789"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "v.mp4",
      "range": "bytes=2-5"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is",
     "value": 206
    },
    {
     "step": "r",
     "observe": "body",
     "op": "is",
     "value": "2345"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Beyond the 8 MiB inline cap still served",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     },
     {
      "name": "proj/big.mp4",
      "fill": "a",
      "bytes": 9500000
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "big.mp4",
      "range": "bytes=9000000-9000003"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is",
     "value": 206
    },
    {
     "step": "r",
     "observe": "body",
     "op": "is",
     "value": "aaaa"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-027",
 "title": "Closing the tab ends the grant",
 "state": "current",
 "statement": "The app revokes a tab's site token when the tab closes and the token never works again.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 120,
   "kind": "contract",
   "says": "per tab, revoked"
  },
  {
   "path": "CHANGELOG.md",
   "line": 98,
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
   "id": "N1",
   "title": "Dead token",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "x",
     "action": "revoke_site_root",
     "inputs": {
      "token": {
       "from": "g.token"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/s.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    }
   ]
  },
  {
   "id": "B1",
   "title": "Revoking twice is harmless",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "x",
     "action": "revoke_site_root",
     "inputs": {
      "token": {
       "from": "g.token"
      }
     }
    },
    {
     "as": "r",
     "action": "revoke_site_root",
     "inputs": {
      "token": {
       "from": "g.token"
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
   "id": "P1",
   "title": "Another tab's token lives on",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "h",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "x",
     "action": "revoke_site_root",
     "inputs": {
      "token": {
       "from": "g.token"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "h.token"
      },
      "path": "assets/s.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is",
     "value": 200
    }
   ]
  },
  {
   "id": "N2",
   "title": "Made-up token",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": "not-a-token",
      "path": "assets/s.css"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is_not",
     "value": 200
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-028",
 "title": "A page can show but not read granted files",
 "state": "current",
 "statement": "The app lets a page display site-root subresources but refuses a fetch of them from page script.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 98,
   "kind": "doc",
   "says": "render, not read back"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 90,
   "kind": "contract",
   "says": "no fetch"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "fetch blocked",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/s.css",
      "method": "fetch"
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
   "title": "link loads it",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "proj/assets/s.css",
      "text": "body{color:red}"
     },
     {
      "name": "outside/secret.css",
      "text": "SECRET{}"
     }
    ]
   },
   "when": [
    {
     "as": "g",
     "action": "grant_site_root",
     "inputs": {
      "doc": {
       "path": "proj/pages/a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "site_request",
     "inputs": {
      "token": {
       "from": "g.token"
      },
      "path": "assets/s.css",
      "method": "load"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "status",
     "op": "is",
     "value": 200
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-029",
 "title": "Relative references resolve like a browser",
 "state": "current",
 "statement": "The app resolves src, srcset, poster, CSS url() and @import, inline style url(), track and web fonts in local HTML previews, and labels an image it cannot read 'Image unavailable'.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 52,
   "kind": "doc",
   "says": "these resolve"
  },
  {
   "path": "CHANGELOG.md",
   "line": 58,
   "kind": "doc",
   "says": "label text"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "srcset image above the folder",
   "given": {
    "files": [
     {
      "name": "proj/package.json",
      "text": "{}"
     },
     {
      "name": "proj/pages/a.html",
      "text": "<!doctype html><meta charset=utf-8><img srcset=\"../img/p.png 1x\">"
     },
     {
      "name": "proj/img/p.png",
      "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "proj/pages/a.html"
      },
      "mode": "interactive"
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
   "title": "Unreadable image labelled",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><img src=\"gone.png\">"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "safe"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "placeholder_text",
     "op": "contains",
     "value": "Image unavailable"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-030",
 "title": "Missing-site-root notice only when needed",
 "state": "current",
 "statement": "The app shows the notice about a missing site root only on pages that need one.",
 "sources": [
  {
   "path": "CHANGELOG.md",
   "line": 92,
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
   "id": "N1",
   "title": "Self-contained loose page has no notice",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>alone</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "notice",
     "op": "not_contains",
     "value": "site root"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Loose page reaching above its folder is told",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<!doctype html><meta charset=utf-8><img src=\"../x.png\">"
     },
     {
      "name": "x.png",
      "base64": "iVBORw=="
     }
    ],
    "state": {
     "no_marker_above_case_folder": true
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "d/a.html"
      },
      "mode": "interactive"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "notice",
     "op": "matches",
     "value": "(?i)site root"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-031",
 "title": "Inlined asset limit is 8 MiB",
 "state": "current",
 "statement": "The app inlines a referenced asset of up to 8,388,608 bytes and refuses a larger one.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 82,
   "kind": "contract",
   "says": "per-asset cap"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Exactly 8 MiB",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/big.png",
      "fill": "a",
      "bytes": 8388608
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_asset",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "big.png"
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
   "id": "B2",
   "title": "One byte over",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/big.png",
      "fill": "a",
      "bytes": 8388609
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_asset",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "big.png"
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
   "title": "Small CSS",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/s.css",
      "text": "p{}"
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_asset",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "s.css"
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
     "value": "text/css"
    },
    {
     "step": "r",
     "observe": "base64",
     "op": "is",
     "value": "cHt9"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Document not open",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/s.css",
      "text": "p{}"
     }
    ],
    "state": {
     "open": []
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_asset",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "s.css"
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
   "title": "Script is not an asset",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/s.js",
      "text": "1"
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_asset",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "s.js"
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
   "title": "Escapes the site root",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "o.css",
      "text": "p{}"
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ],
     "no_marker_above_case_folder": true
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_asset",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "../o.css"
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
   "title": "Dot-file denied",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/.env",
      "text": "K=1"
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_asset",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": ".env"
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
 "id": "VR-HTML-032",
 "title": "Script read limit is 2 MiB",
 "state": "current",
 "statement": "The app reads a referenced script or text module of up to 2,097,152 bytes and refuses a larger one.",
 "sources": [
  {
   "path": "docs/contracts/markdown-and-mdx.md",
   "line": 109,
   "kind": "contract",
   "says": "2 MiB script cap through the broker"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "Exactly 2 MiB",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/m.js",
      "fill": " ",
      "bytes": 2097152
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_script",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "m.js"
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
   "title": "One byte over",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/m.js",
      "fill": " ",
      "bytes": 2097153
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_script",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "m.js"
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
   "title": "Not a script type",
   "given": {
    "files": [
     {
      "name": "d/a.html",
      "text": "<p>"
     },
     {
      "name": "d/c.txt",
      "text": "t"
     }
    ],
    "state": {
     "open": [
      "d/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "read_relative_script",
     "inputs": {
      "doc": {
       "path": "d/a.html"
      },
      "rel": "c.txt"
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
 "id": "VR-HTML-033",
 "title": "Safe inlining totals",
 "state": "current",
 "statement": "The app inlines at most 250 assets and 64 MiB of base64 for one Safe preview.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 82,
   "kind": "contract",
   "says": "Safe inlining caps"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "251st image not inlined",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><img src=\"0.png\"><img src=\"1.png\"><img src=\"2.png\"><img src=\"3.png\"><img src=\"4.png\"><img src=\"5.png\"><img src=\"6.png\"><img src=\"7.png\"><img src=\"8.png\"><img src=\"9.png\"><img src=\"10.png\"><img src=\"11.png\"><img src=\"12.png\"><img src=\"13.png\"><img src=\"14.png\"><img src=\"15.png\"><img src=\"16.png\"><img src=\"17.png\"><img src=\"18.png\"><img src=\"19.png\"><img src=\"20.png\"><img src=\"21.png\"><img src=\"22.png\"><img src=\"23.png\"><img src=\"24.png\"><img src=\"25.png\"><img src=\"26.png\"><img src=\"27.png\"><img src=\"28.png\"><img src=\"29.png\"><img src=\"30.png\"><img src=\"31.png\"><img src=\"32.png\"><img src=\"33.png\"><img src=\"34.png\"><img src=\"35.png\"><img src=\"36.png\"><img src=\"37.png\"><img src=\"38.png\"><img src=\"39.png\"><img src=\"40.png\"><img src=\"41.png\"><img src=\"42.png\"><img src=\"43.png\"><img src=\"44.png\"><img src=\"45.png\"><img src=\"46.png\"><img src=\"47.png\"><img src=\"48.png\"><img src=\"49.png\"><img src=\"50.png\"><img src=\"51.png\"><img src=\"52.png\"><img src=\"53.png\"><img src=\"54.png\"><img src=\"55.png\"><img src=\"56.png\"><img src=\"57.png\"><img src=\"58.png\"><img src=\"59.png\"><img src=\"60.png\"><img src=\"61.png\"><img src=\"62.png\"><img src=\"63.png\"><img src=\"64.png\"><img src=\"65.png\"><img src=\"66.png\"><img src=\"67.png\"><img src=\"68.png\"><img src=\"69.png\"><img src=\"70.png\"><img src=\"71.png\"><img src=\"72.png\"><img src=\"73.png\"><img src=\"74.png\"><img src=\"75.png\"><img src=\"76.png\"><img src=\"77.png\"><img src=\"78.png\"><img src=\"79.png\"><img src=\"80.png\"><img src=\"81.png\"><img src=\"82.png\"><img src=\"83.png\"><img src=\"84.png\"><img src=\"85.png\"><img src=\"86.png\"><img src=\"87.png\"><img src=\"88.png\"><img src=\"89.png\"><img src=\"90.png\"><img src=\"91.png\"><img src=\"92.png\"><img src=\"93.png\"><img src=\"94.png\"><img src=\"95.png\"><img src=\"96.png\"><img src=\"97.png\"><img src=\"98.png\"><img src=\"99.png\"><img src=\"100.png\"><img src=\"101.png\"><img src=\"102.png\"><img src=\"103.png\"><img src=\"104.png\"><img src=\"105.png\"><img src=\"106.png\"><img src=\"107.png\"><img src=\"108.png\"><img src=\"109.png\"><img src=\"110.png\"><img src=\"111.png\"><img src=\"112.png\"><img src=\"113.png\"><img src=\"114.png\"><img src=\"115.png\"><img src=\"116.png\"><img src=\"117.png\"><img src=\"118.png\"><img src=\"119.png\"><img src=\"120.png\"><img src=\"121.png\"><img src=\"122.png\"><img src=\"123.png\"><img src=\"124.png\"><img src=\"125.png\"><img src=\"126.png\"><img src=\"127.png\"><img src=\"128.png\"><img src=\"129.png\"><img src=\"130.png\"><img src=\"131.png\"><img src=\"132.png\"><img src=\"133.png\"><img src=\"134.png\"><img src=\"135.png\"><img src=\"136.png\"><img src=\"137.png\"><img src=\"138.png\"><img src=\"139.png\"><img src=\"140.png\"><img src=\"141.png\"><img src=\"142.png\"><img src=\"143.png\"><img src=\"144.png\"><img src=\"145.png\"><img src=\"146.png\"><img src=\"147.png\"><img src=\"148.png\"><img src=\"149.png\"><img src=\"150.png\"><img src=\"151.png\"><img src=\"152.png\"><img src=\"153.png\"><img src=\"154.png\"><img src=\"155.png\"><img src=\"156.png\"><img src=\"157.png\"><img src=\"158.png\"><img src=\"159.png\"><img src=\"160.png\"><img src=\"161.png\"><img src=\"162.png\"><img src=\"163.png\"><img src=\"164.png\"><img src=\"165.png\"><img src=\"166.png\"><img src=\"167.png\"><img src=\"168.png\"><img src=\"169.png\"><img src=\"170.png\"><img src=\"171.png\"><img src=\"172.png\"><img src=\"173.png\"><img src=\"174.png\"><img src=\"175.png\"><img src=\"176.png\"><img src=\"177.png\"><img src=\"178.png\"><img src=\"179.png\"><img src=\"180.png\"><img src=\"181.png\"><img src=\"182.png\"><img src=\"183.png\"><img src=\"184.png\"><img src=\"185.png\"><img src=\"186.png\"><img src=\"187.png\"><img src=\"188.png\"><img src=\"189.png\"><img src=\"190.png\"><img src=\"191.png\"><img src=\"192.png\"><img src=\"193.png\"><img src=\"194.png\"><img src=\"195.png\"><img src=\"196.png\"><img src=\"197.png\"><img src=\"198.png\"><img src=\"199.png\"><img src=\"200.png\"><img src=\"201.png\"><img src=\"202.png\"><img src=\"203.png\"><img src=\"204.png\"><img src=\"205.png\"><img src=\"206.png\"><img src=\"207.png\"><img src=\"208.png\"><img src=\"209.png\"><img src=\"210.png\"><img src=\"211.png\"><img src=\"212.png\"><img src=\"213.png\"><img src=\"214.png\"><img src=\"215.png\"><img src=\"216.png\"><img src=\"217.png\"><img src=\"218.png\"><img src=\"219.png\"><img src=\"220.png\"><img src=\"221.png\"><img src=\"222.png\"><img src=\"223.png\"><img src=\"224.png\"><img src=\"225.png\"><img src=\"226.png\"><img src=\"227.png\"><img src=\"228.png\"><img src=\"229.png\"><img src=\"230.png\"><img src=\"231.png\"><img src=\"232.png\"><img src=\"233.png\"><img src=\"234.png\"><img src=\"235.png\"><img src=\"236.png\"><img src=\"237.png\"><img src=\"238.png\"><img src=\"239.png\"><img src=\"240.png\"><img src=\"241.png\"><img src=\"242.png\"><img src=\"243.png\"><img src=\"244.png\"><img src=\"245.png\"><img src=\"246.png\"><img src=\"247.png\"><img src=\"248.png\"><img src=\"249.png\"><img src=\"250.png\">"
     }
    ],
    "state": {
     "files_0.png_to_250.png": "251 distinct valid 1x1 PNG files beside a.html"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "safe"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "images_shown",
     "op": "length",
     "value": 250
    }
   ]
  }
 ]
}
```

## Links

What a click or a typed path may open.

```json requirement
{
 "id": "VR-HTML-040",
 "title": "Links stay inside the document's tree",
 "state": "current",
 "statement": "The app opens a link from an open document only when the source is granted and the target is an existing openable file inside the source's site root (or folder).",
 "sources": [
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 62,
   "kind": "contract",
   "says": "link containment"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 65,
   "kind": "doc",
   "says": "source must be granted"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Elsewhere in the project",
   "given": {
    "files": [
     {
      "name": "p/package.json",
      "text": "{}"
     },
     {
      "name": "p/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "p/docs/b.md",
      "text": "# b\n"
     },
     {
      "name": "q/c.md",
      "text": "# c\n"
     }
    ],
    "state": {
     "open": [
      "p/pages/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "p/pages/a.html"
      },
      "target": {
       "path": "p/docs/b.md"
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
     "observe": "granted_path",
     "op": "contains",
     "value": "b.md"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Outside the project",
   "given": {
    "files": [
     {
      "name": "p/package.json",
      "text": "{}"
     },
     {
      "name": "p/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "p/docs/b.md",
      "text": "# b\n"
     },
     {
      "name": "q/c.md",
      "text": "# c\n"
     }
    ],
    "state": {
     "open": [
      "p/pages/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "p/pages/a.html"
      },
      "target": {
       "path": "q/c.md"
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
   "title": "Source not granted",
   "given": {
    "files": [
     {
      "name": "p/package.json",
      "text": "{}"
     },
     {
      "name": "p/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "p/docs/b.md",
      "text": "# b\n"
     },
     {
      "name": "q/c.md",
      "text": "# c\n"
     }
    ],
    "state": {
     "open": []
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "p/pages/a.html"
      },
      "target": {
       "path": "p/docs/b.md"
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
   "id": "N3",
   "title": "Target missing",
   "given": {
    "files": [
     {
      "name": "p/package.json",
      "text": "{}"
     },
     {
      "name": "p/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "p/docs/b.md",
      "text": "# b\n"
     },
     {
      "name": "q/c.md",
      "text": "# c\n"
     }
    ],
    "state": {
     "open": [
      "p/pages/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "p/pages/a.html"
      },
      "target": {
       "path": "p/docs/none.md"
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
   "id": "N4",
   "title": "Unopenable type",
   "given": {
    "files": [
     {
      "name": "p/package.json",
      "text": "{}"
     },
     {
      "name": "p/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "p/docs/b.md",
      "text": "# b\n"
     },
     {
      "name": "q/c.md",
      "text": "# c\n"
     },
     {
      "name": "p/docs/x.zip",
      "fill": "a",
      "bytes": 4
     }
    ],
    "state": {
     "open": [
      "p/pages/a.html"
     ]
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "p/pages/a.html"
      },
      "target": {
       "path": "p/docs/x.zip"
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
   "title": "Link that resolves outside",
   "given": {
    "files": [
     {
      "name": "p/package.json",
      "text": "{}"
     },
     {
      "name": "p/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "p/docs/b.md",
      "text": "# b\n"
     },
     {
      "name": "q/c.md",
      "text": "# c\n"
     }
    ],
    "state": {
     "open": [
      "p/pages/a.html"
     ],
     "symlink": "p/docs/l.md -> q/c.md"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "from": {
       "path": "p/pages/a.html"
      },
      "target": {
       "path": "p/docs/l.md"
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

```json requirement
{
 "id": "VR-HTML-041",
 "title": "A typed path needs no source document",
 "state": "current",
 "statement": "The app treats a path the user typed or pasted into its own window like an open-dialog pick: any existing openable file is granted.",
 "sources": [
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 65,
   "kind": "doc",
   "says": "same trust as a native open dialog"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Typed path",
   "given": {
    "files": [
     {
      "name": "p/package.json",
      "text": "{}"
     },
     {
      "name": "p/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "p/docs/b.md",
      "text": "# b\n"
     },
     {
      "name": "q/c.md",
      "text": "# c\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "target": {
       "path": "q/c.md"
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
   "title": "Typed path to nothing",
   "given": {
    "files": [
     {
      "name": "p/package.json",
      "text": "{}"
     },
     {
      "name": "p/pages/a.html",
      "text": "<p>"
     },
     {
      "name": "p/docs/b.md",
      "text": "# b\n"
     },
     {
      "name": "q/c.md",
      "text": "# c\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "target": {
       "path": "q/none.md"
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
   "title": "Typed path to a type the app cannot open",
   "given": {
    "files": [
     {
      "name": "q/x.zip",
      "fill": "a",
      "bytes": 4
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "open_linked_document",
     "inputs": {
      "target": {
       "path": "q/x.zip"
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

```json requirement
{
 "id": "VR-HTML-042",
 "title": "Network paths through links",
 "state": "unknown",
 "statement": "The app refuses a network (UNC) target that is not already open, judging it by its text so its server is never contacted.",
 "sources": [
  {
   "path": "src-tauri/document-workspace/src/document_io.rs",
   "line": 212,
   "kind": "code",
   "says": "code refuses unopened network paths"
  }
 ],
 "platforms": [
  "windows"
 ],
 "question": "Must a typed or linked UNC path that is not already open be refused without contacting the server?",
 "cases": []
}
```

```json requirement
{
 "id": "VR-HTML-043",
 "title": "Where a clicked web link goes",
 "state": "current",
 "statement": "The app opens http and https links (loopback included) from a preview in a ViewRight web tab, and sends mailto to the system.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 132,
   "kind": "doc",
   "says": "external links"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 70,
   "kind": "doc",
   "says": "http/https web tabs; mailto via OS"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 131,
   "kind": "doc",
   "says": "loopback"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "https link",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><a href=\"https://example.com/x\">go</a>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "follow_link",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "link": "go"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "destination",
     "op": "is",
     "value": "web_tab"
    },
    {
     "step": "r",
     "observe": "address",
     "op": "contains",
     "value": "https://example.com/x"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Loopback link",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><a href=\"http://localhost:3000/\">go</a>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "follow_link",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "link": "go"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "destination",
     "op": "is",
     "value": "web_tab"
    }
   ]
  },
  {
   "id": "P3",
   "title": "mailto",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><a href=\"mailto:a@example.com\">go</a>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "follow_link",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "link": "go"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "destination",
     "op": "is",
     "value": "system_handler"
    }
   ]
  },
  {
   "id": "N1",
   "title": "javascript scheme does not navigate the app",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><a href=\"javascript:void(0)\">go</a>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "follow_link",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "link": "go"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "destination",
     "op": "is_not",
     "value": "web_tab"
    },
    {
     "step": "r",
     "observe": "destination",
     "op": "is_not",
     "value": "system_handler"
    }
   ]
  },
  {
   "id": "N2",
   "title": "Custom scheme is not handed to the OS",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><a href=\"ms-settings:privacy\">go</a>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "follow_link",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "link": "go"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "destination",
     "op": "is",
     "value": "none"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-044",
 "title": "Sub-page links above the entry folder",
 "state": "disputed",
 "statement": "The app navigates a preview to a linked local HTML page that is above the entry file's folder but inside the site root.",
 "sources": [
  {
   "path": "docs/FEATURES.md",
   "line": 130,
   "kind": "doc",
   "says": "limited to the entry folder"
  },
  {
   "path": "docs/contracts/file-access-and-library.md",
   "line": 62,
   "kind": "contract",
   "says": "site root"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "Is in-preview sub-page navigation limited to the entry file's folder, or to the whole site root like other links?",
 "cases": []
}
```

```json requirement
{
 "id": "VR-HTML-045",
 "title": "Right-click on Windows previews",
 "state": "current",
 "statement": "On Windows the app's menu on the Interactive preview and live web pages offers 'Open link in ViewRight tab' and 'Open link in browser', and 'View source' on editable previews; Safe HTML uses the app's own menu.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 142,
   "kind": "contract",
   "says": "custom menus, native grafted"
  },
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 36,
   "kind": "doc",
   "says": "View source item"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 132,
   "kind": "doc",
   "says": "system browser choice"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Link menu",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "context_menu",
     "inputs": {
      "surface": "interactive",
      "target": "link"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "items",
     "op": "contains",
     "value": "Open link in ViewRight tab"
    },
    {
     "step": "r",
     "observe": "items",
     "op": "contains",
     "value": "Open link in browser"
    }
   ]
  },
  {
   "id": "N1",
   "title": "No Inspect item",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "context_menu",
     "inputs": {
      "surface": "interactive",
      "target": "page"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "items",
     "op": "not_contains",
     "value": "Inspect"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Web page has no View source",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "context_menu",
     "inputs": {
      "surface": "web",
      "target": "page"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "items",
     "op": "not_contains",
     "value": "View source"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-046",
 "title": "Right-click items on macOS",
 "state": "pending",
 "statement": "On macOS the preview menu offers the same open-in-tab, open-in-browser and view-source actions.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 96,
   "kind": "contract",
   "says": "not built on macOS, #338 open"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 74,
   "kind": "contract",
   "says": "proof owed"
  }
 ],
 "platforms": [
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Mac link menu",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "context_menu",
     "inputs": {
      "surface": "interactive",
      "target": "link"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "items",
     "op": "contains",
     "value": "Open link in browser"
    }
   ]
  }
 ]
}
```

## Editing

The source string is canonical.

```json requirement
{
 "id": "VR-HTML-050",
 "title": "Saving a block edit changes only that block",
 "state": "current",
 "statement": "The app treats the source text as the only saved content: a block edit patches one source range and leaves every other byte as it was.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 108,
   "kind": "contract",
   "says": "canonical source, ambiguous edits refused"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 127,
   "kind": "doc",
   "says": "one range, one history entry"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 177,
   "kind": "decision",
   "says": "carried design decision"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Text change keeps CRLF, quotes, comment and script",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html>\r\n<h1  class='t'>Title</h1>\r\n<!-- keep -->\r\n<p>old</p>\r\n<script>var a = \"<p>\";</script>\r\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "old",
      "new_text": "new",
      "finish": "done",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "is",
     "value": "<!doctype html>\r\n<h1  class='t'>Title</h1>\r\n<!-- keep -->\r\n<p>new</p>\r\n<script>var a = \"<p>\";</script>\r\n"
    },
    {
     "step": "r",
     "observe": "saved",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "Cancel writes nothing",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html>\r\n<h1  class='t'>Title</h1>\r\n<!-- keep -->\r\n<p>old</p>\r\n<script>var a = \"<p>\";</script>\r\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "old",
      "new_text": "new",
      "finish": "cancel",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "unchanged"
    },
    {
     "step": "r",
     "observe": "dirty",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B1",
   "title": "One undo restores the original bytes",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html>\r\n<h1  class='t'>Title</h1>\r\n<!-- keep -->\r\n<p>old</p>\r\n<script>var a = \"<p>\";</script>\r\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "old",
      "new_text": "new",
      "finish": "done",
      "then": "undo"
     }
    },
    {
     "as": "s",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:a.html",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-051",
 "title": "Ambiguous targets are not edited in place",
 "state": "current",
 "statement": "The app offers Edit in Source, not inline editing, for content created or moved by script, or otherwise not exactly mapped to the source.",
 "sources": [
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 21,
   "kind": "doc",
   "says": "refuse inline editing"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 123,
   "kind": "doc",
   "says": "fallback"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Script-made paragraph",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><div id=d></div><script>d.innerHTML='<p>made</p>'</script>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "made",
      "new_text": "x",
      "finish": "done",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "editor_offered",
     "op": "is",
     "value": "source_only"
    },
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "P1",
   "title": "Authored paragraph edits inline",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>real</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "real",
      "new_text": "x",
      "finish": "done",
      "then": "nothing"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "editor_offered",
     "op": "is",
     "value": "inline"
    },
    {
     "step": "r",
     "observe": "dirty",
     "op": "is",
     "value": true
    },
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "unchanged"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Body-level image only in source",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><body><img src=\"p.png\" alt=\"pic\"></body>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "pic",
      "new_text": "x",
      "finish": "done",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "editor_offered",
     "op": "is",
     "value": "source_only"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-052",
 "title": "Pasted image in HTML source is self-contained",
 "state": "current",
 "statement": "The app pastes a clipboard image into HTML source as an inline <img> with a base64 data URI.",
 "sources": [
  {
   "path": "PRODUCT.md",
   "line": 147,
   "kind": "doc",
   "says": "data URI for HTML"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Paste PNG",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<body></body>"
     }
    ],
    "state": {
     "clipboard": "a PNG image"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "then": "save",
      "new_text": "<clipboard png>",
      "target": "end of body"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "matches",
     "value": "<img[^>]+src=\"data:image/png;base64,"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-053",
 "title": "Sub-page edits stay unsaved until written",
 "state": "pending",
 "statement": "The app never marks an edit to a linked sub-page clean unless that edit was written.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 69,
   "kind": "contract",
   "says": "open defect #362"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 134,
   "kind": "contract",
   "says": "not paused"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Edit sub-page, save",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><a href=b.html>next</a>"
     },
     {
      "name": "b.html",
      "text": "<!doctype html><meta charset=utf-8><p>two</p>"
     }
    ]
   },
   "when": [
    {
     "as": "l",
     "action": "follow_link",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "link": "next"
     }
    },
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "b.html"
      },
      "target": "two",
      "new_text": "2",
      "finish": "done",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:b.html",
     "op": "contains",
     "value": "<p>2</p>"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-054",
 "title": "Done never deletes a script",
 "state": "pending",
 "statement": "The app keeps every authored <script> byte when a rich edit is finished.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 69,
   "kind": "contract",
   "says": "open defect #364"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Script inside the edited body",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><body><p>text</p><script>keep()</script></body>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "text",
      "new_text": "edited",
      "finish": "done",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "contains",
     "value": "<script>keep()</script>"
    },
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "contains",
     "value": "edited"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-055",
 "title": "Following a link keeps the draft",
 "state": "pending",
 "statement": "The app does not discard an open rich draft when a local link is followed.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 69,
   "kind": "contract",
   "says": "open defect #366"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Click link mid-edit",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>x</p><a href=b.html>next</a>"
     },
     {
      "name": "b.html",
      "text": "<p>b</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "follow_link",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "link": "next",
      "draft": "unfinished"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "draft_kept",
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
 "id": "VR-HTML-056",
 "title": "Undo shortcut works after an edit",
 "state": "pending",
 "statement": "The app undoes the last HTML edit when the undo shortcut is pressed.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 20,
   "kind": "decision",
   "says": "owner report"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 69,
   "kind": "contract",
   "says": "open p1 defect"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Edit then shortcut",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>old</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "old",
      "new_text": "new",
      "finish": "done",
      "then": "nothing"
     }
    },
    {
     "as": "u",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "then": "undo"
     }
    },
    {
     "as": "s",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "file:a.html",
     "op": "unchanged"
    }
   ]
  }
 ]
}
```

```json requirement
{
 "id": "VR-HTML-057",
 "title": "Block-style editor",
 "state": "pending",
 "statement": "The app offers a Gutenberg-style block editor over the source, leaving untouched source byte-identical and writing no block comments.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 18,
   "kind": "decision",
   "says": "owner's request"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Block move writes no wp comments",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<p data-x='1'>first</p>\n<p>second</p>\n"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "edit_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "target": "second",
      "new_text": "move above first",
      "finish": "done",
      "then": "save"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "not_contains",
     "value": "<!-- wp:"
    },
    {
     "step": "r",
     "observe": "file:a.html",
     "op": "contains",
     "value": "<p data-x='1'>first</p>"
    }
   ]
  }
 ]
}
```

## Web preview

Live http(s) pages in a tab.

```json requirement
{
 "id": "VR-HTML-060",
 "title": "Open URL takes only http and https",
 "state": "current",
 "statement": "The app frames only http and https addresses on any host; a bare localhost or 127.0.0.1 gets http://, any other bare host https://.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 104,
   "kind": "contract",
   "says": "schemes and defaults"
  },
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 85,
   "kind": "doc",
   "says": "any host"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 32,
   "kind": "doc",
   "says": "not limited to loopback"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Bare localhost",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "open_url",
     "inputs": {
      "url": "localhost:3000"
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
     "observe": "loaded_url",
     "op": "matches",
     "value": "^http://localhost:3000/?$"
    }
   ]
  },
  {
   "id": "P2",
   "title": "Bare IPv4 loopback",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "open_url",
     "inputs": {
      "url": "127.0.0.1:8080"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "loaded_url",
     "op": "matches",
     "value": "^http://127\\.0\\.0\\.1:8080/?$"
    }
   ]
  },
  {
   "id": "P3",
   "title": "Bare public host",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "open_url",
     "inputs": {
      "url": "example.com"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "loaded_url",
     "op": "matches",
     "value": "^https://example\\.com/?$"
    }
   ]
  },
  {
   "id": "B1",
   "title": "Explicit http kept",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "open_url",
     "inputs": {
      "url": "http://example.com/a"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "loaded_url",
     "op": "is",
     "value": "http://example.com/a"
    }
   ]
  },
  {
   "id": "N1",
   "title": "file scheme",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "open_url",
     "inputs": {
      "url": "file:///etc/hosts"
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
   "title": "javascript scheme",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "open_url",
     "inputs": {
      "url": "javascript:alert(1)"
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
 "id": "VR-HTML-061",
 "title": "The app never frames itself; fixed web sandbox",
 "state": "current",
 "statement": "The app refuses to frame its own origin and frames other pages with sandbox 'allow-scripts allow-same-origin allow-forms allow-popups'.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 126,
   "kind": "contract",
   "says": "own origin refused, exact sandbox"
  },
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 91,
   "kind": "doc",
   "says": "containment"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Sandbox value",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "open_url",
     "inputs": {
      "url": "https://example.com"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "sandbox",
     "op": "is",
     "value": "allow-scripts allow-same-origin allow-forms allow-popups"
    }
   ]
  },
  {
   "id": "N1",
   "title": "Own origin",
   "given": {
    "state": {
     "app_origin": "http://tauri.localhost"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "open_url",
     "inputs": {
      "url": "http://tauri.localhost/"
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
 "id": "VR-HTML-062",
 "title": "New-window links become tabs",
 "state": "current",
 "statement": "On Windows the app turns a loopback target=_blank link in a web tab into a ViewRight web tab, not a detached window.",
 "sources": [
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 92,
   "kind": "doc",
   "says": "loopback new windows reopen as tabs"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 126,
   "kind": "contract",
   "says": "tabs"
  }
 ],
 "platforms": [
  "windows"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Blank target",
   "given": {
    "state": {
     "served_page": "<a target=_blank href=/two>new</a>"
    }
   },
   "when": [
    {
     "as": "r",
     "action": "follow_link",
     "inputs": {
      "file": "http://localhost:3000/",
      "link": "new"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "destination",
     "op": "is",
     "value": "web_tab"
    }
   ]
  }
 ]
}
```

## DevTools

Content only, never the app.

```json requirement
{
 "id": "VR-HTML-070",
 "title": "DevTools only for opened Interactive HTML",
 "state": "current",
 "statement": "The app opens DevTools only for Interactive HTML content; on the app window, Safe HTML and web pages the keys do nothing.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 122,
   "kind": "decision",
   "says": "owner standing rule #109"
  },
  {
   "path": "docs/FEATURES.md",
   "line": 139,
   "kind": "doc",
   "says": "keys work only in an HTML preview"
  },
  {
   "path": "docs/HTML_SECURITY_INVARIANTS.md",
   "line": 74,
   "kind": "doc",
   "says": "none in Safe"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Interactive",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>x</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "interactive",
      "file": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "inspector_open",
     "op": "is",
     "value": true
    }
   ]
  },
  {
   "id": "N1",
   "title": "Shell",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "shell"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "inspector_open",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N2",
   "title": "Safe",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>x</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "safe",
      "file": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "inspector_open",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "N3",
   "title": "Web page",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "web"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "inspector_open",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B1",
   "title": "Safe straight after Interactive",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>x</p>"
     }
    ]
   },
   "when": [
    {
     "as": "o",
     "action": "open_html",
     "inputs": {
      "file": {
       "path": "a.html"
      },
      "mode": "interactive"
     }
    },
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "safe",
      "file": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "inspector_open",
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
 "id": "VR-HTML-071",
 "title": "Inspector is powerless and single",
 "state": "current",
 "statement": "The app's inspector window has no IPC, and there is at most one at a time.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 122,
   "kind": "contract",
   "says": "no IPC"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 95,
   "kind": "contract",
   "says": "one at a time"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "No IPC",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>x</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "interactive",
      "file": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "inspector_has_ipc",
     "op": "is",
     "value": false
    }
   ]
  },
  {
   "id": "B1",
   "title": "Second document replaces it",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>x</p>"
     },
     {
      "name": "b.html",
      "text": "<p>b</p>"
     }
    ]
   },
   "when": [
    {
     "as": "p",
     "action": "press_devtools",
     "inputs": {
      "surface": "interactive",
      "file": {
       "path": "a.html"
      }
     }
    },
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "interactive",
      "file": {
       "path": "b.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "inspector_count",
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
 "id": "VR-HTML-072",
 "title": "Inspector shows the visible page",
 "state": "pending",
 "statement": "The app hosts Interactive HTML in a content webview so the inspector shows the page the user sees (today it opens a second copy).",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 124,
   "kind": "contract",
   "says": "copy window kept; move proposed, deferred #375"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "Runtime state visible",
   "given": {
    "files": [
     {
      "name": "a.html",
      "text": "<!doctype html><meta charset=utf-8><p>x</p>"
     }
    ]
   },
   "when": [
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "interactive",
      "file": {
       "path": "a.html"
      }
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "inspects_visible_page",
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
 "id": "VR-HTML-073",
 "title": "No dead DevTools button",
 "state": "pending",
 "statement": "The app's web preview shows no DevTools control that does nothing.",
 "sources": [
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 66,
   "kind": "contract",
   "says": "dead button on web preview"
  },
  {
   "path": "docs/contracts/html-and-web-preview.md",
   "line": 126,
   "kind": "contract",
   "says": "rule"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "Web tab",
   "given": {},
   "when": [
    {
     "as": "r",
     "action": "press_devtools",
     "inputs": {
      "surface": "web"
     }
    }
   ],
   "expect": [
    {
     "step": "r",
     "observe": "control_shown",
     "op": "is",
     "value": false
    }
   ]
  }
 ]
}
```
