# qa-browser-functional-helpers on @rightkit/qa 0.4.8

Nothing here was run (no install, no build, no test). Every claim below comes from reading
`/Volumes/D/claude/rightkit/packages/qa/src/*.ts`, `package.json`, `CHANGELOG.md`, `README.md` and
the 45 importing scripts. `node --check` passes on the new file.

Caveat on the checkout: `packages/qa/dist` is stale. `dist/cdp.js` has no `onAny`, so the dist in the
repo is not 0.4.8. The published tarball is built by `prepack`, so I verified against `src` only.

## Verification of the eleven agreed items (0.4.8 source)

| Item | Found | Where |
|---|---|---|
| `CdpClient`, `connectCdp(endpoint, { timeout })` | exported; `timeout` default 30 s; also `debug` | `cdp.ts:27,133`; `index.ts:15` |
| `send(method, params, sessionId?, timeoutMs?)` | yes, `timeout = this.timeout` default | `cdp.ts:70` |
| `on(method, listener, sessionId?)` returning unsubscribe | yes, but keyed by session: a root `on` does NOT see child-session events | `cdp.ts:85` |
| any-session mode | not a mode of `on`; a separate method `onAny(method, (params, sessionId) => ...)` | `cdp.ts:97` |
| `close()` without await | sync, idempotent | `cdp.ts:125` |
| page from page-level ws URL | `QaBrowserSession.connectPage(wsUrl, { timeout, debug, allowRemoteHost })` (static, on the session class, not a top-level function); loopback only; runs `Page.enable`, `Page.getFrameTree`, `Runtime.enable`, `Network.enable`, `Page.setLifecycleEventsEnabled` | `page.ts:343,552` |
| `send` with sessionId | `QaPage.send(method, params, { timeout, sessionId })`; a bare number is still the timeout | `page.ts:591` |
| `evaluate` with label | `page.evaluate(expression, { label })`, string expressions only; prefix `"<label>: <message>"`; message is `description ?? value ?? text` | `page.ts:240,763` |
| `waitForFunction` labelled | `{ label, timeout (45 s), pollMs (250) }`; text `Timed out waiting for <label>` (a `TimeoutError`); `Boolean(await ...)` wrap; retries "navigated or closed", "context was destroyed", "Cannot find context" | `page.ts:107-111,819-855` |
| `waitForAnimationFrames(frames = 2)` | yes; integer >= 1 else throws; 100 ms fallback per frame; no label parameter | `page.ts:889` |
| `keyboard.tap` | keyDown then keyUp, no text, no rawKeyDown; sends `key`, `modifiers`, optional `code`, `windowsVirtualKeyCode`; does NOT send `nativeVirtualKeyCode` | `keyboard.ts:103` |
| `mouse.click/doubleClick/drag` | exist, no preceding mouseMoved; `QaMouse` is exported with a public `(send)` constructor, so it works on a raw client, not only on a page | `mouse.ts:73,86,99`; `page.ts:8` |
| `freePortSync()` | exported from `process.ts`, throws on failure | `process.ts:108` |
| `waitForHttp(url, { timeoutMs, intervalMs })` | defaults 120000 / 250; throws `TimeoutError("Timed out waiting for <url>")` | `devserver.ts:330` |
| screenshot to a path | `page.screenshot({ path, returnPath: true })` resolves with the path; leaves `fromSurface` unset | `page.ts:1129-1142` |

Differences from the agreed list that shaped the design:
1. Any-session is `onAny`, not an argument of `on`. The adapter's `on` uses `onAny`, because four scripts
   (`qa-html-interactive`, `qa-html-authoring`, `qa-quality-journeys`, `qa-mdx-consolidation`) enable `Runtime`
   on a child session and then listen on the connection for `Runtime.executionContextCreated`.
2. Rejections from `CdpClient.send` read `CDP: <message>` (no method, no code, no data) and timeouts are
   `TimeoutError("<method> timed out after Nms")` (`cdp.ts:43,77`). The old texts are
   `<method>: <json error>` and `CDP timed out: <method>`.
3. `QaPage` cannot be built on an existing `CdpClient` through public API (client is private, constructor is
   `@internal`, `page.ts:503`). `connectPage` opens its own socket.

## Design

`connect(wsUrl)` returns `{ send, on, close }` over a raw `CdpClient` (`connectCdp`, timeout 15 s). Raw keeps
the old semantics exactly: no domain enables, child sessions, browser endpoints (`browserControl`), `send`
with 3 arguments (`cdp.send(m, p, sessionId)`, 6 uses in 4 scripts) and the 4th `timeoutMs` argument (no script
passes it today; my parse showed trailing commas only). Members used across all scripts: `cdp.send` (about
240), `cdp.on` (17), `cdp.close` (1, plus `browserControl.close`/`send`). Nothing else.

`evaluate`, `waitFor`, `waitForAnimationFrames`, `screenshot` need a `QaPage`. The adapter opens one with
`QaBrowserSession.connectPage` on first use (a second socket to the same page) and closes it with `close()`.
Scripts that only send raw commands stay on one socket.

## Mapping

| Local export | 0.4.8 API used | Residual difference |
|---|---|---|
| `qaArtifactDir` | local | app-specific (env vars) |
| `qaScreenshotDir` | local | app-specific |
| `fail` | local | app-specific |
| `tabCloseRect` | local | app-specific selectors |
| `tabStripState` | local | app-specific selectors |
| `getFreePort` | `freePortSync` (`process.ts:108`) | wrapped so a failure still goes through `fail` (exit 1) instead of an uncaught throw; child has a 10 s timeout |
| `waitForHttp` | `waitForHttp` (`devserver.ts:330`) with `timeoutMs`, `intervalMs: 250` | now rejects non-http(s) URLs up front; throws `TimeoutError` (same text); cancels the response body |
| `waitForPage` | local | no package equivalent: `QaBrowserSession.pages()` needs a browser socket, this reads `/json` to get a page `webSocketDebuggerUrl` |
| `connect` | `connectCdp` (`cdp.ts:133`) + `CdpClient.send/onAny/close` | see "Behaviour differences" below |
| `evaluate` | `page.evaluate(expr, { label })` (`page.ts:763`) | retries a missing context until its deadline (better); runs with the CDP `timeout` param so a script running over 15 s is terminated; main-frame default world chosen from context events; page connection enables Page/Runtime/Network |
| `evaluateJson` | local, over `evaluate` | none |
| `describeLiveNode` | local, over `cdp.send` | behaviour (c) kept; still matches because the translated error text contains "Could not find node with given id" |
| `waitFor` | `page.waitForFunction(expr, { label, timeout, pollMs: 250 })` (`page.ts:819`) | probe now awaited (`Boolean(await ...)`): an expression returning a Promise was always truthy before, now it is waited on; probe errors get `"<label>: "` prefixed by the adapter; per-poll call can run up to the whole 45 s instead of 15 s (see gap 4); timeout is a `TimeoutError` with the same text |
| `waitForAnimationFrames` | `page.waitForAnimationFrames` (`page.ts:889`) | adapter keeps `Math.max(1, Math.floor(n))` and prefixes label on errors; adds a 100 ms-per-frame fallback (old code could hang on a throttled page) |
| `key` | `QaKeyboard.tap` (`keyboard.ts:103`) over the raw send | `nativeVirtualKeyCode` no longer sent (gap 5); `modifiers` must be an integer 0 to 15 |
| `mouseMove` | `QaMouse.move` (`mouse.ts:38`) | now sends `button: "none", buttons: 0` explicitly (same as default) |
| `mouseClick` | `QaMouse.click` (`mouse.ts:73`) | press now carries `buttons: 1`, release `buttons: 0`; before, `buttons` was omitted. Page sees a real held-button state |
| `mouseDoubleClick` | `QaMouse.doubleClick` (`mouse.ts:86`) | same `buttons` note |
| `mouseDrag` | `QaMouse.drag` (`mouse.ts:99`) with `moveDelayMs` | same event shape as before; fewer than 2 points now throws `mouse.drag needs at least two points`; on a failed move the button is released |
| `screenshot` | `page.screenshot({ path, returnPath: true })` (`page.ts:1129`) | none expected: `returnPath` leaves `fromSurface` unset, and the old code never sent it either; same `captureBeyondViewport: false` |

Delegating: 12 of 20 exports (`getFreePort`, `waitForHttp`, `connect`, `evaluate`, `waitFor`,
`waitForAnimationFrames`, `key`, `mouseMove`, `mouseClick`, `mouseDrag`, `mouseDoubleClick`, `screenshot`).
Local: 8 (five agreed, plus `waitForPage`, `evaluateJson` and `describeLiveNode`, the last two being thin
over delegated calls).

## Behaviour differences to know (all in `connect`)

- Behaviour (a) kept: `send(method, params, sessionId, timeoutMs)` defaults 60 s for `Page.navigate`, 15 s
  otherwise, passed explicitly to `CdpClient.send`.
- Behaviour (b) kept in `sendCommand` and `reportHang`: first timeout per connection, not for a child session or
  `Debugger.*`, enables the debugger, pauses, prints the `page_hang_stack` JSON line (or the 5 s note), resumes,
  then rejects `CDP timed out: <method>`. For calls that go through `QaPage` (evaluate, waits, screenshot) the
  package times out internally, so the adapter probes with a 2 s raw `Runtime.evaluate` after any
  `TimeoutError`: a hung page fails the probe, prints the stack and throws `CDP timed out: Runtime.evaluate`
  (original timeout in `cause`); a healthy page answers and the original error is rethrown. The stack is
  captured after the timeout, as before.
- Behaviour (c) kept (`describeLiveNode`).
- Errors from the browser: `<method>: {"message":"..."}`. The JSON `code` is lost (the package drops it).
  Disconnects map to `CDP disconnected: <method>`.
- Listener exceptions are now swallowed by the package (`cdp.ts:106`); before they escaped from the socket
  handler. A QA script with a throwing listener will no longer crash the run.
- `connectCdp` bounds the handshake at 15 s; the old code had no bound.
- `on` returns the unsubscribe function; its value used to be the `Set.delete` boolean. No script uses it.
- `waitFor` default 45 s and 250 ms polling are passed explicitly.

## Remaining gaps for RightKit (wanted signatures)

1. Error detail on rejection: attach `error.method` and `error.cdp = { code, message, data }` in
   `CdpClient`, or accept `connectCdp(url, { errorFormat: "method-json" })` producing
   `<method>: <json error>`. The adapter now rebuilds a partial text.
2. Timeout hook, the place for the hang diagnostic:
   `connectCdp(url, { timeout, timeoutFor?: (method: string, session?: string) => number,
   onTimeout?: (info: { method: string; session?: string; timeoutMs: number }) => void | Promise<void> })`.
   `onTimeout` awaited before the `TimeoutError` rejects; `timeoutFor` supplies 60 s for `Page.navigate`.
   This would delete `reportHang` and the probe.
3. A page on an existing client: `QaBrowserSession.pageFromClient(client: CdpClient, options?)`, or expose
   `page.client` (the `CdpClient`) from `connectPage`. Then `connect` needs one socket, not two.
   Also `connectPage(wsUrl, { enable: false })` to skip the domain enables.
4. Per-poll command cap for waits: `waitForFunction(fn, { label, timeout, pollMs, commandTimeout })`, so a hung
   page fails at 15 s (and reaches `onTimeout`) instead of consuming the whole 45 s wait.
5. `keyboard.tap` option `nativeVirtualKeyCode?: number` (old `key` sent it equal to the Windows code), or
   mirror the Windows code into it.
6. `page.onAny(method, listener)` for QaPage, mirroring `CdpClient.onAny`.
7. A page-target discovery helper: `waitForPageTarget(port: number, { timeoutMs = 60_000, intervalMs = 250 })`
   reading `/json`, returning `{ webSocketDebuggerUrl, url, title, id }`, skipping `chrome://`. This would
   remove `waitForPage`.
8. Optional: `page.waitForAnimationFrames(frames, { label })` and a `label` on `waitForFunction` errors (not
   only timeouts), so the adapter's `withLabel` can go.

## Adoption changes

`package.json` (`devDependencies`, alphabetical):
- add `"@rightkit/qa": "0.4.8"` (pin exact, as `@rightkit/qa-chrome` is at `package.json:153`).
- change `"@rightkit/qa-chrome": "0.1.5"` to `"0.1.6"`: `@rightkit/qa` 0.4.8 depends on exactly 0.1.6
  (`packages/qa/package.json`); keeping 0.1.5 would install both.
- remove `"ws": "^8.21.3"` (package.json:173) and `"@types/ws": "^8.18.1"` (package.json:163). `ws` is imported
  only by this helper (grep over `scripts`, `src`, `tools`); the package uses Node's global `WebSocket`.
  Check `knip` config and the lockfile after removal; a transitive `ws` may remain, which is fine.

`pnpm-workspace.yaml` `minimumReleaseAgeExclude` (0.4.8 and 0.1.6 are both newer than the 7 day window):
- add `'@rightkit/qa@0.4.8'`
- replace `'@rightkit/qa-chrome@0.1.5'` with `'@rightkit/qa-chrome@0.1.6'` (or keep both if anything else
  still resolves 0.1.5).

Not confirmed: whether 0.4.8 and qa-chrome 0.1.6 are published; the task states 0.4.8 is not on npm yet.

## Size

Old file: 378 lines. New file: 319 lines. Of these, the logic that stays local and is not app-specific:
`reportHang` + `sendCommand` + `connect` + `pageOf` + `viaPage` + `withLabel` (about 120 lines), `waitForPage`
(18), `describeLiveNode` (8), `evaluateJson` (3). With gaps 1 to 4 closed it falls to about 150 lines.

## Calls I could not confirm

1. A second DevTools socket on the same page (lazy `connectPage`) in the Chrome-for-Testing flow. Chrome
   allows multiple clients, but I did not run it. Domain enables on the second socket (Page, Runtime, Network)
   should not disturb the first; `Page.javascriptDialogOpening` goes to both, only the first handles it.
2. That `Debugger.paused` still reaches the first socket's root listener while the page is stuck and the second
   socket's `evaluate` is in flight.
3. `page.waitForFunction` with a string expression that carries line comments or leading `const`: the wrapper
   is `async function() { return Boolean(await (\n<expr>\n)); }` (`page.ts:253`), so statements fail where the
   old `Boolean(${expression})` also failed; an expression that used `var` globals via sloppy eval is untested.
4. Effect of dropping `nativeVirtualKeyCode` and adding `buttons` on press for pdf.js, CodeMirror and the
   shortcut tests (48 `key` and 18 `mouseClick` importers).
5. `describeLiveNode` text match after translation (`DOM.describeNode: {"message":"Could not find node with
   given id"}`): derived from `cdp.ts:43`, not observed.
6. The `page_hang_stack` path end to end (the translation, the 5 s wait, resume) and that the probe does not
   print a second stack (`hangReported` is shared, so it should not).
7. Windows: `freePortSync` child and `connectCdp` against the WebView2 page endpoints (`qa-native-host`).
8. That the vendored `perMessageDeflate: false` option has no effect needed: Node's WebSocket negotiates
   compression itself; Chrome's CDP server did not use it with `ws` either.
9. dist contents of the published 0.4.8 tarball (the local dist is stale).
