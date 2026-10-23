/**
 * Shared fake native host for browser-QA journeys.
 *
 * The browser QA build runs without Tauri, so native-only inputs (OS open/drop, watcher events,
 * session restore, print, updater, broker grants) never arrive. This module installs ONE
 * configurable in-page implementation of the Tauri IPC boundary
 * (`window.__TAURI_INTERNALS__`, `plugin:event|*`, `plugin:window|*`, `plugin:http|*`,
 * `plugin:updater|check`) BEFORE the app boots, so the real shipped native code paths run. The
 * in-page state lives on `window.__nativeHost` (called `n` in `get`/`wait` expressions).
 *
 * Node API (all ESM exports)
 *   installNativeHost(cdp, config?) -> handle   Install for every future navigation of the page.
 *   emit(cdp, event, payload?, {wait = true, timeoutMs = 8000})
 *                                               Deliver a native event; with `wait` it first
 *                                               waits for the app to register a listener.
 *   calls(cdp, filter?)                         Recorded invocations, `{cmd, args, t}`. `filter`
 *                                               is a command name, or `{cmd?, where?}` where
 *                                               `where` is a JS expression over `c` (the call).
 *   count(cdp, cmd)                             Number of recorded invocations of `cmd`.
 *   readHost(cdp, expression, label?)           Evaluate `expression` in the page with `n` bound
 *                                               to the host state; JSON result.
 *   waitHost(cdp, label, expression, timeoutMs?) Poll `expression` (with `n`) until truthy.
 *   gate(cdp, key, skip = 0) / release(cdp, key) Stall / release a gated call (see "Gates").
 *   seedStorage(cdp, entries)                   `{key: string|object|null}` -> localStorage
 *                                               (objects are JSON-stringified, null removes).
 *   handle = { origin, config, dispose, uninstall, launch(url?, extraStorage?), seed(), get, wait, emit, calls,
 *              count, gate, release }
 *                                               `dispose`/`uninstall` remove the script, Fetch
 *                                               interception and dialog handler. `launch(url)`
 *                                               seeds `config.localStorage`, navigates (relative
 *                                               to origin) and waits for the host to be attached
 *                                               to a rendered app.
 *
 * Config keys (all optional; JSON-serialisable)
 *   platform         Informational label kept on the host (`n.platform`).
 *   localStorage     `{key: string|object|null}` seeded by `handle.seed()` / `launch()`.
 *   files            `{path: text}` virtual disk for read/write/fingerprint/grant/watch.
 *   binaries         `{path: base64 | data: URL}` stream bytes (PDF/DOCX/image) served through
 *                    the intercepted stream URL; also count as existing files.
 *   assets           `{rel: dataUrlOrText}` answers for `read_relative_asset`.
 *   directories      `{dirPath: {entries: [...], truncated?: bool}}` answers for `explorer_list_dir`;
 *                    `entries` is the folder's full contents (more than 5000 are capped like explorer.rs).
 *   lastViews        `{path: view}` returned as `last_view` by `read_document`.
 *   initialPaths     Paths returned by `initial_open_paths` (launch / OS-open queue).
 *   openQueue        Values shifted by each `open_file_dialog`; then `dialogPath` (default null).
 *   dialogPath, savePath   Dialog results (mutable at runtime: `n.dialogPath = ...`).
 *   session          Value returned by `load_session`; saved tabs land in `n.sessionSaves`.
 *   setupRecovery    Initial setup-recovery snapshot (saves land in `n.setupSaves`).
 *   settings         `{key: value}` native settings mirror for `settings_get` / `settings_set`.
 *   grants           `{handle: path}` for `grant_known_file_token` (default: the handle itself).
 *   recents          Value for `list_recent`.
 *   clipboard        Value for `rk_shell_clipboard_item` (default `{kind: "none"}`; `{kind: "empty"}` is mapped to `none`).
 *   updater          Value returned by `plugin:updater|check`.
 *   http             `[{match, status?, json?}]` routes for `plugin:http|*` (substring of URL).
 *   responses        `{cmd: spec}` declarative answers. A spec is a value, or one of
 *                    `{__seq: [spec...]}` (successive calls, last repeats),
 *                    `{__after: cmd, before, after}`, `{__error: value}` (throws),
 *                    `{__pending: name}` (resolved by `n.pending[name](value)`).
 *   commands         `{cmd: "(args, host, next) => result"}` JS function SOURCE strings; may be
 *                    async, may throw, `next(args)` runs the built-in/response behaviour.
 *                    This is the extension point: a journey adds or overrides any native command
 *                    without editing this file.
 *   gates            Keys armed at boot (see "Gates"), e.g. `["grant:abc", "cmd:load_session"]`.
 *   failWebviewPrint, failNativePrint   Make the matching print command throw.
 *   failUnlistenEvents  Events whose `unregisterListener` throws.
 *   expectedErrors   Substrings of `console.error` lines the product may emit; they are recorded
 *                    in `n.expectedErrors` and hidden from the runner's console-error check.
 *   gateFrames       Model a hidden native webview: requestAnimationFrame is queued until the
 *                    app calls `plugin:window|show`. With `rafSuspended` it is never released.
 *   trace            Record selected-tab/restoring transitions in `n.trace`.
 *   autoAcceptDialogs  Auto-accept `alert/confirm/beforeunload` dialogs.
 *   streams          Set false to skip stream-URL interception. `streamFallback`
 *                    `{base64, contentType}` answers streams that have no `binaries` entry.
 *   ocr              `{available?, error?, lines?}` OCR double. `ocr_page` returns `lines` (default:
 *                    two lines) or rejects with the string `error`; `n.ocr` changes both at runtime.
 *                    `n.ocr.requests` lists each PNG's `{bytes, width, height}`.
 *
 * Gates: `n.gate(key, skip)` makes matching calls wait until `n.release(key)`. Keys are
 * `cmd:<command>` (every call of it, after `skip` calls), `read:<path>`, `asset:<rel>`,
 * `grant:<handle>`. `n.waiting(key)` counts calls currently stalled.
 *
 * Built-in commands: settings_get/set, open/save dialogs, read_document, write_document,
 * write_document_base64, file_fingerprint, initial_open_paths, persistence_status, watch_file(s), revoke_path,
 * grant_known_file_token, open_linked_document, regrant_saved_target, grant_relative_file,
 * read_relative_script/asset, save/commit/rollback_markdown_asset, load/save_session,
 * setup recovery, list_* / explorer_*, rightkit_license_status/refresh/deactivate, rightkit_update_check, rk_shell_open_external, print commands,
 * native_pdf_*, plugin:event|listen/unlisten, plugin:updater|check, plugin:window|*,
 * plugin:http|*, ocr_available / ocr_page. Unknown commands return null and are listed in `n.unknown`.
 *
 * Useful in-page state (`n.*`): calls, files, mtimes, writes, byteWrites, binaries, watched,
 * revoked, windowCalls, order, events, listenCount, unlistened, unregisterAttempts, printed,
 * printSnapshots, nativePdf, external, sessionSaves, setupSaves, saveDialogs, unknown, destroyed,
 * trace, pending, writeFails, printFails, previewOpens, lastPreview, plus helpers emit, writeDisk,
 * touch, sha, count, listening, gate, release, waiting, releaseSession().
 */
import {
  evaluate,
  evaluateJson,
  evaluateOnNewDocument,
  interceptRequests,
  onDialog,
  pageNavigate,
  waitFor,
} from "./qa-browser-functional-helpers.mjs";

/** Unlicensed LicenseView, the native default (field names per @rightkit/license 0.3.0 `LicenseView`). */
export const LICENSE_VIEW_UNLICENSED = Object.freeze({
  mode: "configured", status: "none", lifecycle: "unlicensed", tier: null, features: [],
  kind: null, stage: null, validUntil: null, confirmationDueAt: null, staleSince: null,
  licenseIdSuffix: null, busy: false, unresolved: false, revisionState: "none", message: "none",
});

/** explorer_list_dir answer, mirroring explorer.rs: `listing` holds a folder's full contents and more
 *  than 5000 entries are cut to the first 5000 (`truncated`). `keep` is one child NAME the cut must
 *  not drop; it is appended after the page, as the backend does. Injected into the page as source. */
function listDirAnswer(listing, keep) {
  if (!listing) return { entries: [], truncated: false };
  const all = listing.entries ?? [];
  const name =
    typeof keep === "string" && keep !== "" && !keep.includes("..") && !/[\\/]/.test(keep)
      ? keep
      : null;
  if (all.length <= 5000 && name === null) return listing;
  const page = all.slice(0, 5000);
  const named = name === null ? undefined : all.slice(5000).find((e) => e.name === name);
  return {
    entries: named ? [...page, named] : page,
    truncated: Boolean(listing.truncated) || all.length > 5000,
  };
}
export const LIST_DIR_ANSWER_SOURCE = listDirAnswer.toString();

/** `ocr_page` answer by default: two lines in the native contract's shape (text, a top-left box
 *  normalized to the page image, and a null confidence as Windows reports it). */
const DEFAULT_OCR_LINES = [
  {
    text: "Scanned line one",
    rect: { x: 0.125, y: 0.125, width: 0.5, height: 0.0625 },
    confidence: null,
  },
  {
    text: "Second scanned line",
    rect: { x: 0.125, y: 0.25, width: 0.375, height: 0.0625 },
    confidence: null,
  },
];

const HOST_SOURCE = (config) => `(() => {
  const LICENSE_VIEW_UNLICENSED = ${JSON.stringify(LICENSE_VIEW_UNLICENSED)};
  const listDirAnswer = ${LIST_DIR_ANSWER_SOURCE};
  if (window.__nativeHost) return;
  const config = ${JSON.stringify(config)};
  const pngSize = (bytes) => {
    const view = ArrayBuffer.isView(bytes)
      ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : new DataView(bytes);
    const isPng = view.byteLength >= 24 && view.getUint32(0) === 0x89504e47;
    return {
      bytes: view.byteLength,
      width: isPng ? view.getUint32(16) : null,
      height: isPng ? view.getUint32(20) : null,
    };
  };
  const host = (window.__nativeHost = {
    platform: config.platform || null,
    calls: [],
    files: { ...(config.files || {}) },
    binaries: { ...(config.binaries || {}) },
    assets: { ...(config.assets || {}) },
    mtimes: {},
    writes: [],
    byteWrites: [],
    windowCalls: [],
    revoked: [],
    watched: [],
    events: new Map(),
    callbacks: new Map(),
    unlistened: [],
    listenCount: {},
    unregisterAttempts: {},
    initialPaths: config.initialPaths || [],
    openQueue: [...(config.openQueue || [])],
    dialogPath: config.dialogPath ?? null,
    siteRootChoice: config.siteRootChoice ?? null,
    savePath: config.savePath ?? null,
    saveDialogs: 0,
    session: config.session || [],
    sessionSaves: [],
    setupRecovery: config.setupRecovery || null,
    setupSaves: [],
    clipboard: config.clipboard || { kind: "none" },
    updater: config.updater ?? null,
    updaterChecks: 0,
    settings: { ...(config.settings || {}) },
    grants: config.grants || {},
    recents: config.recents || [],
    order: [],
    destroyed: 0,
    unknown: [],
    printed: 0,
    printSnapshots: [],
    nativePdf: [],
    external: [],
    expectedErrors: [],
    trace: [],
    pending: {},
    pendingResolvers: {},
    responseState: {},
    http: {},
    gates: new Map(),
    seq: 1,
    nextEventId: 1,
    writeFails: false,
    printFails: false,
    previewOpens: false,
    lastPreview: undefined,
    visible: false,
    // OCR double. error is the rejection string the native command would return (a String), and
    // requests records each ocr_page PNG (its size and IHDR dimensions); both are per-journey.
    ocr: { available: true, error: null, lines: ${JSON.stringify(DEFAULT_OCR_LINES)}, ...(config.ocr || {}), requests: [] },
  });
  const now = () => Math.round(performance.now());
  const fileError = (path) => ({ code: "file_not_found", message: "File not found: " + path });
  const exists = (path) => host.files[path] !== undefined || host.binaries[path] !== undefined;
  const ext = (path) => (path.split(".").pop() || "").toLowerCase();
  const isStream = (path) => ["pdf", "docx", "png", "jpg", "jpeg", "webp"].includes(ext(path));
  const sibling = (docPath, rel) =>
    docPath.slice(0, Math.max(docPath.lastIndexOf("\\\\"), docPath.lastIndexOf("/")) + 1) + rel.replace(/^\\.[\\\\/]/, "");

  host.touch = (path) => { host.mtimes[path] = (host.mtimes[path] || 1000) + 1; };
  host.writeDisk = (path, content) => { host.files[path] = content; host.touch(path); };
  host.sha = (path) => "sha-" + path + "-" + (host.mtimes[path] || 1000);
  host.count = (cmd) => host.calls.filter((c) => c.cmd === cmd).length;
  // OS-opened files reach the renderer as the shell's open-paths event ({ paths }). The scenarios
  // keep talking about the app's logical "open-file" (one path); the host maps it onto that event.
  const SHELL_OPEN_PATHS = "rightkit-shell://open-paths";
  host.listening = (event) => {
    const wire = event === "open-file" ? SHELL_OPEN_PATHS : event;
    return [...host.events.values()].some((e) => e.event === wire);
  };
  host.emit = (event, payload) => {
    if (event === "open-file") {
      event = SHELL_OPEN_PATHS;
      payload = { paths: [payload] };
    }
    host.calls.push({ cmd: "EMIT " + event, args: payload, t: now() });
    for (const [id, entry] of host.events) {
      if (entry.event !== event) continue;
      const callback = host.callbacks.get(entry.handler);
      if (callback) callback({ event, id, payload });
    }
  };
  host.gate = (key, skip = 0) => {
    let release;
    const promise = new Promise((resolve) => { release = resolve; });
    host.gates.set(key, { promise, release, skip, waiting: 0 });
  };
  host.release = (key) => {
    host.calls.push({ cmd: "RELEASE " + key, args: null, t: now() });
    host.gates.get(key)?.release();
    host.gates.delete(key);
  };
  host.waiting = (key) => host.gates.get(key)?.waiting ?? 0;
  host.releaseSession = () => host.release("cmd:load_session");
  for (const key of config.gates || []) host.gate(key);
  const gated = async (key) => {
    const entry = host.gates.get(key);
    if (!entry) return;
    if (entry.skip > 0) { entry.skip--; return; }
    entry.waiting++;
    await entry.promise;
  };

  if ((config.expectedErrors || []).length) {
    const realError = console.error.bind(console);
    console.error = (...args) => {
      const line = args.map(String).join(" ");
      if (config.expectedErrors.some((expected) => line.includes(expected))) {
        host.expectedErrors.push(line);
        return;
      }
      realError(...args);
    };
  }
  if (config.gateFrames) {
    // A hidden (not-yet-shown) native webview never schedules animation frames; model that so the
    // window reveal cannot be rescued by an early rAF-driven bridge call.
    const realFrame = window.requestAnimationFrame.bind(window);
    const queued = [];
    window.requestAnimationFrame = (callback) => {
      if (host.visible && !config.rafSuspended) return realFrame(callback);
      queued.push(callback);
      return queued.length;
    };
    host.onShow = () => {
      if (host.visible) return;
      host.visible = true;
      if (!config.rafSuspended) for (const callback of queued.splice(0)) realFrame(callback);
    };
  }
  if (config.trace) {
    let last = "";
    const record = () => {
      const selected = document.querySelector('[data-vr-tab-path][aria-selected="true"]');
      const restoring = !!document.querySelector('[data-testid="restoring-session"]');
      const entry = (selected ? selected.dataset.vrTabPath : "-") + "|" + (restoring ? "restoring" : "");
      if (entry !== last) { last = entry; host.trace.push(entry); }
    };
    const start = () =>
      new MutationObserver(record).observe(document.documentElement, {
        subtree: true, childList: true, attributes: true, attributeFilter: ["aria-selected"],
      });
    if (document.documentElement) start();
    else document.addEventListener("DOMContentLoaded", start);
  }

  const pick = (spec, cmd) => {
    if (spec && typeof spec === "object" && "__seq" in spec) {
      const index = host.responseState[cmd] ?? 0;
      host.responseState[cmd] = index + 1;
      return pick(spec.__seq[Math.min(index, spec.__seq.length - 1)], cmd);
    }
    if (spec && typeof spec === "object" && "__after" in spec) {
      const done = host.calls.some((c) => c.cmd === spec.__after);
      return pick(done ? spec.after : spec.before, cmd);
    }
    if (spec && typeof spec === "object" && "__error" in spec) throw spec.__error;
    if (spec && typeof spec === "object" && "__pending" in spec) {
      const name = spec.__pending;
      definePending(name);
      return new Promise((resolve) => { (host.pendingResolvers[name] ||= []).push(resolve); });
    }
    return spec;
  };
  const definePending = (name) => {
    host.pending[name] ||= (value) =>
      (host.pendingResolvers[name] ||= []).splice(0).forEach((resolve) => resolve(value));
  };
  for (const spec of Object.values(config.responses || {}))
    if (spec && typeof spec === "object" && spec.__pending) definePending(spec.__pending);
  const rawDocument = (path) => {
    const binary = host.binaries[path] !== undefined;
    const content = binary ? "" : host.files[path];
    if (content === undefined && !binary) throw fileError(path);
    return {
      path,
      content,
      encoding: "UTF-8",
      mtime_ms: host.mtimes[path] || 1000,
      size: typeof content === "string" ? content.length : 0,
      source_sha256: host.sha(path),
      last_view: config.lastViews ? config.lastViews[path] : undefined,
      stream_token: isStream(path) ? "tok:" + path : undefined,
    };
  };
  const bytes = (text) => [...new TextEncoder().encode(text)];
  const pdfState = (owner) => ({
    owner, page: 1, numPages: 2, scale: 1, fit: "width", rotation: 0, panel: null,
    locked: false, hasOutline: false, outline: [],
  });
  const pdfCall = (cmd, args, extra) => host.nativePdf.push({ cmd, owner: args.owner, path: args.path, ...extra });

  const builtins = {
    // The settings document key answers { value, revision } when asked with revision, and a write
    // is a compare-and-swap on that revision (merge applies a top-level patch), like the native store.
    settings_get: ({ key, withRevision }) => {
      const value = host.settings[key] ?? null;
      if (!withRevision) return value;
      return { value, revision: (host.settingsRevisions ??= {})[key] ?? 0 };
    },
    settings_set: ({ key, value, expectedRevision, merge }) => {
      const revisions = (host.settingsRevisions ??= {});
      if (expectedRevision == null && merge == null) { host.settings[key] = value; return null; }
      const current = revisions[key] ?? 0;
      if (expectedRevision != null && expectedRevision !== current) {
        throw { code: "write_conflict", message: "settings revision conflict" };
      }
      let next = value;
      if (merge) {
        const doc = host.settings[key] ? JSON.parse(host.settings[key]) : {};
        for (const [k, v] of Object.entries(JSON.parse(value))) { if (v === null) delete doc[k]; else doc[k] = v; }
        next = JSON.stringify(doc);
      }
      host.settings[key] = next;
      revisions[key] = current + 1;
      return { value: next, revision: revisions[key] };
    },
    open_file_dialog: () => (host.openQueue.length ? host.openQueue.shift() : host.dialogPath),
    save_file_dialog: () => { host.saveDialogs += 1; return host.savePath; },
    read_document: async ({ path }) => {
      await gated("read:" + path);
      host.order.push("read:" + path);
      return rawDocument(path);
    },
    write_document: ({ path, content, expectedSourceSha256, encoding }) => {
      if (host.writeFails) throw { code: "write_failed", message: "Disk refused the write" };
      host.writeDisk(path, content);
      host.writes.push({ path, content, expected: expectedSourceSha256 });
      return { encoding: encoding || "UTF-8", source_sha256: host.sha(path) };
    },
    write_document_base64: ({ path, contentBase64 }) => {
      host.touch(path);
      host.byteWrites.push({ path, base64: contentBase64 });
      host.binaries[path] = contentBase64;
      return null;
    },
    file_fingerprint: ({ path }) => {
      if (!exists(path)) throw fileError(path);
      return { mtime_ms: host.mtimes[path] || 1000, size: String(host.files[path] ?? "").length };
    },
    initial_open_paths: () => { host.order.push("initial-path-drain"); return host.initialPaths; },
    persistence_status: () => ({ degraded: false }),
    watch_file: ({ path }) => { host.watched.push([path]); return null; },
    watch_files: ({ paths }) => { host.watched.push(paths); return null; },
    revoke_path: ({ path }) => { host.revoked.push(path); return null; },
    grant_known_file_token: async (args) => {
      await gated("grant:" + args.token);
      return host.grants[args.token] ?? args.token;
    },
    open_linked_document: ({ target }) => { host.order.push("link:" + target); return target; },
    regrant_saved_target: ({ path }) => { host.order.push("regrant:" + path); return path; },
    choose_site_root: ({ docPath }) => {
      host.order.push("choose-site-root:" + docPath);
      return host.siteRootChoice ?? null;
    },
    grant_relative_file: ({ docPath, rel }) => {
      const target = sibling(docPath, rel);
      return exists(target) ? target : null;
    },
    read_relative_script: ({ docPath, rel }) => {
      const target = sibling(docPath, rel);
      if (host.files[target] === undefined) throw fileError(target);
      return host.files[target];
    },
    read_relative_asset: async ({ rel }) => {
      await gated("asset:" + rel);
      return host.assets[rel] ?? null;
    },
    save_markdown_asset: ({ req }) => ({
      relativePath: "assets/" + req.hintName,
      absolutePath: "D:\\\\assets\\\\" + req.hintName,
      reusedExisting: false,
      byteLength: 4,
      rollbackToken: "rollback-" + req.hintName,
    }),
    commit_markdown_asset: () => true,
    rollback_markdown_asset: () => true,
    rk_shell_clipboard_item: () => (host.clipboard?.kind === "empty" ? { kind: "none" } : host.clipboard),
    load_session: () => host.session,
    purge_user_paths: () => {
      host.recents = [];
      host.session = [];
      host.purgeCalls = (host.purgeCalls ?? 0) + 1;
      return null;
    },
    save_session: ({ tabs }) => { host.sessionSaves.push(tabs); return null; },
    rk_shell_recovery_save: ({ snapshot }) => {
      host.setupSaves.push(snapshot);
      host.setupRecovery = snapshot;
      return null;
    },
    rk_shell_recovery_load: () => host.setupRecovery,
    rk_shell_recovery_clear: () => { host.setupRecovery = null; return null; },
    list_recent: () => host.recents,
    list_pins: () => [],
    is_pinned_path: () => false,
    list_system_fonts: () => [],
    list_sibling_images: () => [],
    explorer_locations: () => [],
    explorer_list_dir: ({ dir, keep }) => listDirAnswer((config.directories || {})[dir], keep),
    // Shell licence/update commands answer LicenseView / UpdateCheckView-shaped payloads
    // (@rightkit/license 0.3.0, @rightkit/app-update/native). Default: unlicensed, nothing to update.
    rightkit_license_status: () => LICENSE_VIEW_UNLICENSED,
    rightkit_license_refresh: () => ({ view: LICENSE_VIEW_UNLICENSED, outcome: "noCredential" }),
    rightkit_license_deactivate: () => LICENSE_VIEW_UNLICENSED,
    rightkit_update_check: () => ({
      available: false, eligible: false, refusal: "none", checkedAt: Date.now(), fresh: true,
    }),
    rk_shell_open_external: (args) => { host.external.push(args); return null; },
    edit_image_external: ({ path }) => { host.external.push({ editImage: path }); return null; },
    rk_shell_print: () => {
      host.printed += 1;
      const printHost = document.querySelector("[data-vr-print-host]");
      host.printSnapshots.push(printHost ? printHost.innerHTML : null);
      if (host.printFails || config.failWebviewPrint) throw new Error("native printer unavailable");
      return true;
    },
    open_print_preview_window: ({ payload }) => { host.lastPreview = payload; return host.previewOpens; },
    native_pdf_open: (args) => { pdfCall("native_pdf_open", args); return pdfState(args.owner); },
    native_pdf_update: (args) => { pdfCall("native_pdf_update", args); return pdfState(args.owner); },
    native_pdf_state: (args) => { pdfCall("native_pdf_state", args); return pdfState(args.owner); },
    native_pdf_close: (args) => { pdfCall("native_pdf_close", args, { reason: args.reason }); return null; },
    native_pdf_suspend: (args) => { pdfCall("native_pdf_suspend", args, { reason: args.reason }); return null; },
    native_pdf_find: () => ({ count: 0, activeIndex: null }),
    native_pdf_print: (args) => {
      host.nativePdf.push({ cmd: "native_pdf_print", owner: args.owner });
      if (config.failNativePrint) throw new Error("native printer unavailable");
      return true;
    },
    // Absent backend is modelled by config.ocr.available === false; anything else reports present.
    ocr_available: () => host.ocr.available !== false,
    ocr_page: (png) => {
      host.ocr.requests.push(pngSize(png));
      if (host.ocr.error !== null) throw host.ocr.error;
      return host.ocr.lines;
    },
    "plugin:event|listen": (args) => {
      const id = host.nextEventId++;
      host.events.set(id, { event: args.event, handler: args.handler });
      const logical = args.event === SHELL_OPEN_PATHS ? "open-file" : args.event;
      host.listenCount[logical] = (host.listenCount[logical] || 0) + 1;
      host.order.push("listen:" + logical);
      return id;
    },
    "plugin:event|unlisten": (args) => {
      host.unlistened.push(args.event);
      host.events.delete(args.eventId);
      return null;
    },
    "plugin:updater|check": () => { host.updaterChecks += 1; return host.updater; },
    "plugin:window|destroy": () => {
      host.destroyed += 1;
      host.order.push("window:destroy");
      host.windowCalls.push({ cmd: "destroy" });
      return null;
    },
    "plugin:http|fetch": (args) => {
      const rid = 100 + Object.keys(host.http).length;
      host.http[rid] = { ...args.clientConfig, reads: 0 };
      return rid;
    },
    "plugin:http|fetch_send": (args) => {
      const request = host.http[args.rid];
      const route = (config.http || []).find((entry) => request.url.includes(entry.match));
      request.route = route ?? null;
      return {
        status: route?.status ?? 404, statusText: route ? "OK" : "Not Found", url: request.url,
        headers: [["content-type", "application/json"]], rid: args.rid,
      };
    },
    "plugin:http|fetch_read_body": (args) => {
      const request = host.http[args.rid];
      request.reads += 1;
      return request.reads === 1 ? [...bytes(JSON.stringify(request.route?.json ?? {})), 0] : [1];
    },
    "plugin:http|fetch_cancel": () => null,
    "plugin:http|fetch_cancel_body": () => null,
  };
  const windowCommand = (cmd, args) => {
    const name = cmd.slice("plugin:window|".length);
    if (name === "show") host.onShow?.();
    host.windowCalls.push({ cmd: name, args });
    host.order.push("window:" + name);
    if (["is_maximized", "is_fullscreen", "is_resizable"].includes(name)) return false;
    if (name === "scale_factor") return 1;
    if (name === "inner_size" || name === "outer_size") return { width: 1100, height: 750 };
    return null;
  };
  const overrides = {};
  for (const [cmd, source] of Object.entries(config.commands || {}))
    overrides[cmd] = new Function("return (" + source + ")")();

  const builtinFor = async (cmd, args) => {
    if (cmd in (config.responses || {})) return pick(config.responses[cmd], cmd);
    if (builtins[cmd]) return builtins[cmd](args);
    if (cmd.startsWith("plugin:window|")) return windowCommand(cmd, args);
    host.unknown.push(cmd);
    return null;
  };
  async function handle(cmd, args) {
    // The shell's open-paths gate keeps its historic fake-host name (handler, gates, call counts).
    if (cmd === "rk_shell_open_paths_ready") cmd = "initial_open_paths";
    host.calls.push({ cmd, args, t: now() });
    await gated("cmd:" + cmd);
    const result = overrides[cmd]
      ? await overrides[cmd](args, host, (nextArgs = args) => builtinFor(cmd, nextArgs))
      : await builtinFor(cmd, args);
    return result === undefined ? null : result;
  }

  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener(event, id) {
      host.events.delete(id);
      host.unregisterAttempts[event] = (host.unregisterAttempts[event] || 0) + 1;
      if ((config.failUnlistenEvents || []).includes(event)) throw new Error("listener already gone");
    },
  };
  window.__TAURI_INTERNALS__ = {
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { label: "main", windowLabel: "main" },
      windows: [{ label: "main" }],
      webviews: [{ label: "main", windowLabel: "main" }],
    },
    transformCallback(callback, once) {
      const id = host.seq++;
      host.callbacks.set(id, once ? (...args) => { host.callbacks.delete(id); return callback(...args); } : callback);
      return id;
    },
    unregisterCallback(id) { host.callbacks.delete(id); },
    convertFileSrc(handle) {
      const path = handle.startsWith("tok:") ? handle.slice(4) : handle;
      // Served through CDP Fetch interception (see installNativeHost).
      return location.origin + "/__native_stream__/" + encodeURIComponent(path);
    },
    invoke(cmd, args, opts) {
      // Raw-body DOCX save: rebuild the legacy {path, contentBase64} shape the doubles record.
      if (cmd === "write_document_base64" && args && !("path" in args)) {
        const hex = opts?.headers?.["x-viewright-path-hex"] || "";
        const path = new TextDecoder().decode(
          Uint8Array.from(hex.match(/../g) || [], (h) => parseInt(h, 16)),
        );
        const bin = Array.from(new Uint8Array(args.buffer ?? args), (b) => String.fromCharCode(b)).join("");
        args = { path, contentBase64: btoa(bin) };
      }
      return Promise.resolve().then(() => handle(cmd, args || {}));
    },
  };
})();`;

const MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};
const mimeFor = (path) => MIME[path.split(".").pop().toLowerCase()] ?? "application/octet-stream";
const STREAM_MARK = "/__native_stream__/";
const hostExpression = (expression) => `(()=>{const n=window.__nativeHost;return ${expression}})()`;

export const readHost = (cdp, expression, label = "native host state") =>
  evaluateJson(cdp, label, hostExpression(expression));

export const waitHost = (cdp, label, expression, timeoutMs) =>
  waitFor(cdp, label, hostExpression(expression), timeoutMs);

export const count = (cdp, cmd) => readHost(cdp, `n.count(${JSON.stringify(cmd)})`, `count ${cmd}`);

export const calls = (cdp, filter) => {
  const { cmd, where } = typeof filter === "string" ? { cmd: filter } : (filter ?? {});
  const tests = [
    cmd === undefined ? "true" : `c.cmd===${JSON.stringify(cmd)}`,
    where === undefined ? "true" : `(${where})`,
  ].join("&&");
  return readHost(cdp, `n.calls.filter(c=>${tests})`, `calls ${cmd ?? "*"}`);
};

/** Deliver a native event. With `wait` (default) the app is given time to register a listener. */
export const emit = (cdp, event, payload, { wait = true, timeoutMs = 8000 } = {}) =>
  evaluate(
    cdp,
    "emit native event",
    `new Promise((resolve,reject)=>{const n=window.__nativeHost;const event=${JSON.stringify(event)};const deadline=Date.now()+${timeoutMs};const tick=()=>{if(${wait ? "!n.listening(event)" : "false"}){if(Date.now()>deadline)reject(new Error('no live listener for '+event));else setTimeout(tick,5);}else{n.emit(event,${JSON.stringify(payload ?? null)});resolve(true);}};tick();})`,
  );

export const gate = (cdp, key, skip = 0) =>
  readHost(cdp, `(n.gate(${JSON.stringify(key)},${skip}),true)`, `gate ${key}`);

export const release = (cdp, key) =>
  readHost(cdp, `(n.release(${JSON.stringify(key)}),true)`, `release ${key}`);

/** Seed `{key: string|object|null}` into localStorage (objects are JSON-stringified). */
export async function seedStorage(cdp, entries) {
  const lines = Object.entries(entries).map(([name, value]) =>
    value === null
      ? `localStorage.removeItem(${JSON.stringify(name)});`
      : `localStorage.setItem(${JSON.stringify(name)},${JSON.stringify(typeof value === "string" ? value : JSON.stringify(value))});`,
  );
  if (lines.length) await evaluate(cdp, "seed storage", `(()=>{${lines.join("")}})()`);
}

/** Attach the fake native host to every future navigation of this page. */
export async function installNativeHost(cdp, config = {}) {
  const origin = await evaluateJson(cdp, "app origin", "location.origin");
  const script = await evaluateOnNewDocument(cdp, HOST_SOURCE(config));
  const offs = [];
  if (config.autoAcceptDialogs) offs.push(await onDialog(cdp, () => true));
  let interception;
  if (config.streams !== false) {
    interception = await interceptRequests(
      cdp,
      [{ urlPattern: `*${STREAM_MARK}*` }],
      (request) =>
        serveStream(cdp, config, request).catch((error) =>
          console.log(JSON.stringify({ event: "native_stream_failed", message: String(error) })),
        ),
    );
  }
  const handle = {
    origin,
    config,
    seed: () => seedStorage(cdp, config.localStorage ?? {}),
    async launch(url = "", storage = {}) {
      await handle.seed();
      await seedStorage(cdp, storage);
      await pageNavigate(cdp, /^https?:/.test(url) ? url : `${origin}/${url}`);
      await waitFor(
        cdp,
        "native host attached to a rendered app",
        `!!window.__nativeHost&&!!document.getElementById('root')?.children.length`,
        30_000,
      );
    },
    get: (expression, label) => readHost(cdp, expression, label),
    wait: (label, expression, timeoutMs) => waitHost(cdp, label, expression, timeoutMs),
    emit: (event, payload, options) => emit(cdp, event, payload, options),
    calls: (filter) => calls(cdp, filter),
    count: (cmd) => count(cdp, cmd),
    gate: (key, skip) => gate(cdp, key, skip),
    release: (key) => release(cdp, key),
    async dispose() {
      for (const off of offs) off();
      await interception?.stop();
      await script.remove().catch(() => {});
    },
  };
  handle.uninstall = handle.dispose;
  return handle;
}

async function serveStream(cdp, config, request) {
  const path = decodeURIComponent(new URL(request.url).pathname.replace(STREAM_MARK, ""));
  const stored = await evaluateJson(
    cdp,
    "stream bytes",
    `(()=>{const n=window.__nativeHost;return n.binaries[${JSON.stringify(path)}]??null})()`,
  );
  const fallback = config.streamFallback;
  if (stored === null && !fallback) {
    return { action: "fail", errorReason: "NameNotResolved" };
  }
  const encoded = stored ?? fallback.base64;
  const contentType = stored === null ? fallback.contentType : mimeFor(path);
  const bytes = Buffer.from(/^data:/.test(encoded) ? encoded.split(",")[1] : encoded, "base64");
  const range = /bytes=(\d+)-(\d*)/.exec(request.headers.Range ?? request.headers.range ?? "");
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
  const slice = bytes.subarray(start, end + 1);
  return {
    action: "fulfill",
    status: range ? 206 : 200,
    headers: {
      "content-type": contentType,
      "access-control-allow-origin": "*",
      "accept-ranges": "bytes",
      "content-length": String(slice.length),
      ...(range ? { "content-range": `bytes ${start}-${end}/${bytes.length}` } : {}),
    },
    body: slice,
  };
}
