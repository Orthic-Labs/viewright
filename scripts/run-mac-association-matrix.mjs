#!/usr/bin/env node
// Contract 15 native A–E harness.
//
// Default mode is read-only: it snapshots LaunchServices into a receipt, inspects installed app
// declarations, resolves an optional Markdown fixture with mdls, and reports which matrix stages
// are runnable. Mutating operations require --apply and are limited to explicit lsregister and
// LSHandlers restore requests. This script never installs/removes apps, edits user documents,
// resets LaunchServices, or kills Finder.

import { pathToFileURL } from "node:url";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { platform, release } from "node:os";

export const LAUNCH_SERVICES_DOMAIN = "com.apple.LaunchServices/com.apple.launchservices.secure";
export const MARKDOWN_UTIS = ["net.daringfireball.markdown", "io.typora.markdown"];
const DEFAULT_VIEWRIGHT = "/Applications/ViewRight.app";
const DEFAULT_TYPORA = "/Applications/Typora.app";
const LSREGISTER_CANDIDATES = [
  "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister",
];

function usage() {
  return `Usage: node scripts/run-mac-association-matrix.mjs --output <receipt.json>
  [--scenario A|B|C|D|E|all] [--fixture <path>] [--viewright <app>] [--typora <app>]
  [--register <app>] [--unregister <app>] [--restore <snapshot.plist>] [--evidence <matrix.json>] [--apply]
  node scripts/run-mac-association-matrix.mjs --validate <evidence.json>

Default mode is read-only. --apply is required for explicit --register, --unregister, or --restore.
The harness never installs/removes applications, edits user documents, resets LaunchServices, or
kills Finder. A–E interaction/update/install steps remain manual and are never auto-claimed PASS.`;
}

function value(argv, index, flag) {
  const next = argv[index + 1];
  if (!next || next.startsWith("--")) throw new Error(`${flag} requires a value`);
  return next;
}

export function parseArgs(argv) {
  const args = {
    apply: false,
    evidence: null,
    fixture: null,
    output: null,
    register: [],
    restore: null,
    scenario: "all",
    unregister: [],
    typora: DEFAULT_TYPORA,
    viewright: DEFAULT_VIEWRIGHT,
    validate: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") args.apply = true;
    else if (arg === "--fixture") {
      args.fixture = resolve(value(argv, index, arg));
      index += 1;
    } else if (arg === "--output") {
      args.output = resolve(value(argv, index, arg));
      index += 1;
    } else if (arg === "--evidence") {
      args.evidence = resolve(value(argv, index, arg));
      index += 1;
    } else if (arg === "--register") {
      args.register.push(resolve(value(argv, index, arg)));
      index += 1;
    } else if (arg === "--restore") {
      args.restore = resolve(value(argv, index, arg));
      index += 1;
    } else if (arg === "--scenario") {
      args.scenario = value(argv, index, arg).toUpperCase();
      index += 1;
      if (!["A", "B", "C", "D", "E", "ALL"].includes(args.scenario)) {
        throw new Error("--scenario must be A, B, C, D, E, or all");
      }
    } else if (arg === "--typora") {
      args.typora = resolve(value(argv, index, arg));
      index += 1;
    } else if (arg === "--unregister") {
      args.unregister.push(resolve(value(argv, index, arg)));
      index += 1;
    } else if (arg === "--viewright") {
      args.viewright = resolve(value(argv, index, arg));
      index += 1;
    } else if (arg === "--validate") {
      args.validate = resolve(value(argv, index, arg));
      index += 1;
    } else if (arg === "--help" || arg === "-h") return { help: true };
    else if (arg === "--reset" || arg === "--kill-finder" || arg === "--delete") {
      throw new Error(`${arg} is intentionally unsupported by this safety harness`);
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.output && !args.validate)
    throw new Error("--output is required unless --validate is used");
  if (
    args.validate &&
    (args.output || args.apply || args.register.length || args.unregister.length || args.restore)
  )
    throw new Error("--validate cannot be combined with output or native operations");
  if (!args.apply && (args.register.length || args.unregister.length || args.restore)) {
    throw new Error("--apply is required for register, unregister, or restore operations");
  }
  return args;
}

function run(command, argv, options = {}) {
  const result = spawnSync(command, argv, {
    encoding: options.encoding === undefined ? "utf8" : options.encoding,
    input: options.input,
    maxBuffer: options.maxBuffer ?? 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && options.allowFailure !== true) {
    throw new Error(
      `${command} ${argv.join(" ")} failed (${result.status}): ${result.stderr || result.stdout}`,
    );
  }
  return result;
}

export function findLsregister(executable = process.platform === "darwin" ? "lsregister" : null) {
  if (process.platform !== "darwin") return null;
  if (executable) {
    const found = spawnSync("/usr/bin/which", [executable], { encoding: "utf8" });
    if (found.status === 0 && found.stdout.trim()) return found.stdout.trim();
  }
  return LSREGISTER_CANDIDATES.find((candidate) => existsSync(candidate)) ?? null;
}

function convertPlistToJson(plist) {
  const result = run("/usr/bin/plutil", ["-convert", "json", "-o", "-", "--", "-"], {
    input: plist,
  });
  return JSON.parse(result.stdout);
}

export function exportLaunchServices() {
  if (process.platform !== "darwin") return { available: false, reason: "macOS only" };
  const result = run("/usr/bin/defaults", ["export", LAUNCH_SERVICES_DOMAIN, "-"]);
  return { available: true, plist: result.stdout, json: convertPlistToJson(result.stdout) };
}

export function handlerRecords(state, utis = MARKDOWN_UTIS) {
  const records = state?.json?.LSHandlers;
  if (!Array.isArray(records)) return [];
  return records
    .map((record, index) => ({
      index,
      uti: record.LSHandlerContentType ?? null,
      roleAll: record.LSHandlerRoleAll ?? null,
      roleEditor: record.LSHandlerRoleEditor ?? null,
      roleViewer: record.LSHandlerRoleViewer ?? null,
    }))
    .filter((record) => record.uti && utis.includes(record.uti));
}

export function preferredHandlers(state, utis = MARKDOWN_UTIS) {
  return utis.map((uti) => {
    const matches = handlerRecords(state, [uti]);
    const latest = matches.at(-1) ?? null;
    return {
      uti,
      // Contract 15's default action targets editor role; retain all/viewer only as fallbacks
      // for older LaunchServices records that do not expose an editor handler.
      preferredHandler: latest?.roleEditor ?? latest?.roleAll ?? latest?.roleViewer ?? null,
      records: matches,
    };
  });
}

/** Normalize public NSWorkspace results as authoritative resolved handlers. */
export function resolvedHandlers(nsWorkspaceHandlers = []) {
  return nsWorkspaceHandlers.map(({ uti, path, bundleId, error = null }) => ({
    uti,
    preferredHandler: bundleId,
    path,
    source: "NSWorkspace",
    error,
  }));
}

/** Include the machine's resolved `.md` UTI when it differs from known Markdown types. */
export function markdownHandlerUtis(resolvedUti) {
  const utis = [...MARKDOWN_UTIS];
  if (typeof resolvedUti === "string" && resolvedUti && !utis.includes(resolvedUti)) {
    utis.push(resolvedUti);
  }
  return utis;
}

function parseRawMdls(path, key) {
  const result = run("/usr/bin/mdls", ["-raw", "-name", key, path], { allowFailure: true });
  if (result.status !== 0) return { value: null, error: (result.stderr || result.stdout).trim() };
  const raw = result.stdout.trim();
  if (raw === "(null)" || raw === "null") return { value: null };
  return { value: raw };
}

/** Read-only per-file LaunchServices override diagnostic. */
export function queryFileOverride(path) {
  if (!path) return null;
  if (process.platform !== "darwin") {
    return { path, available: false, present: null, reason: "macOS only" };
  }
  if (!existsSync(path) || !statSync(path).isFile()) {
    return { path, available: true, present: false, reason: "fixture is not a file" };
  }
  // -px keeps binary plist payloads lossless while remaining safe to put in JSON receipts.
  const result = run("/usr/bin/xattr", ["-px", "com.apple.LaunchServices.OpenWith", path], {
    allowFailure: true,
  });
  const value = result.status === 0 ? result.stdout.trim().replace(/\s+/g, "") : null;
  const bytes = value && /^[0-9a-f]+$/i.test(value) ? Buffer.from(value, "hex") : null;
  let plist = null;
  if (bytes?.length) {
    const converted = run("/usr/bin/plutil", ["-convert", "json", "-o", "-", "--", "-"], {
      input: bytes,
      allowFailure: true,
    });
    if (converted.status === 0) {
      try {
        plist = JSON.parse(converted.stdout);
      } catch {
        plist = null;
      }
    }
  }
  return {
    path,
    available: true,
    present: result.status === 0,
    value,
    valueEncoding: "hex",
    byteLength: bytes?.length ?? 0,
    plist,
    error: result.status === 0 ? null : (result.stderr || result.stdout).trim() || null,
  };
}

export function inspectFixture(path) {
  if (!path) return null;
  if (!existsSync(path) || !statSync(path).isFile()) {
    return { path, exists: false, error: "fixture is not a file" };
  }
  return {
    path,
    exists: true,
    contentType: parseRawMdls(path, "kMDItemContentType"),
    contentTypeTree: parseRawMdls(path, "kMDItemContentTypeTree"),
  };
}

export function queryFixtureHandler(path) {
  if (!path || process.platform !== "darwin" || !existsSync(path)) return null;
  const source = [
    "import AppKit",
    "let path = CommandLine.arguments[1]",
    "let url = URL(fileURLWithPath: path)",
    'print(NSWorkspace.shared.urlForApplication(toOpen: url)?.path ?? "")',
  ].join("\n");
  const result = run("/usr/bin/swift", ["-", path], { input: source, allowFailure: true });
  if (result.status !== 0)
    return { fixturePath: path, path: null, error: (result.stderr || result.stdout).trim() };
  const applicationPath = result.stdout.trim() || null;
  return {
    fixturePath: path,
    path: applicationPath,
    bundleId: applicationPath
      ? (plistJson(join(applicationPath, "Contents", "Info.plist"))?.CFBundleIdentifier ?? null)
      : null,
  };
}

/** Query current handlers through same public NSWorkspace API ViewRight uses. */
export function queryNsWorkspaceHandlers(utis = MARKDOWN_UTIS) {
  if (process.platform !== "darwin") return [];
  const source = [
    "import AppKit",
    "import UniformTypeIdentifiers",
    "for identifier in CommandLine.arguments.dropFirst() {",
    "  let type = UTType(importedAs: identifier)",
    '  let path = NSWorkspace.shared.urlForApplication(toOpen: type)?.path ?? ""',
    '  print(identifier + "\\t" + path)',
    "}",
  ].join("\n");
  const result = run("/usr/bin/swift", ["-", ...utis], { input: source, allowFailure: true });
  if (result.status !== 0) {
    return utis.map((uti) => ({
      uti,
      path: null,
      bundleId: null,
      error: (result.stderr || result.stdout).trim(),
    }));
  }
  const paths = new Map(
    result.stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [uti, ...parts] = line.split("\t");
        return [uti, parts.join("\t") || null];
      }),
  );
  return utis.map((uti) => {
    const applicationPath = paths.get(uti) ?? null;
    return {
      uti,
      path: applicationPath,
      bundleId: applicationPath
        ? (plistJson(join(applicationPath, "Contents", "Info.plist"))?.CFBundleIdentifier ?? null)
        : null,
    };
  });
}

function plistJson(path) {
  if (!existsSync(path)) return null;
  const result = run("/usr/bin/plutil", ["-convert", "json", "-o", "-", path], {
    allowFailure: true,
  });
  if (result.status !== 0) return { error: (result.stderr || result.stdout).trim() };
  return JSON.parse(result.stdout);
}

export function inspectApp(path, inspectedUtis = MARKDOWN_UTIS) {
  if (!path || !existsSync(path)) return { path, installed: false };
  const plistPath = join(path, "Contents", "Info.plist");
  const plist = plistJson(plistPath);
  return {
    path,
    installed: true,
    plistPath,
    bundleId: plist?.CFBundleIdentifier ?? null,
    version: plist?.CFBundleShortVersionString ?? plist?.CFBundleVersion ?? null,
    inspectedUtis,
    markdownSupport: (plist?.CFBundleDocumentTypes ?? [])
      .filter((record) =>
        (record.LSItemContentTypes ?? []).some((uti) => inspectedUtis.includes(uti)),
      )
      .map((record) => ({
        contentTypes: record.LSItemContentTypes ?? [],
        extensions: record.CFBundleTypeExtensions ?? [],
        rank: record.LSHandlerRank ?? null,
      })),
    exportedTypes: (plist?.UTExportedTypeDeclarations ?? []).map(
      (record) => record.UTTypeIdentifier,
    ),
  };
}

export function defaultsValueArgs(value) {
  if (Array.isArray(value)) return ["-array", ...value.flatMap(defaultsValueArgs)];
  if (value && typeof value === "object") {
    return [
      "-dict",
      ...Object.entries(value).flatMap(([key, entry]) => [key, ...defaultsValueArgs(entry)]),
    ];
  }
  if (typeof value === "string") return value.startsWith("-") ? ["-string", value] : [value];
  if (typeof value === "boolean") return ["-bool", value ? "true" : "false"];
  if (typeof value === "number")
    return [Number.isInteger(value) ? "-int" : "-float", String(value)];
  return ["-string", ""];
}

function restoreHandlers(snapshotPath) {
  const plist = readFileSync(snapshotPath, "utf8");
  const json = convertPlistToJson(plist);
  if (!Array.isArray(json.LSHandlers))
    throw new Error("LaunchServices snapshot has no LSHandlers array");
  return {
    expectedHandlers: json.LSHandlers,
    result: run("/usr/bin/defaults", [
      "write",
      LAUNCH_SERVICES_DOMAIN,
      "LSHandlers",
      ...defaultsValueArgs(json.LSHandlers),
    ]),
  };
}

/**
 * Native matrix evidence is intentionally external to this read-only harness. These requirements
 * prevent registration-only receipts from being labelled as install/update acceptance.
 */
export const SCENARIO_REQUIREMENTS = Object.freeze({
  A: Object.freeze({
    eventKinds: ["install"],
    expectedOpenBundleId: "app.viewright",
    required: [
      "before.viewright.installed=false",
      "before.typora.installed=false",
      "after.viewright.path/version/sha256",
      "events[].kind=install with path and observedAt",
      "opens[].fixturePath/appPath/bundleId/observedAt",
    ],
  }),
  B: Object.freeze({
    eventKinds: ["install"],
    required: [
      "before.viewright.path/version/sha256",
      "before.typora.installed=false",
      "after.viewright.path/version/sha256",
      "after.typora.path/version/sha256",
      "events[].kind=install with path and observedAt",
      "opens[].fixturePath/appPath/bundleId/observedAt",
    ],
  }),
  C: Object.freeze({
    eventKinds: ["explicit-default"],
    expectedOpenBundleId: "app.viewright",
    required: [
      "before.viewright.path/version/sha256",
      "after.viewright.path/version/sha256",
      "before.handlers and after.handlers",
      "events[].kind=explicit-default with path and observedAt",
      "opens[].fixturePath/appPath/bundleId/observedAt",
    ],
  }),
  D: Object.freeze({
    eventKinds: ["update", "reinstall"],
    required: [
      "before.typora.path/version/sha256",
      "after.typora.path/version/sha256",
      "events[].kind=update|reinstall with path and observedAt",
      "opens[].fixturePath/appPath/bundleId/observedAt",
    ],
  }),
  E: Object.freeze({
    eventKinds: ["update"],
    expectedOpenBundleId: "app.viewright",
    required: [
      "before.viewright.path/version/sha256",
      "after.viewright.path/version/sha256",
      "before.handlers and after.handlers",
      "events[].kind=update with path and observedAt",
      "opens[].fixturePath/appPath/bundleId/observedAt",
    ],
  }),
});

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validArtifact(value) {
  return Boolean(
    value &&
      hasText(value.path) &&
      hasText(value.version) &&
      hasText(value.sha256) &&
      /^[0-9a-f]{64}$/i.test(value.sha256),
  );
}

function validObservedEvent(event, allowedKinds) {
  return (
    event && allowedKinds.includes(event.kind) && hasText(event.path) && hasText(event.observedAt)
  );
}

function scenarioArtifact(letter, evidence) {
  return ["A", "C", "E"].includes(letter) ? evidence.after?.viewright : evidence.after?.typora;
}

function artifactChanged(before, after) {
  return (
    validArtifact(before) &&
    validArtifact(after) &&
    (before.version !== after.version || before.sha256 !== after.sha256)
  );
}

/** Validate one externally captured native scenario packet. */
export function validateScenarioEvidence(letter, evidence) {
  const requirements = SCENARIO_REQUIREMENTS[letter];
  const errors = [];
  if (!requirements) errors.push(`unknown scenario ${letter}`);
  if (!evidence || typeof evidence !== "object") {
    return {
      supplied: false,
      valid: false,
      errors: ["no native evidence packet supplied"],
      required: requirements?.required ?? [],
    };
  }
  if (!hasText(evidence.observedAt)) errors.push("observedAt is required");
  if (letter === "A") {
    if (evidence.before?.viewright?.installed !== false)
      errors.push("before.viewright.installed must be false");
    if (evidence.before?.typora?.installed !== false)
      errors.push("before.typora.installed must be false");
    if (!validArtifact(evidence.after?.viewright))
      errors.push("after.viewright artifact is incomplete");
  }
  if (letter === "B") {
    if (!validArtifact(evidence.before?.viewright))
      errors.push("before.viewright artifact is incomplete");
    if (evidence.before?.typora?.installed !== false)
      errors.push("before.typora.installed must be false");
    if (!validArtifact(evidence.after?.viewright))
      errors.push("after.viewright artifact is incomplete");
    if (!validArtifact(evidence.after?.typora)) errors.push("after.typora artifact is incomplete");
  }
  if (letter === "C") {
    if (!validArtifact(evidence.before?.viewright))
      errors.push("before.viewright artifact is incomplete");
    if (!validArtifact(evidence.after?.viewright))
      errors.push("after.viewright artifact is incomplete");
  }
  if (letter === "D") {
    if (!validArtifact(evidence.before?.typora))
      errors.push("before.typora artifact is incomplete");
    if (!validArtifact(evidence.after?.typora)) errors.push("after.typora artifact is incomplete");
  }
  if (letter === "E") {
    if (!validArtifact(evidence.before?.viewright))
      errors.push("before.viewright artifact is incomplete");
    if (!validArtifact(evidence.after?.viewright))
      errors.push("after.viewright artifact is incomplete");
  }
  if (["C", "E"].includes(letter)) {
    if (!Array.isArray(evidence.before?.handlers)) errors.push("before.handlers is required");
    if (!Array.isArray(evidence.after?.handlers)) errors.push("after.handlers is required");
  }
  const eventArtifact = scenarioArtifact(letter, evidence);
  const observedEvent = Array.isArray(evidence.events)
    ? evidence.events.find(
        (event) =>
          validObservedEvent(event, requirements?.eventKinds ?? []) &&
          validArtifact(eventArtifact) &&
          event.path === eventArtifact.path,
      )
    : undefined;
  if (!observedEvent) {
    errors.push(`an observed event of kind ${requirements.eventKinds.join(" or ")} is required`);
  }
  if (
    letter === "D" &&
    observedEvent?.kind === "update" &&
    !artifactChanged(evidence.before?.typora, evidence.after?.typora)
  ) {
    errors.push("Typora update requires a version or binary SHA-256 delta");
  }
  if (letter === "E" && !artifactChanged(evidence.before?.viewright, evidence.after?.viewright)) {
    errors.push("ViewRight update requires a version or binary SHA-256 delta");
  }
  if (!Array.isArray(evidence.opens) || evidence.opens.length === 0) {
    errors.push("at least one open observation is required");
  } else {
    for (const observation of evidence.opens) {
      if (!hasText(observation?.fixturePath)) errors.push("open fixturePath is required");
      if (!hasText(observation?.appPath)) errors.push("open appPath is required");
      if (!hasText(observation?.bundleId)) errors.push("open bundleId is required");
      if (!hasText(observation?.observedAt)) errors.push("open observedAt is required");
    }
    if (
      requirements.expectedOpenBundleId &&
      !evidence.opens.some(
        (observation) => observation.bundleId === requirements.expectedOpenBundleId,
      )
    ) {
      errors.push(`an open observation for ${requirements.expectedOpenBundleId} is required`);
    }
  }
  return {
    supplied: true,
    valid: errors.length === 0,
    errors,
    required: requirements.required,
  };
}

export function loadScenarioEvidence(path) {
  if (!path) return {};
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  if (parsed && typeof parsed === "object" && hasText(parsed.scenario)) {
    return { [parsed.scenario.toUpperCase()]: parsed };
  }
  if (
    parsed &&
    typeof parsed === "object" &&
    parsed.scenarios &&
    typeof parsed.scenarios === "object"
  ) {
    return parsed.scenarios;
  }
  return parsed;
}

export function matrixStatus(letter, { typora, viewright, fixture, evidence }) {
  const evidenceStatus = validateScenarioEvidence(letter, evidence);
  const installedTypora = typora.installed;
  const installedViewRight = viewright.installed;
  const hasFixture = fixture?.exists === true;
  const common = {
    scenario: letter,
    viewright: installedViewRight,
    typora: installedTypora,
    fixture: hasFixture,
    evidence: evidenceStatus,
  };
  if (evidenceStatus.supplied) {
    return evidenceStatus.valid
      ? {
          ...common,
          status: "PASS",
          reason: "required native install/update/open evidence validated",
        }
      : {
          ...common,
          status: "NOT_RUN",
          reason: "native evidence rejected: " + evidenceStatus.errors.join("; "),
        };
  }
  if (letter === "A") {
    return !installedViewRight || installedTypora
      ? {
          ...common,
          status: "NOT_RUN",
          reason: !installedViewRight
            ? "ViewRight is not installed; harness never installs apps"
            : "A requires Typora absent; harness never removes apps",
        }
      : {
          ...common,
          status: "READY_FOR_MANUAL",
          reason: "Typora absent; install/open/default steps remain manual",
        };
  }
  if (letter === "B") {
    return installedTypora && installedViewRight
      ? {
          ...common,
          status: "READY_FOR_MANUAL",
          reason: "Typora present; install/launch/open verification remains manual",
        }
      : {
          ...common,
          status: "NOT_RUN",
          reason: "B requires Typora and ViewRight installed; harness never installs apps",
        };
  }
  if (letter === "C") {
    return installedTypora && installedViewRight && hasFixture
      ? {
          ...common,
          status: "READY_FOR_MANUAL",
          reason: "explicit default action and double-click verification remain manual",
        }
      : { ...common, status: "NOT_RUN", reason: "C requires Typora, ViewRight, and fixture" };
  }
  if (letter === "D")
    return {
      ...common,
      status: "NOT_RUN",
      reason: "Typora update/reinstall is manual and never automated",
    };
  return {
    ...common,
    status: "NOT_RUN",
    reason: "ViewRight in-place update is manual and never automated",
  };
}

function safeAppPath(appPath, operation) {
  if (!appPath.endsWith(".app") || appPath === "/Applications/.app") {
    return "path must name an explicit .app bundle";
  }
  if (operation === "register") {
    if (!existsSync(appPath) || !statSync(appPath).isDirectory())
      return "app bundle directory does not exist";
    if (!existsSync(join(appPath, "Contents", "Info.plist")))
      return "app bundle has no Contents/Info.plist";
  }
  return null;
}

export function captureScenario(letter, context) {
  const status = matrixStatus(letter, { ...context, evidence: context.evidence?.[letter] });
  const {
    state,
    afterState,
    handlerUtis,
    fixture,
    fixtureHandler,
    fileOverride,
    nsWorkspaceHandlers,
  } = context;
  return {
    ...status,
    selected: context.selectedScenario === "ALL" || context.selectedScenario === letter,
    observation: {
      resolvedUti: fixture?.contentType?.value ?? null,
      fixtureHandler,
      fileOverride,
      nsWorkspaceHandlers,
      handlersBefore: preferredHandlers(state, handlerUtis),
      handlersAfter: resolvedHandlers(nsWorkspaceHandlers),
      legacyHandlersAfter: preferredHandlers(afterState, handlerUtis),
      handlerListsEqual: compareHandlerLists(
        state?.json?.LSHandlers ?? [],
        afterState?.json?.LSHandlers ?? [],
      ),
    },
  };
}

function normalizedJson(value) {
  if (Array.isArray(value)) return value.map(normalizedJson);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, normalizedJson(entry)]),
    );
  }
  return value;
}

/** Compare only the LaunchServices handler list restored by this harness. */
export function compareHandlerLists(expected, observed) {
  return JSON.stringify(normalizedJson(expected)) === JSON.stringify(normalizedJson(observed));
}

function writeNew(path, text) {
  const result = writeFileSync(path, text, { flag: "wx" });
  return result;
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return usage();
  if (args.validate) {
    const payload = JSON.parse(readFileSync(args.validate, "utf8"));
    const scenario = String(payload.scenario ?? "C").toUpperCase();
    const evidence = validateScenarioEvidence(scenario, payload.evidence);
    if (!evidence.valid) throw new Error(`Validation failed: ${evidence.errors.join("; ")}`);
    const matrix = matrixStatus(scenario, {
      typora: { installed: true },
      viewright: { installed: true },
      fixture: { exists: true },
      evidence: payload.evidence,
    });
    if (matrix.status !== "PASS")
      throw new Error(`Validation did not produce PASS: ${matrix.status}`);
    const result = { mode: "validate", status: "PASS", scenario, evidence, matrix };
    console.log(JSON.stringify(result));
    return result;
  }
  if (process.platform !== "darwin") throw new Error("Contract 15 harness supports macOS only");
  const state = exportLaunchServices();
  const evidence = loadScenarioEvidence(args.evidence);
  const fixture = inspectFixture(args.fixture);
  const fixtureHandler = queryFixtureHandler(args.fixture);
  const resolvedUti = fixture?.contentType?.value ?? null;
  const handlerUtis = markdownHandlerUtis(resolvedUti);
  const nsWorkspaceHandlers = queryNsWorkspaceHandlers(handlerUtis);
  const fileOverride = queryFileOverride(args.fixture);
  const viewright = inspectApp(args.viewright, handlerUtis);
  const typora = inspectApp(args.typora, handlerUtis);
  const operations = [];
  let restoreExpectedHandlers = null;
  const snapshotPath = `${args.output}.launchservices.plist`;
  if (existsSync(snapshotPath))
    throw new Error(`Refusing to overwrite existing snapshot: ${snapshotPath}`);
  mkdirSync(dirname(args.output), { recursive: true });
  writeNew(snapshotPath, state.plist);

  if (args.apply && args.restore) {
    const restored = restoreHandlers(args.restore);
    restoreExpectedHandlers = restored.expectedHandlers;
    const result = restored.result;
    operations.push({
      operation: "restore-handlers",
      snapshot: args.restore,
      status: result.status === 0 ? "PASS" : "FAIL",
    });
  }
  const lsregister = findLsregister();
  for (const [operation, paths] of [
    ["register", args.register],
    ["unregister", args.unregister],
  ]) {
    for (const appPath of paths) {
      const unsafeReason = safeAppPath(appPath, operation);
      if (unsafeReason) {
        operations.push({
          operation,
          appPath,
          status: "NOT_RUN",
          reason: unsafeReason,
        });
        continue;
      }
      if (!lsregister) {
        operations.push({
          operation,
          appPath,
          status: "NOT_RUN",
          reason: "lsregister unavailable on this macOS",
        });
        continue;
      }
      const flag = operation === "register" ? "-f" : "-u";
      const result = args.apply
        ? run(lsregister, [flag, appPath], { allowFailure: true })
        : { status: null };
      operations.push({
        operation,
        appPath,
        status: args.apply ? (result.status === 0 ? "PASS" : "FAIL") : "DRY_RUN",
        lsregister,
      });
    }
  }
  const afterState = args.apply && operations.length > 0 ? exportLaunchServices() : state;
  const restoration =
    args.apply && args.restore
      ? {
          snapshot: args.restore,
          scope: "LSHandlers",
          expectedHandlers: restoreExpectedHandlers,
          handlersBeforeRestore: state.json?.LSHandlers ?? null,
          handlersAfterRestore: afterState.json?.LSHandlers ?? null,
          snapshotMatchesAfter: compareHandlerLists(
            restoreExpectedHandlers,
            afterState.json?.LSHandlers ?? [],
          ),
          beforeAfterEqual: compareHandlerLists(
            state.json?.LSHandlers ?? [],
            afterState.json?.LSHandlers ?? [],
          ),
          matched: compareHandlerLists(restoreExpectedHandlers, afterState.json?.LSHandlers ?? []),
          status: compareHandlerLists(restoreExpectedHandlers, afterState.json?.LSHandlers ?? [])
            ? "PASS"
            : "FAIL",
        }
      : null;
  const scenarioContext = {
    selectedScenario: args.scenario,
    state,
    afterState,
    handlerUtis,
    fixture,
    fixtureHandler,
    fileOverride,
    nsWorkspaceHandlers,
    evidence,
    typora,
    viewright,
  };
  const receipt = {
    schema_version: 1,
    contract: "15-MACOS-MARKDOWN-FILE-ASSOCIATION-CONTRACT",
    generated_at: new Date().toISOString(),
    mode: args.apply ? "apply" : "dry-run",
    scenario: args.scenario,
    host: { platform: platform(), release: release(), node: process.version },
    safety: {
      installsApps: false,
      removesApps: false,
      touchesUserDocuments: false,
      resetsLaunchServices: false,
      killsFinder: false,
    },
    snapshot: snapshotPath,
    launchServices: {
      domain: LAUNCH_SERVICES_DOMAIN,
      lsregister,
      inspectedUtis: handlerUtis,
      nsWorkspaceHandlers,
      handlersBeforeOperations: preferredHandlers(state, handlerUtis),
      handlers: resolvedHandlers(nsWorkspaceHandlers),
      handlersAfterOperations: resolvedHandlers(nsWorkspaceHandlers),
      legacyHandlersBeforeOperations: preferredHandlers(state, handlerUtis),
      legacyHandlersAfterOperations: preferredHandlers(afterState, handlerUtis),
    },
    fixture,
    fixtureHandler,
    fileOverride,
    apps: { viewright, typora },
    operations,
    nativeEvidence: args.evidence
      ? { path: args.evidence, scenarios: Object.keys(evidence).sort() }
      : null,
    restoration,
    matrix: Object.fromEntries(
      ["A", "B", "C", "D", "E"].map((letter) => [letter, captureScenario(letter, scenarioContext)]),
    ),
  };
  writeNew(args.output, `${JSON.stringify(receipt, null, 2)}\n`);
  return `${args.apply ? "Applied" : "Recorded dry-run"} Contract 15 receipt → ${args.output}`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then((result) => {
      if (typeof result === "string") console.log(result);
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
