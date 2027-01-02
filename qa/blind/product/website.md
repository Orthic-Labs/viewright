# Website and hosting

The live site is in another repository. This one keeps a legacy update-manifest function for old installs and the waitlist Worker. The app's current updates use neither.

## Actions

```json actions
[
 {
  "name": "get_manifest",
  "means": "GET viewright.cc/releases/latest.json against a stub update API",
  "inputs": {
   "authorization": "header value or absent",
   "query": "query string",
   "origin": "Origin header",
   "upstream": "what the stub upstream answers",
   "times": "number of requests from one IP"
  },
  "answers": {
   "status": "HTTP status of the last request",
   "allow_origin": "Access-Control-Allow-Origin",
   "upstream_url": "URL the proxy requested",
   "upstream_headers": "header names sent upstream"
  },
  "interface": "http"
 },
 {
  "name": "join_waitlist",
  "means": "POST an email to the waitlist",
  "inputs": {
   "email": "address",
   "origin": "Origin header",
   "times": "requests from one IP"
  },
  "answers": {
   "status": "HTTP status of the last request",
   "stored": "number of stored records",
   "stored_keys": "stored addresses",
   "mails_sent": "confirmation mails",
   "mail_text": "confirmation text"
  },
  "interface": "http"
 },
 {
  "name": "site_page",
  "means": "Fetch a public site page",
  "inputs": {
   "url": "URL"
  },
  "answers": {
   "status": "HTTP status",
   "sha256": "hash of the legal text"
  },
  "interface": "http"
 },
 {
  "name": "privacy_notice",
  "means": "Read the shipped Privacy Notice",
  "inputs": {},
  "answers": {
   "text": "notice text"
  },
  "interface": "internal"
 }
]
```

## Requirements

### VR-WEB-001 Legacy feed without a token

```json requirement
{
 "id": "VR-WEB-001",
 "title": "Legacy feed without a token",
 "state": "current",
 "statement": "GET /releases/latest.json with no Authorization answers 204; a malformed Authorization answers 401.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 53,
   "kind": "contract",
   "says": "status rules"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 153,
   "kind": "doc",
   "says": "kept for old installs"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "no token",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "status",
     "op": "is",
     "value": 204
    }
   ]
  },
  {
   "id": "N1",
   "title": "malformed header",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "authorization": "Basic xyz"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "status",
     "op": "is",
     "value": 401
    }
   ]
  }
 ]
}
```

### VR-WEB-002 Legacy feed forwards upstream

```json requirement
{
 "id": "VR-WEB-002",
 "title": "Legacy feed forwards upstream",
 "state": "current",
 "statement": "With a Bearer token the feed forwards it and the platform to the update API, passes 200, 401 and 403 through and answers 204 for any other status or fetch error.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 53,
   "kind": "contract",
   "says": "forward and mapping"
  },
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 35,
   "kind": "contract",
   "says": "platform now passed on"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "200 passes with platform",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "authorization": "Bearer abc.def.ghi",
      "query": "platform=darwin",
      "upstream": "200 {\"version\":\"1\"}"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "status",
     "op": "is",
     "value": 200
    },
    {
     "step": "g",
     "observe": "upstream_url",
     "op": "contains",
     "value": "platform=darwin"
    },
    {
     "step": "g",
     "observe": "upstream_url",
     "op": "contains",
     "value": "api.orthiclabs.com"
    },
    {
     "step": "g",
     "observe": "upstream_headers",
     "op": "contains",
     "value": "X-ViewRight-App"
    }
   ]
  },
  {
   "id": "P2",
   "title": "403 passes",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "authorization": "Bearer abc.def.ghi",
      "upstream": "403"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "status",
     "op": "is",
     "value": 403
    }
   ]
  },
  {
   "id": "N1",
   "title": "500 becomes 204",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "authorization": "Bearer abc.def.ghi",
      "upstream": "500"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "status",
     "op": "is",
     "value": 204
    }
   ]
  },
  {
   "id": "N2",
   "title": "fetch error becomes 204",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "authorization": "Bearer abc.def.ghi",
      "upstream": "network error"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "status",
     "op": "is",
     "value": 204
    }
   ]
  }
 ]
}
```

### VR-WEB-003 Legacy feed rate limit

```json requirement
{
 "id": "VR-WEB-003",
 "title": "Legacy feed rate limit",
 "state": "current",
 "statement": "The feed allows 120 requests per IP per 10 minutes, then answers 429.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 53,
   "kind": "contract",
   "says": "limit"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "120th allowed",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "times": 120
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "status",
     "op": "is",
     "value": 204
    }
   ]
  },
  {
   "id": "B2",
   "title": "121st refused",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "times": 121
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "status",
     "op": "is",
     "value": 429
    }
   ]
  }
 ]
}
```

### VR-WEB-004 Null and loopback origins are not allowed

```json requirement
{
 "id": "VR-WEB-004",
 "title": "Null and loopback origins are not allowed",
 "state": "current",
 "statement": "The feed never echoes a null or loopback origin in Access-Control-Allow-Origin.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 45,
   "kind": "contract",
   "says": "fix"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "null",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "origin": "null"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "allow_origin",
     "op": "is_not",
     "value": "null"
    }
   ]
  },
  {
   "id": "N2",
   "title": "loopback",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "origin": "http://localhost:5173"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "allow_origin",
     "op": "is_not",
     "value": "http://localhost:5173"
    }
   ]
  },
  {
   "id": "P1",
   "title": "site origin echoed",
   "given": {},
   "when": [
    {
     "as": "g",
     "action": "get_manifest",
     "inputs": {
      "origin": "https://viewright.cc"
     }
    }
   ],
   "expect": [
    {
     "step": "g",
     "observe": "allow_origin",
     "op": "is",
     "value": "https://viewright.cc"
    }
   ]
  }
 ]
}
```

### VR-WEB-005 Waitlist sign-up

```json requirement
{
 "id": "VR-WEB-005",
 "title": "Waitlist sign-up",
 "state": "current",
 "statement": "The waitlist stores a valid address of 5 to 254 characters once, compared without case, from the site's origins only.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 55,
   "kind": "contract",
   "says": "validation, dedupe, origins"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 156,
   "kind": "doc",
   "says": "served"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "stored",
   "given": {},
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "user@example.com",
      "origin": "https://viewright.cc"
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
     "observe": "stored",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "not an address",
   "given": {},
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "not-an-email",
      "origin": "https://viewright.cc"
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
     "observe": "stored",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "N2",
   "title": "foreign origin",
   "given": {},
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "user@example.com",
      "origin": "https://evil.example"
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
     "observe": "stored",
     "op": "is",
     "value": 0
    }
   ]
  },
  {
   "id": "N3",
   "title": "same address in another case",
   "given": {},
   "when": [
    {
     "as": "x",
     "action": "join_waitlist",
     "inputs": {
      "email": "user@example.com",
      "origin": "https://viewright.cc"
     }
    },
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "USER@Example.com",
      "origin": "https://viewright.cc"
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "stored",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "B1",
   "title": "254 characters",
   "given": {},
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.ccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.ddddddddddddddddddddddddddddddddddddddddddddddddddddddddd.com",
      "origin": "https://viewright.cc"
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "stored",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "B2",
   "title": "255 characters",
   "given": {},
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.ccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.dddddddddddddddddddddddddddddddddddddddddddddddddddddddddd.com",
      "origin": "https://viewright.cc"
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "outcome",
     "op": "is",
     "value": "refused"
    }
   ]
  }
 ]
}
```

### VR-WEB-006 Waitlist limits and mail

```json requirement
{
 "id": "VR-WEB-006",
 "title": "Waitlist limits and mail",
 "state": "current",
 "statement": "The waitlist allows 10 requests per IP per hour and sends a confirmation only when a mail key is configured.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 55,
   "kind": "contract",
   "says": "limit and mail"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "B1",
   "title": "11th request refused",
   "given": {},
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "u@example.com",
      "origin": "https://viewright.cc",
      "times": 11
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "status",
     "op": "is",
     "value": 429
    }
   ]
  },
  {
   "id": "P1",
   "title": "mail sent with a key",
   "given": {
    "state": {
     "RESEND_API_KEY": "set"
    }
   },
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "u@example.com",
      "origin": "https://viewright.cc"
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "mails_sent",
     "op": "is",
     "value": 1
    }
   ]
  },
  {
   "id": "N1",
   "title": "no key, stored without mail",
   "given": {
    "state": {
     "RESEND_API_KEY": "unset"
    }
   },
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "u@example.com",
      "origin": "https://viewright.cc"
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "stored",
     "op": "is",
     "value": 1
    },
    {
     "step": "w",
     "observe": "mails_sent",
     "op": "is",
     "value": 0
    }
   ]
  }
 ]
}
```

### VR-WEB-007 Confirmation mail matches the product

```json requirement
{
 "id": "VR-WEB-007",
 "title": "Confirmation mail matches the product",
 "state": "pending",
 "statement": "The waitlist confirmation mail says what is true of the product.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 40,
   "kind": "contract",
   "says": "copy out of date"
  },
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 94,
   "kind": "contract",
   "says": "text matches product state"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "N1",
   "title": "no promise of a future Windows build",
   "given": {
    "state": {
     "RESEND_API_KEY": "set"
    }
   },
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "u@example.com",
      "origin": "https://viewright.cc"
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "mail_text",
     "op": "not_contains",
     "value": "when the Windows build is ready"
    }
   ]
  }
 ]
}
```

### VR-WEB-008 Privacy notice covers the waitlist

```json requirement
{
 "id": "VR-WEB-008",
 "title": "Privacy notice covers the waitlist",
 "state": "pending",
 "statement": "A live form that collects an email names every stored field and processor in the Privacy Notice.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 67,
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
   "title": "waitlist and mail processor named",
   "given": {},
   "when": [
    {
     "as": "n",
     "action": "privacy_notice",
     "inputs": {}
    }
   ],
   "expect": [
    {
     "step": "n",
     "observe": "text",
     "op": "contains",
     "value": "waitlist"
    },
    {
     "step": "n",
     "observe": "text",
     "op": "contains",
     "value": "Resend"
    }
   ]
  }
 ]
}
```

### VR-WEB-009 Legal links serve the accepted text

```json requirement
{
 "id": "VR-WEB-009",
 "title": "Legal links serve the accepted text",
 "state": "pending",
 "statement": "Each public legal address returns the text whose hash the legal manifest records.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 64,
   "kind": "contract",
   "says": "proposed; manifest now lists two documents"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "privacy page",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "site_page",
     "inputs": {
      "url": "https://viewright.cc/privacy/"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "status",
     "op": "is",
     "value": 200
    },
    {
     "step": "s",
     "observe": "sha256",
     "op": "is",
     "value": "45c03df2d5a0e19706a7a5cb03e1a30f6e0a5d6a0d6f808e2336c3026202803a"
    }
   ]
  },
  {
   "id": "N1",
   "title": "third-party page",
   "given": {},
   "when": [
    {
     "as": "s",
     "action": "site_page",
     "inputs": {
      "url": "https://viewright.cc/legal/third-party/"
     }
    }
   ],
   "expect": [
    {
     "step": "s",
     "observe": "status",
     "op": "is",
     "value": 200
    },
    {
     "step": "s",
     "observe": "sha256",
     "op": "is",
     "value": "d03e24cb99a89aae5e78e03dfb636b6053e2bd0aff1d11871914788eaec4a6b7"
    }
   ]
  }
 ]
}
```

### VR-WEB-010 Retiring the legacy web pieces

```json requirement
{
 "id": "VR-WEB-010",
 "title": "Retiring the legacy web pieces",
 "state": "disputed",
 "statement": "The legacy release proxy, checkout redirect and waitlist Worker stay until the hosting move and are removed only on the owner's go.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 99,
   "kind": "contract",
   "says": "never decided; issue closed"
  },
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 60,
   "kind": "contract",
   "says": "neither deleted nor extended"
  },
  {
   "path": "docs/ARCHITECTURE.md",
   "line": 153,
   "kind": "doc",
   "says": "remove when old versions age out"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "question": "When are the manifest proxy and waitlist retired (hosting move, or traffic evidence), and was the removal of functions/api/checkout/intent.ts (no longer in the tree although W1 forbids deletion) approved?",
 "cases": []
}
```

### VR-WEB-011 Stored waitlist addresses are kept

```json requirement
{
 "id": "VR-WEB-011",
 "title": "Stored waitlist addresses are kept",
 "state": "current",
 "statement": "The waitlist store is never deleted; on retirement its addresses are imported with the waitlist-consent flag.",
 "sources": [
  {
   "path": "docs/contracts/website-and-hosting.md",
   "line": 72,
   "kind": "decision",
   "says": "keep, then import"
  }
 ],
 "platforms": [
  "windows",
  "macos"
 ],
 "cases": [
  {
   "id": "P1",
   "title": "earlier sign-up still present after a new one",
   "given": {
    "state": {
     "stored_addresses": [
      "old@example.com"
     ]
    }
   },
   "when": [
    {
     "as": "w",
     "action": "join_waitlist",
     "inputs": {
      "email": "new@example.com",
      "origin": "https://viewright.cc"
     }
    }
   ],
   "expect": [
    {
     "step": "w",
     "observe": "stored",
     "op": "is",
     "value": 2
    },
    {
     "step": "w",
     "observe": "stored_keys",
     "op": "contains",
     "value": "old@example.com"
    }
   ]
  }
 ]
}
```
