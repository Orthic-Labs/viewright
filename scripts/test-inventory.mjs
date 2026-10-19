#!/usr/bin/env node

/**
 * Collects a repeatable snapshot of ViewRight's Vitest collection boundary.
 *
 * Runtime collection is authoritative for case counts: parameterized rows are
 * already expanded by Vitest. Rust & vendored counts are lexical inventory
 * only because they are outside the configured Vitest collection.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultOutput = resolve(root, ".cache/test-consolidation-20261007/baseline-inventory.json");

const edgePolicyPath = resolve(root, "scripts/test-edge-cases.json");
const cacheRoot = resolve(root, ".cache/test-consolidation-20261007");
const baselineInventoryPath = resolve(cacheRoot, "baseline-inventory.json");
const checkpointInventoryPath = resolve(cacheRoot, "checkpoint-r3-inventory.json");

function loadEdgePolicy() {
  if (!existsSync(edgePolicyPath))
    throw new Error(`Missing executable edge-case policy: ${rel(edgePolicyPath)}`);
  const policy = JSON.parse(readFileSync(edgePolicyPath, "utf8"));
  if (
    !Array.isArray(policy.exceptionCases) ||
    !Number.isInteger(policy.maximumExpandedCases) ||
    !Number.isInteger(policy.approvedExpandedCases)
  ) {
    throw new Error(
      "Invalid edge-case policy: exceptionCases, approvedExpandedCases, and maximumExpandedCases are required",
    );
  }
  const expanded = policy.exceptionCases.reduce(
    (sum, entry) => sum + (entry.expandedCount ?? 1),
    0,
  );
  if (expanded !== policy.approvedExpandedCases)
    throw new Error("Invalid edge-case policy: approvedExpandedCases does not match rows");
  if (
    policy.targetByCategory &&
    Object.values(policy.targetByCategory).reduce((sum, count) => sum + count, 0) !==
      policy.approvedExpandedCases
  )
    throw new Error("Invalid edge-case policy: targetByCategory does not match approved rows");
  return policy;
}

const guardReroutePlan = [
  {
    guard: "scripts/check-rust-regression-guards.mjs: MIN_RUST_TESTS = 51",
    issue: "Hardcoded Rust test-count floor exceeds native Rust exception budget of 18.",
    reroute: "Check named ledger rows plus native E2E/Cargo receipts; remove quantity floor.",
  },
  {
    guard: "scripts/check-regression-guard-cases.mjs: requiredGuards",
    issue: "29 exact snippets pin individual test bodies and block deletion after E2E replacement.",
    reroute:
      "Move product behavior proof to workflow receipts; retain only ledger rows for unreachable faults.",
  },
  {
    guard: "requiredGuards: App New text, Txt focus border, Sidebar rail",
    issue: "Shell microtests are hard-required despite shell E2E workflows.",
    reroute: "qa-shell-consolidation receipts.",
  },
  {
    guard: "requiredGuards: checkout, CORS, and rateLimit test snippets",
    issue:
      "Worker contracts are pinned as unit snippets rather than an executable worker contract suite.",
    reroute: "Worker E2E/contract runner; planned functions/Node exception count is zero.",
  },
  {
    guard: "requiredGuards: HTML CSP test snippets",
    issue:
      "HTML security microtests are pinned alongside browser QA that exercises rendered CSP/sandbox behavior.",
    reroute:
      "qa-html-interactive and qa-html-consolidation receipts; retain only five HTML edge rows.",
  },
  {
    guard: "requiredGuards: Settings/updateLicense/diagnostics snippets",
    issue: "State and license microtests are hard-required without a global budget check.",
    reroute: "Browser lifecycle receipts plus eight frontend state/license ledger rows.",
  },
  {
    guard: "requiredGuards: releaseTruth, windowsSigning, vendor-upgrade snippets",
    issue: "Release/configuration checks are counted as test-file retention requirements.",
    reroute: "Release artifact/provenance E2E or executable release gates; no extra ledger rows.",
  },
  {
    guard: "vite.config.ts test.include/exclude and check-regression-guards COLLECTED_TEST_RE",
    issue:
      "Collection boundary is hardcoded, but it is a harness boundary rather than a case-retention requirement.",
    reroute: "Keep boundary; remove any future case-count or named-test floor.",
  },
];

function walk(directory) {
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) result.push(...walk(path));
    else result.push(path);
  }
  return result;
}

function rel(path) {
  return relative(root, path).split("\\").join("/");
}

function snapshotCaseRows(snapshot) {
  return (snapshot?.files ?? []).flatMap((file) =>
    (file.cases ?? []).map((item) => ({
      file: file.file,
      name: item.name,
      expanded: true,
    })),
  );
}

function snapshotDiff(fromSnapshot, toSnapshot, policy) {
  const fromFiles = new Map((fromSnapshot?.files ?? []).map((file) => [file.file, file]));
  const toFiles = new Map((toSnapshot?.files ?? []).map((file) => [file.file, file]));
  const fileDiff = (from, to) => ({
    deleted: [...from.keys()].filter((file) => !to.has(file)).sort(),
    added: [...to.keys()].filter((file) => !from.has(file)).sort(),
  });
  const rowsFor = (snapshot) =>
    new Map(snapshotCaseRows(snapshot).map((item) => [`${item.file}\n${item.name}`, item]));
  const fromRows = rowsFor(fromSnapshot);
  const toRows = rowsFor(toSnapshot);
  const e2eFiles = new Set((policy?.e2eFiles ?? []).map((item) => item.path));
  const boundary = (file) => (matchesE2eFile(file, policy?.e2eFiles ?? []) ? "E2E" : "Vitest");
  const deletedCases = [...fromRows.entries()]
    .filter(([key]) => !toRows.has(key))
    .map(([, item]) => ({ ...item, boundary: boundary(item.file) }))
    .sort((a, b) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name));
  const addedCases = [...toRows.entries()]
    .filter(([key]) => !fromRows.has(key))
    .map(([, item]) => ({ ...item, boundary: boundary(item.file) }))
    .sort((a, b) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name));
  return {
    from: {
      runtimeCaseCount: fromSnapshot?.collection?.runtimeCaseCount ?? null,
      runtimeFileCount: fromSnapshot?.collection?.runtimeFileCount ?? null,
    },
    to: {
      runtimeCaseCount: toSnapshot?.collection?.runtimeCaseCount ?? null,
      runtimeFileCount: toSnapshot?.collection?.runtimeFileCount ?? null,
    },
    files: fileDiff(fromFiles, toFiles),
    deletedCases,
    addedCases,
    counts: {
      deletedFiles: fileDiff(fromFiles, toFiles).deleted.length,
      addedFiles: fileDiff(fromFiles, toFiles).added.length,
      deletedExpandedCases: deletedCases.length,
      addedExpandedCases: addedCases.length,
      deletedVitestCases: deletedCases.filter((item) => item.boundary === "Vitest").length,
      addedVitestCases: addedCases.filter((item) => item.boundary === "Vitest").length,
      deletedE2eCases: deletedCases.filter((item) => item.boundary === "E2E").length,
      addedE2eCases: addedCases.filter((item) => item.boundary === "E2E").length,
    },
    normalization: {
      key: "file + full expanded case name",
      e2eBoundary:
        "E2E boundary is labeled separately; no category-only or suffix matching is used",
      e2eFiles: [...e2eFiles].sort(),
    },
  };
}

function loadSnapshot(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}

function collectVitestList(staticParse) {
  const output = execFileSync(
    process.execPath,
    [
      "--no-experimental-webstorage",
      resolve(root, "node_modules/vitest/vitest.mjs"),
      "list",
      "--json",
      `--staticParse=${staticParse}`,
      "--no-file-parallelism",
      "--maxWorkers=1",
      "--exclude",
      "scripts/test-tooling-e2e.test.mjs",
      "--exclude",
      "scripts/test-runtime-config-e2e.test.mjs",
    ],
    {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  const cases = JSON.parse(output);
  if (!Array.isArray(cases) || !cases.every((item) => item?.file && item?.name)) {
    throw new Error("Vitest list did not return a case array");
  }
  return cases.map((item, index) => ({
    index,
    file: rel(item.file),
    name: item.name,
    line: item.location?.line ?? null,
    column: item.location?.column ?? null,
    parameterized: /%[sdifjoOc]|\$[A-Za-z_]\w*|\{\{/.test(item.name),
  }));
}

function runtimeCases() {
  // Static parsing leaves `%s`/`$name` placeholders and misses expanded rows.
  // Comparing both lists records exactly how many parameterized rows expanded.
  return {
    staticCases: collectVitestList(true),
    cases: collectVitestList(false),
  };
}

function lexicalRustInventory() {
  // src-tauri/qa-e2e holds real-app end-to-end scenarios (its own cargo workspace, run by
  // scripts/qa-native.sh). They are E2E workflows, not isolated cases, so the lexical ledger
  // of isolated Rust tests skips them.
  const realAppScenarios = resolve(root, "src-tauri", "qa-e2e");
  const files = walk(resolve(root, "src-tauri")).filter(
    (path) => path.endsWith(".rs") && !path.startsWith(realAppScenarios),
  );
  const cases = [];
  let testAttributes = 0;
  let cfgTestModules = 0;
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const lines = source.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const match = lines[index].match(
        /^\s*#\[\s*((?:tokio::)?test|rstest|test_case)(?:\s*\(|\s*\])/,
      );
      if (!match) continue;
      testAttributes += 1;
      let functionName = null;
      for (
        let lookahead = index + 1;
        lookahead < Math.min(lines.length, index + 10);
        lookahead += 1
      ) {
        const functionMatch = lines[lookahead].match(
          /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z0-9_]+)/,
        );
        if (functionMatch) {
          functionName = functionMatch[1];
          break;
        }
      }
      cases.push({ file: rel(file), line: index + 1, attribute: match[1], functionName });
    }
    cfgTestModules += (source.match(/^\s*#\[cfg\(test\)\]/gm) ?? []).length;
  }
  return {
    scope: "src-tauri/**/*.rs",
    files: files.length,
    testAttributeLines: testAttributes,
    cfgTestModuleAttributes: cfgTestModules,
    cases,
    countingMethod: "lexical attributes; not executed and not part of Vitest runtime count",
  };
}

function lexicalVendorInventory() {
  const files = walk(resolve(root, "vendor"));
  const testFiles = files.filter((path) => /\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/.test(path));
  const cases = [];
  const describes = [];
  let testDeclarations = 0;
  let describeDeclarations = 0;
  for (const file of testFiles) {
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const testMatch = lines[index].match(
        /^\s*((?:it|test|specify)(?:\.each)?)\s*\(\s*(?:(["'`])((?:\\\\.|(?!\2).)*)\2)?/,
      );
      if (testMatch) {
        testDeclarations += 1;
        cases.push({
          file: rel(file),
          line: index + 1,
          kind: testMatch[1],
          name: testMatch[3] ?? null,
        });
      }
      const describeMatch = lines[index].match(
        /^\s*(describe(?:\.each)?)\s*\(\s*(?:(["'`])((?:\\\\.|(?!\2).)*)\2)?/,
      );
      if (describeMatch) {
        describeDeclarations += 1;
        describes.push({
          file: rel(file),
          line: index + 1,
          kind: describeMatch[1],
          name: describeMatch[3] ?? null,
        });
      }
    }
  }
  return {
    scope: "vendor/**",
    files: testFiles.length,
    testDeclarationLines: testDeclarations,
    describeDeclarationLines: describeDeclarations,
    cases,
    describes,
    excludedByVitestConfig: true,
    countingMethod: "lexical declarations; vendored Bun tests are excluded from ViewRight Vitest",
  };
}

function nodeTestContractInventory(policy) {
  const files = walk(resolve(root, "scripts"))
    .filter((path) => path.endsWith(".mjs"))
    .filter((path) => /(?:from|import)\s+["']node:test["']/.test(readFileSync(path, "utf8")));
  const e2eContracts = [];
  const contracts = [];
  for (const file of files) {
    const target = rel(file);
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    const cases = [];
    for (let index = 0; index < lines.length; index += 1) {
      const match = lines[index].match(/^\s*test\s*\(\s*(["'`])((?:\\\\.|(?!\1).)*)\1\s*,/);
      if (match) cases.push({ line: index + 1, name: match[2] });
    }
    const targetContract = { file: target, caseCount: cases.length, cases };
    if (matchesE2eFile(target, policy.e2eFiles ?? [])) e2eContracts.push(targetContract);
    else contracts.push(targetContract);
  }
  const sortedContracts = contracts.sort((a, b) => a.file.localeCompare(b.file));
  const sortedE2eContracts = e2eContracts.sort((a, b) => a.file.localeCompare(b.file));
  const runtimeConfigSuite = (policy.e2eSuites ?? []).find(
    (suite) => suite.name === "runtime-config-cli",
  );
  return {
    files: sortedContracts.length,
    caseCount: sortedContracts.reduce((sum, contract) => sum + contract.caseCount, 0),
    execution: "node --test; outside Vitest runtime collection",
    contracts: sortedContracts,
    e2eFiles: sortedE2eContracts,
    e2eCaseCount: sortedE2eContracts.reduce((sum, contract) => sum + contract.caseCount, 0),
    e2eExpandedCaseCount: runtimeConfigSuite?.expandedCaseCount ?? null,
    e2eCountingMethod:
      "declared node:test rows are separate from expanded subprocess E2E workflow count",
  };
}

function e2eExecutionInventory(policy, docxCorpus) {
  return {
    suites: (policy.e2eSuites ?? []).map((suite) => ({
      name: suite.name,
      runner: suite.runner,
      expandedCaseCount: suite.expandedCaseCount ?? suite.assertionCount ?? null,
      scope: suite.scope,
    })),
    docxCorpus: {
      name: "docx-corpus-manifest",
      runner: docxCorpus.workflowFile ?? "scripts/qa-docx-corpus-consolidation.mjs",
      expandedCaseCount: docxCorpus.fixtureCount ?? 25,
      mandatoryFixtureCount: docxCorpus.mandatoryFixtureCount ?? 24,
      optionalFixtureCount: docxCorpus.optionalFixtureCount ?? 1,
      names: (docxCorpus.fixtures ?? []).map((fixture) => fixture.name),
    },
    counting:
      "CLI, Node, HTTP, browser, and DOCX workflow execution are reported separately from Vitest and lexical inventories",
  };
}

function runtimeAssertionGateInventory() {
  const file = resolve(root, "scripts/check-docx-fidelity.mjs");
  if (!existsSync(file)) return { caseCount: 0, gates: [] };
  const source = readFileSync(file, "utf8");
  const fixtureSource = resolve(root, "scripts/lib/docx-corpus-fixtures.mjs");
  const fixtureText = existsSync(fixtureSource) ? readFileSync(fixtureSource, "utf8") : "";
  const fixtureCount = fixtureText ? (fixtureText.match(/^\s*name:\s*["']/gm) ?? []).length : null;
  if (
    !source.includes('"./lib/docx-fidelity-core.mjs"') &&
    !source.includes("'./lib/docx-fidelity-core.mjs'")
  ) {
    return { caseCount: 0, gates: [] };
  }
  const optionalFixtureCount =
    fixtureCount && fixtureText.includes('name: "00-real-wechat-docx-copy"') ? 1 : 0;
  const caseCount = Math.max(0, (fixtureCount ?? 0) - optionalFixtureCount);
  const caseNames = [...fixtureText.matchAll(/^\s*name:\s*["']([^"']+)["']/gm)].map(
    (match) => match[1],
  );
  return {
    caseCount,
    optionalCaseCount: optionalFixtureCount,
    totalCaseCount: caseCount + optionalFixtureCount,
    gates: [
      {
        file: "scripts/check-docx-fidelity.mjs",
        kind: "node-integration-gate",
        caseCount,
        source: "scripts/lib/docx-fidelity-core.mjs",
        caseNames,
        reason:
          "Generates DOCX fixtures, calls internal parse/serialize/fidelity functions, and asserts corpus outcomes without a user workflow; classify as non-E2E integration until an executable product-level fidelity workflow replaces or explicitly budgets it.",
        optionalCaseCount: optionalFixtureCount,
        countingMethod:
          "lexical FIXTURES.name declarations minus optional real-wechat fixture; runtime corpus loop is not a Vitest or node:test case set",
      },
    ],
  };
}

function savedExecutionEvidence() {
  const cache = resolve(root, ".cache/test-consolidation-20261007");
  const finalPath = resolve(cache, "test-final-r1.log");
  const fallbackPath = resolve(cache, "edge-fileonly-r1.log");
  const reportBlocks = (path) => {
    if (!existsSync(path)) return [];
    const blocks = [];
    let command = null;
    let files = null;
    let cases = null;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      if (line.startsWith("$ ")) {
        command = line.slice(2);
        files = null;
        cases = null;
      }
      const fileMatch = line.match(/Test Files\s+(\d+) passed \((\d+)\)/);
      const caseMatch = line.match(/Tests\s+(\d+) passed \((\d+)\)/);
      if (fileMatch) files = { passed: Number(fileMatch[1]), total: Number(fileMatch[2]) };
      if (caseMatch) cases = { passed: Number(caseMatch[1]), total: Number(caseMatch[2]) };
      if (files && cases) {
        blocks.push({ command, files, cases });
        files = null;
        cases = null;
      }
    }
    return blocks;
  };
  const finalBlocks = reportBlocks(finalPath);
  const edgeBlock =
    finalBlocks.find(
      (block) =>
        /vitest(?:\.mjs)? run/.test(block.command ?? "") &&
        // The edge command itself names these suites in --exclude; skip only runs OF them.
        !/run\s+scripts\/test-(?:tooling|runtime-config)-e2e/.test(block.command ?? ""),
    ) ?? reportBlocks(fallbackPath)[0];
  if (!edgeBlock) return null;
  const toolingPath = resolve(cache, "tooling-e2e-r4.log");
  const toolingBlock =
    finalBlocks.find((block) => /test-tooling-e2e/.test(block.command ?? "")) ??
    reportBlocks(toolingPath).at(-1) ??
    null;
  return {
    source: rel(finalBlocks.length ? finalPath : fallbackPath),
    command: edgeBlock.command,
    status: "saved-primary-execution-evidence",
    passed:
      edgeBlock.files.passed === edgeBlock.files.total &&
      edgeBlock.cases.passed === edgeBlock.cases.total,
    runtimeFileCount: edgeBlock.files.passed,
    runtimeCaseCount: edgeBlock.cases.passed,
    edgeVitest: {
      fileCount: edgeBlock.files.passed,
      caseCount: edgeBlock.cases.passed,
      source: rel(finalBlocks.length ? finalPath : fallbackPath),
    },
    toolingCliE2e: toolingBlock
      ? {
          fileCount: toolingBlock.files.passed,
          caseCount: toolingBlock.cases.passed,
          source: rel(finalBlocks.length ? finalPath : toolingPath),
        }
      : null,
    assertion:
      "Saved report blocks are parsed by command; edge Vitest and tooling CLI E2E counts remain separate from runtime-config Node E2E",
  };
}

function markerDetectorSelfTestInventory() {
  const rows = [
    "it.skip catches common skipped tests",
    "test.only catches focused tests",
    "describe.todo catches todo suites",
    "it.concurrent.only catches chained focused tests",
    "test.each(...).skip catches table skipped tests",
    "plain tests are allowed",
    "words in assertions are allowed",
  ];
  const toolingE2e = resolve(root, "scripts/test-tooling-e2e.test.mjs");
  if (
    existsSync(toolingE2e) &&
    readFileSync(toolingE2e, "utf8").includes(
      "regression guard marker scanner validates focused and plain fixture files through its CLI",
    )
  ) {
    return [];
  }
  return rows.map((name) => ({ file: "scripts/check-regression-guards.mjs", name }));
}

function consolidationDeletionEvidence(currentFiles = null, currentLexical = null) {
  const cache = cacheRoot;
  const groups = [];
  const pending = [];
  const maps = [];
  const add = (collection, file, name, replacement, assertions, status, source) => {
    collection.push({
      file,
      name,
      replacement: replacement ?? null,
      assertions: assertions ?? [],
      status,
      source,
    });
  };
  const readMap = (name) => {
    const path = resolve(cache, name);
    if (!existsSync(path)) return null;
    const map = JSON.parse(readFileSync(path, "utf8"));
    maps.push({ map: name, status: map.status ?? null });
    return map;
  };

  const markdown = readMap("markdown-deletions.json");
  for (const item of markdown?.deletedCases ?? [])
    add(
      groups,
      item.file,
      item.name,
      item.replacementJourney,
      item.assertionLocations,
      item.status ?? "deleted",
      "markdown-deletions.json",
    );
  const mdx = readMap("mdx-deletions.json");
  for (const item of mdx?.candidateCases ?? []) {
    if (item.disposition?.startsWith("deleted"))
      add(
        groups,
        item.file,
        item.name,
        item.replacement,
        item.replacementAssertions,
        item.disposition,
        "mdx-deletions.json",
      );
  }
  const tooling = readMap("tooling-deletions.json");
  for (const item of tooling?.deletedCases ?? []) {
    for (const name of item.caseNames ?? [])
      add(groups, item.file, name, item.replacement, [], "deleted", "tooling-deletions.json");
  }
  const search = readMap("search-deletions.json");
  for (const item of search?.cases ?? []) {
    if (item.disposition?.startsWith("deleted"))
      add(
        groups,
        search.source,
        item.name,
        search.workflow,
        [item.workflow_receipt, item.assertion],
        item.disposition,
        "search-deletions.json",
      );
  }
  const functions = readMap("functions-deletions.json");
  for (const item of functions?.candidateCases ?? [])
    add(
      groups,
      item.file,
      item.name,
      functions.replacement,
      item.replacementAssertions,
      functions.status ?? "deleted",
      "functions-deletions.json",
    );
  const rust = readMap("rust-deletions.json");
  for (const item of rust?.removedCases ?? [])
    add(
      groups,
      item.file,
      item.functionName ?? "(unnamed Rust test)",
      null,
      [],
      "removed",
      "rust-deletions.json",
    );
  for (const item of rust?.ignoredTestsRemoved ?? []) {
    const separator = item.lastIndexOf(":");
    add(
      groups,
      separator > 0 ? item.slice(0, separator) : item,
      separator > 0 ? item.slice(separator + 1) : "(ignored test)",
      null,
      [],
      "removed",
      "rust-deletions.json",
    );
  }
  const vendor = readMap("vendor-deletions.json");
  for (const file of vendor?.removed_vendor_files ?? []) {
    for (const name of file.names ?? [])
      add(
        groups,
        file.path,
        name,
        "scripts/qa-docx-authoring.mjs",
        [],
        vendor.status ?? "removed",
        "vendor-deletions.json",
      );
  }

  const html = readMap("html-deletions.json");
  if (html && html.deletedCount === 0) {
    for (const item of html.deletions ?? [])
      add(pending, item[0], item[1], item[2], [], html.status ?? "pending", "html-deletions.json");
  }
  const isCompletedLedgerStatus = (status) =>
    Boolean(status) &&
    /(deleted|complete|completed|pass|passed|removed|verified)/i.test(status) &&
    !/(awaiting|draft|failed|partial|pending|proposed)/i.test(status);
  const shell = readMap("shell-deletions.json");
  for (const item of shell?.deletions ?? [])
    add(
      isCompletedLedgerStatus(shell.status) ? groups : pending,
      item.file,
      item.case,
      item.replacement,
      [item.evidence],
      shell.status ?? "pending",
      "shell-deletions.json",
    );
  const state = readMap("state-deletions.json");
  for (const item of state?.candidateCases ?? [])
    add(
      isCompletedLedgerStatus(item.disposition ?? state.status) ? groups : pending,
      item.file,
      item.name,
      item.replacementWorkflow,
      [],
      item.disposition ?? state.status ?? "pending",
      "state-deletions.json",
    );
  const formats = readMap("formats-deletions.json");
  for (const item of formats?.removedCases ?? [])
    add(groups, item.file, item.name, formats.workflow, [], "deleted", "formats-deletions.json");

  const stateReconciliation = {
    checkpointCaseCount: null,
    ledgerCaseCount: state?.caseCount ?? 0,
    missingFromLedger: [],
  };
  const checkpointPath = resolve(cache, "checkpoint-r3-inventory.json");
  if (existsSync(checkpointPath) && state) {
    const checkpoint = JSON.parse(readFileSync(checkpointPath, "utf8"));
    const checkpointState = checkpoint.files.flatMap((file) =>
      file.file.startsWith("src/state/")
        ? file.cases.map((item) => ({ file: file.file, name: item.name }))
        : [],
    );
    const ledgerState = [...(state.candidateCases ?? []), ...(state.retainedCases ?? [])];
    stateReconciliation.checkpointCaseCount = checkpointState.length;
    stateReconciliation.missingFromLedger = checkpointState.filter(
      (item) =>
        !ledgerState.some(
          (candidate) =>
            item.file === candidate.file &&
            (item.name === candidate.name || item.name.endsWith(` > ${candidate.name}`)),
        ),
    );
  }

  const uniqueDeleted = new Set(groups.map((item) => `${item.file}\n${item.name}`));
  const uniqueRows = (rows) =>
    new Set(rows.map((item) => `${item.file}\n${item.name ?? item.case ?? ""}`)).size;
  const markdownScope = markdown
    ? {
        historicalScope: markdown.fullInventory?.runtimeCaseCount ?? null,
        priorDeleted: markdown.priorDeletedCaseCount ?? 0,
        currentCleanupRemoved:
          markdown.cleanupEvidence?.removedExpandedCases ??
          markdown.approvedExpandedDeletedCaseCount ??
          0,
        currentCleanupRetained:
          markdown.cleanupEvidence?.retainedExpandedCases ?? markdown.retainedRuntimeCaseCount ?? 0,
        currentCleanupInventory:
          markdown.currentInventoryBeforeApprovedCleanup?.runtimeCaseCount ?? null,
        mapStatus: markdown.status ?? null,
        focusedReceiptStatus: markdown.focusedBrowserPass?.status ?? null,
      }
    : null;
  const ledgerReconciliation = {
    source: "saved cache ledgers; no new Vitest collection",
    completionRule:
      "Map receipt/status is reported verbatim; pending/proposed rows are not completed deletions. Root must reconcile source and execution counts before closure.",
    markdown: markdownScope,
    mdx: mdx ? { recordedDeleted: mdx.deletedCount ?? 0, mapStatus: mdx.status ?? null } : null,
    html: html ? { recordedDeleted: html.deletedCount ?? 0, mapStatus: html.status ?? null } : null,
    search: search
      ? {
          recordedDeleted: (search.cases ?? []).filter((item) =>
            item.disposition?.startsWith("deleted"),
          ).length,
          mapStatus: search.status ?? null,
        }
      : null,
    functions: functions
      ? { recordedDeleted: functions.deletedCount ?? 0, mapStatus: functions.status ?? null }
      : null,
    tooling: tooling
      ? {
          recordedDeleted: tooling.deletedCaseCount ?? 0,
          deletedFiles: tooling.deletedFileCount ?? 0,
          mapStatus: tooling.status ?? null,
        }
      : null,
    rust: rust
      ? {
          lexicalOriginal: rust.originalTestAttributeCount ?? null,
          lexicalRemoved:
            rust.removedTestAttributeCount ??
            (rust.removedCases?.length ?? 0) + (rust.ignoredTestsRemoved?.length ?? 0),
          approvedSurvivors: rust.approvedSurvivorCount ?? null,
          mapStatus: rust.status ?? "lexical-ledger",
        }
      : null,
    vendor: vendor
      ? {
          removedFiles: vendor.removed_vendor_files?.length ?? 0,
          removedLexicalDeclarations: vendor.removed_vendor_files?.reduce(
            (sum, item) => sum + (item.names?.length ?? 0),
            0,
          ),
          mapStatus: vendor.status ?? null,
        }
      : null,
    state: state
      ? {
          mappedCandidates: state.candidateCases?.length ?? 0,
          mappedRetained: state.retainedCases?.length ?? 0,
          mappedRows: uniqueRows([...(state.candidateCases ?? []), ...(state.retainedCases ?? [])]),
          checkpointRows: stateReconciliation.checkpointCaseCount,
          missingFromCheckpointMatch: stateReconciliation.missingFromLedger.length,
          mapStatus: state.status ?? null,
        }
      : null,
    shell: shell
      ? {
          recordedRemoved: isCompletedLedgerStatus(shell.status)
            ? (shell.deletions?.length ?? 0)
            : 0,
          pendingCandidates: isCompletedLedgerStatus(shell.status)
            ? 0
            : (shell.candidateCount ?? shell.deletions?.length ?? 0),
          mapStatus: shell.status ?? null,
        }
      : null,
    formats: formats
      ? {
          plannedCandidates: formats.counts?.plannedCandidates ?? 0,
          pendingCandidates:
            formats.counts?.pendingDocx ??
            Math.max(0, (formats.counts?.plannedCandidates ?? 0) - (formats.counts?.removed ?? 0)),
          recordedRemoved: formats.counts?.removed ?? 0,
          pendingDocx: formats.counts?.pendingDocx ?? 0,
          retainedExceptions: formats.counts?.retainedExceptions ?? 0,
          mapStatus: formats.status ?? null,
        }
      : null,
  };
  if (currentFiles) {
    const excludedFormatRoots = [
      "src/documents/html/",
      "src/documents/markdown/",
      "src/documents/mdx/",
      "src/documents/txt/",
    ];
    const currentFormatScope = currentFiles
      .filter(
        (file) =>
          file.file.startsWith("src/documents/") &&
          !excludedFormatRoots.some((prefix) => file.file.startsWith(prefix)),
      )
      .reduce((sum, file) => sum + file.caseCount, 0);
    ledgerReconciliation.formats.currentVitestScope = currentFormatScope;
    ledgerReconciliation.formats.currentAfterRetained = Math.max(
      0,
      currentFormatScope - (formats?.counts?.retainedExceptions ?? 0),
    );
  }
  const baseline = loadSnapshot(baselineInventoryPath);
  const historicalPreviousDeletions = {
    count: 433,
    source: "docs/TEST_QUALITY_INVENTORY_2026-10-06.md",
    relationship: "historical prior deletions; excluded from current ledger and runtime totals",
  };
  const lexicalReconciliation = {
    rust: {
      baselineAttributes: baseline?.lexicalOutsideVitest?.rust?.cases?.length ?? null,
      removedAttributes:
        rust?.removedTestAttributeCount ??
        (rust?.removedCases?.length ?? 0) + (rust?.ignoredTestsRemoved?.length ?? 0),
      currentAttributes: currentLexical?.rust?.cases?.length ?? null,
      execution: "not executed here; lexical inventory only; no Cargo receipt implied",
    },
    vendor: {
      baselineTestDeclarations:
        baseline?.lexicalOutsideVitest?.vendor?.testDeclarationLines ?? null,
      removedFiles: vendor?.removed_vendor_files?.length ?? 0,
      currentTestDeclarations: currentLexical?.vendor?.testDeclarationLines ?? null,
      execution: "not executed here; vendored lexical inventory only; outside Vitest",
    },
  };
  return {
    deletedCaseCount: groups.length,
    uniqueDeletedCaseCount: uniqueDeleted.size,
    pendingCaseCount: pending.length,
    historicalPreviousDeletions,
    lexicalReconciliation,
    stateReconciliation,
    ledgerReconciliation,
    groups,
    pending,
    maps,
    sourceMaps: [
      "functions-deletions.json",
      "formats-deletions.json",
      "html-deletions.json",
      "markdown-deletions.json",
      "mdx-deletions.json",
      "rust-deletions.json",
      "search-deletions.json",
      "shell-deletions.json",
      "state-deletions.json",
      "tooling-deletions.json",
      "vendor-deletions.json",
    ],
  };
}

function workflowInventory() {
  const candidates = walk(resolve(root, "scripts")).filter((path) =>
    /^qa-.*\.mjs$/.test(path.split("/").pop()),
  );
  const sources = [];
  const names = new Set();
  const assertions = new Set();
  const tests = new Set();
  for (const file of candidates) {
    const source = readFileSync(file, "utf8");
    const matches = [...source.matchAll(/\bname\s*:\s*["'`]([^"'`]+)["'`]/g)];
    const fileNames = [...new Set(matches.map((match) => match[1]))];
    const fileAssertions = [
      ...new Set(
        [...source.matchAll(/\bassertions\s*:\s*\[([\s\S]*?)\]/g)].flatMap((match) =>
          [...match[1].matchAll(/["'`]([^"'`]+)["'`]/g)].map((item) => item[1]),
        ),
      ),
    ];
    const fileTests = [
      ...new Set(
        [...source.matchAll(/\b(?:test|it|specify)(?:\.each)?\s*\(\s*["'`]([^"'`]+)["'`]/g)].map(
          (match) => match[1],
        ),
      ),
    ];
    if (!fileNames.length && !fileAssertions.length && !fileTests.length) continue;
    sources.push({
      file: rel(file),
      names: fileNames,
      workflowNames: fileNames,
      assertionNames: fileAssertions,
      testNames: fileTests,
    });
    for (const name of fileNames) names.add(name);
    for (const name of fileAssertions) assertions.add(name);
    for (const name of fileTests) tests.add(name);
  }
  return {
    sourceFiles: sources,
    names: [...names].sort(),
    workflowNames: [...names].sort(),
    assertionNames: [...assertions].sort(),
    testNames: [...tests].sort(),
    counts: {
      workflows: names.size,
      assertions: assertions.size,
      tests: tests.size,
    },
  };
}

function docxReceiptCandidates() {
  if (!existsSync(cacheRoot)) return [];
  const files = walk(cacheRoot).filter((path) => /.(?:json|log)$/.test(path));
  const candidates = [];
  for (const path of files) {
    const lines = readFileSync(path, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) continue;
      let entry;
      try {
        entry = JSON.parse(trimmed);
      } catch {
        continue;
      }
      const receipt =
        entry?.receipt?.journey === "docx-corpus-consolidation"
          ? entry.receipt
          : entry?.scope === "docx-corpus-consolidation"
            ? entry
            : null;
      if (!receipt || receipt.journey !== "docx-corpus-consolidation") continue;
      const fixtures = Array.isArray(receipt.fixtures) ? receipt.fixtures : [];
      const failures = Array.isArray(receipt.failures) ? receipt.failures : [];
      candidates.push({
        source: rel(path),
        mtimeMs: Number.isFinite(entry?.timestamp) ? Number(entry.timestamp) : statMtime(path),
        status: receipt.status ?? entry.status ?? "unknown",
        fixtureCount: Number(entry.fixtures ?? fixtures.length),
        fixtures,
        failures,
        stoppedEarly: receipt.stoppedEarly ?? entry.stoppedEarly ?? null,
        knownFeatureGaps: receipt.knownFeatureGaps ?? entry.knownFeatureGaps ?? [],
      });
    }
  }
  return candidates.sort((a, b) => a.mtimeMs - b.mtimeMs);
}

function statMtime(path) {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

function docxCorpusWorkflowInventory() {
  const workflowFile = resolve(root, "scripts/qa-docx-corpus-consolidation.mjs");
  const manifestFile = resolve(root, "scripts/lib/docx-corpus-qa-fixtures.mjs");
  if (!existsSync(workflowFile) || !existsSync(manifestFile)) {
    return { status: "absent", fixtures: [], assertionMapping: [] };
  }
  const manifestSource = readFileSync(manifestFile, "utf8");
  const names = [...manifestSource.matchAll(/^\s*name:\s*["']([^"']+)["']/gm)].map(
    (match) => match[1],
  );
  const receiptCandidates = docxReceiptCandidates();
  const mandatoryNames = names.filter((name) => name !== "00-real-wechat-docx-copy");
  const validFullPass = receiptCandidates
    .filter(
      (candidate) =>
        candidate.status === "pass" &&
        candidate.fixtureCount === mandatoryNames.length &&
        candidate.fixtures.length === mandatoryNames.length &&
        candidate.failures.length === 0 &&
        candidate.fixtures.every((fixture) => fixture.status === "pass") &&
        mandatoryNames.every((name) => candidate.fixtures.some((fixture) => fixture.name === name)),
    )
    .at(-1);
  const latestFullReceipt = receiptCandidates
    .filter((candidate) => candidate.fixtureCount === mandatoryNames.length)
    .at(-1);
  const receipt = validFullPass ?? latestFullReceipt ?? null;
  const receiptFixtures = new Map(
    (receipt?.fixtures ?? []).map((fixture) => [fixture.name, fixture]),
  );
  const fixtures = names.map((name) => ({
    name,
    optional: name === "00-real-wechat-docx-copy",
    status: receiptFixtures.get(name)?.status ?? (receipt ? "not-in-receipt" : "authored-not-run"),
    workflow: "docx-corpus-consolidation",
    receiptSource: receipt?.source ?? null,
    receiptStatus: receiptFixtures.get(name)?.status ?? null,
    byteLength: receiptFixtures.get(name)?.byteLength ?? null,
    sha256: receiptFixtures.get(name)?.sha256 ?? null,
    inputSha256: receiptFixtures.get(name)?.inputSha256 ?? null,
    outcomes: receiptFixtures.get(name)?.outcomes ?? [],
    assertions: [
      "assertRenderedFixture: visible text, bounds, source fidelity, and declared structure selectors",
      "editFixture: authored edit token where edit=true",
      "saveReadback: DOCX ZIP parts, byte length, SHA-256, and edit token",
      "close/reopen: active tab identity, rerendered text/structure, and unchanged saved SHA",
    ],
  }));
  return {
    status: validFullPass ? "pass" : latestFullReceipt ? "failed" : "authored-not-run",
    workflow: "docx-corpus-consolidation",
    workflowFile: rel(workflowFile),
    manifestFile: rel(manifestFile),
    fixtureCount: fixtures.length,
    mandatoryFixtureCount: fixtures.filter((fixture) => !fixture.optional).length,
    optionalFixtureCount: fixtures.filter((fixture) => fixture.optional).length,
    receiptSource: receipt?.source ?? null,
    receiptStatus: receipt?.status ?? null,
    receiptFixtureCount: receipt?.fixtureCount ?? 0,
    receiptFailureCount: receipt?.failures?.length ?? 0,
    receiptStoppedEarly: receipt?.stoppedEarly ?? null,
    receiptKnownFeatureGapCount: Array.isArray(receipt?.knownFeatureGaps)
      ? receipt.knownFeatureGaps.length
      : 0,
    fixtures,
    assertionMapping: [
      {
        function: "assertRenderedFixture",
        outcomes: ["visible text", "visible bounds", "source fidelity", "structure selectors"],
      },
      { function: "editFixture", outcomes: ["authored edit token", "visible edit"] },
      {
        function: "saveReadback",
        outcomes: ["DOCX ZIP", "source SHA-256", "saved bytes", "edit token"],
      },
      {
        function: "runDocxCorpusConsolidation",
        outcomes: ["close", "fresh reopen", "reopen SHA equality"],
      },
    ],
  };
}

function classify(file) {
  if (file.startsWith("src/documents/html/")) return "HTML editor/viewer & safety";
  if (file.startsWith("src/documents/markdown/")) return "Markdown parser/editor/projection";
  if (file.startsWith("src/documents/pdf/")) return "PDF viewer/editor/persistence";
  if (file.startsWith("src/documents/docx/")) return "DOCX viewer/editor/fidelity";
  if (file === "src/documents/ImageDocument.tsx") return "Image viewer/editor/persistence";
  if (file.startsWith("src/app/") || file.startsWith("src/settings/"))
    return "App lifecycle & UI state";
  if (file.startsWith("src/state/")) return "State, licensing & native boundaries";
  if (file.startsWith("scripts/")) return "Executable tooling contracts";
  return "Other source contract";
}

function recommendation(file) {
  if (file.includes("html"))
    return "Map overlapping positive UI behavior to native HTML browser workflow; retain unique sandbox/mutation rejection guards.";
  if (file.includes("markdown"))
    return "Map editor/parser round trips to whole-document native workflow or integration oracle; retain unique parser, source-map & invalid-input guards.";
  if (file.includes("pdf") || file.includes("docx") || file.includes("image"))
    return "Map user-visible edit/save/reopen behavior to format workflow; retain backend/codec boundary guards.";
  if (file.startsWith("src/app/") || file.startsWith("src/settings/"))
    return "Map lifecycle and persisted UI outcomes to browser workflow; retain native-only contract cases.";
  if (file.startsWith("scripts/"))
    return "Review command contract as executable acceptance; collapse duplicated source-shape checks only after command outcome exists.";
  return "Review individually for observable outcome, integration replacement, or unique boundary failure.";
}

function buildInventory() {
  const edgePolicy = loadEdgePolicy();
  const { cases, staticCases } = runtimeCases();
  const runtimeGates = runtimeAssertionGateInventory();
  const markerDetectorSelfTests = markerDetectorSelfTestInventory();
  const docxCorpusWorkflow = docxCorpusWorkflowInventory();
  const byFile = new Map();
  for (const item of cases) {
    if (!byFile.has(item.file)) byFile.set(item.file, []);
    byFile.get(item.file).push(item);
  }
  const files = [...byFile.entries()]
    .map(([file, fileCases]) => ({
      file,
      category: classify(file),
      caseCount: fileCases.length,
      parameterizedCaseCount: Math.max(
        0,
        fileCases.length - staticCases.filter((item) => item.file === file).length,
      ),
      hasParameterizedDefinitions:
        fileCases.length > staticCases.filter((item) => item.file === file).length,
      cases: fileCases,
      recommendation: recommendation(file),
    }))
    .sort((a, b) => b.caseCount - a.caseCount || a.file.localeCompare(b.file));

  const groups = new Map();
  for (const item of files) {
    const group = item.file.includes("/") ? item.file.slice(0, item.file.lastIndexOf("/")) : ".";
    const previous = groups.get(group) ?? { group, files: 0, cases: 0 };
    previous.files += 1;
    previous.cases += item.caseCount;
    groups.set(group, previous);
  }

  const inventory = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    project: "ViewRight",
    root: root,
    snapshot: "fresh-collection",
    collection: {
      command:
        "pnpm exec node --no-experimental-webstorage node_modules/vitest/vitest.mjs list --json --staticParse=false --no-file-parallelism --maxWorkers=1",
      include: [
        "src/**/*.{test,spec}.{ts,tsx}",
        "functions/**/*.{test,spec}.{ts,tsx}",
        "scripts/**/*.{test,spec}.mjs",
      ],
      exclude: ["vendor/**", ".cache/**", "artifacts/**", "dist/**"],
      runtimeCaseCount: cases.length,
      runtimeFileCount: files.length,
      staticCaseCount: staticCases.length,
      parameterizedExpansionDelta: cases.length - staticCases.length,
      caseCountsIncludeParameterizedRows: true,
    },
    executionEvidence: savedExecutionEvidence(),
    historicalReconciliation: {
      preTurnReference: {
        runtimeCaseCount: 2014,
        runtimeFileCount: 272,
        staticCaseCount: 1913,
        source:
          "docs/TESTING.md and docs/TEST_QUALITY_INVENTORY_2026-10-06.md r86 ledger, reconciled against exact tooling file cases",
      },
      toolingFilesRemovedDuringTurn: [
        {
          file: "scripts/check-mac-file-associations.test.mjs",
          expandedCases: 3,
          staticDeclarations: 2,
        },
        { file: "scripts/run-resource-matrix.test.mjs", expandedCases: 6, staticDeclarations: 6 },
        {
          file: "scripts/run-resource-native-first-open.test.mjs",
          expandedCases: 2,
          staticDeclarations: 2,
        },
        {
          file: "scripts/run-resource-native-scenarios.test.mjs",
          expandedCases: 2,
          staticDeclarations: 2,
        },
      ],
      testFileAddedDuringTurn: {
        file: "scripts/test-tooling-e2e.test.mjs",
        expandedCases: 4,
        staticDeclarations: 4,
      },
      reconciliation:
        "2014 pre-turn cases - 13 removed tooling cases + 4 added tooling-E2E cases = 2005 current checkpoint cases; 272 - 4 removed files + 1 added file = 269 files.",
    },
    files,
    topGroups: [...groups.values()].sort((a, b) => b.cases - a.cases).slice(0, 30),
    workflows: workflowInventory(),
    docxCorpusWorkflow,
    e2eExecution: e2eExecutionInventory(edgePolicy, docxCorpusWorkflow),
    edgePolicy,
    lexicalOutsideVitest: {
      rust: lexicalRustInventory(),
      vendor: lexicalVendorInventory(),
    },
    nodeTestContracts: nodeTestContractInventory(edgePolicy),
    nonE2ECensus: {
      status: "policy-enforced census; marker detector is covered through executable CLI workflow",
      markerDetectorSelfTests,
      markerDetectorConvertedRows: markerDetectorSelfTests.length === 0 ? 7 : 0,
      runtimeAssertionGates: runtimeGates.gates,
      runtimeAssertionGateCaseCount: runtimeGates.totalCaseCount,
      runtimeAssertionGateOptionalCaseCount: runtimeGates.optionalCaseCount,
      markerScanCli: {
        file: "scripts/check-regression-guards.mjs",
        command: "node scripts/check-regression-guards.mjs --scan-markers <fixture>",
        workflow: "scripts/test-tooling-e2e.test.mjs",
      },
    },
    guardReroutePlan,
    consolidationDeletionEvidence: consolidationDeletionEvidence(files, {
      rust: lexicalRustInventory(),
      vendor: lexicalVendorInventory(),
    }),
    conversionGuidance: {
      highestVolumeFiles: files
        .slice(0, 30)
        .map(({ file, caseCount, category, recommendation }) => ({
          file,
          caseCount,
          category,
          recommendation,
        })),
      retainedUniqueGuardExamples: [
        "rejects overlapping patches",
        "rejects a patch outside the mutation boundary",
        "rejects a mutation boundary that leaks out of the impact boundary",
        "rejects an impact boundary outside the editable body",
        "rejects a stale exact slice (expectedText guard)",
        "a stale inverse fails closed instead of guessing",
      ],
      retainedGuardRule:
        "Retain isolated case only when it proves a unique failure unreachable through valid user workflow; record exact failure and replacement coverage.",
      unconvertedAreas: [
        "source serialization and source-map edge cases",
        "HTML mutation and sandbox safety",
        "PDF save planning and native IPC authority",
        "external-file conflicts and session restoration races",
        "listener freshness, licensing/update failures, and async preference hydration",
      ],
      thousandsGoal: `Current runtime collection is ${cases.length} cases across ${files.length} files. Existing workflow receipts describe prior reductions, but this inventory does not treat any surviving case as justified until mapped to a workflow, integration oracle, or uniquely necessary guard.`,
    },
  };
  const baseline = loadSnapshot(baselineInventoryPath);
  const checkpoint = loadSnapshot(checkpointInventoryPath);
  inventory.historicalReconciliation.baselineSnapshot = baseline
    ? {
        source: rel(baselineInventoryPath),
        runtimeCaseCount: baseline.collection?.runtimeCaseCount ?? null,
        runtimeFileCount: baseline.collection?.runtimeFileCount ?? null,
      }
    : null;
  inventory.historicalReconciliation.checkpointSnapshot = checkpoint
    ? {
        source: rel(checkpointInventoryPath),
        runtimeCaseCount: checkpoint.collection?.runtimeCaseCount ?? null,
        runtimeFileCount: checkpoint.collection?.runtimeFileCount ?? null,
      }
    : null;
  inventory.historicalReconciliation.baselineToCheckpoint = baseline
    ? snapshotDiff(baseline, checkpoint, edgePolicy)
    : null;
  inventory.historicalReconciliation.baselineToCurrent = baseline
    ? snapshotDiff(baseline, inventory, edgePolicy)
    : null;
  return inventory;
}

function matchesE2eFile(file, patterns) {
  return patterns.some(({ path }) => {
    if (path.endsWith("/**/*.test.ts"))
      return (
        file.startsWith(path.slice(0, -"/**/*.test.ts".length) + "/") && file.endsWith(".test.ts")
      );
    if (path.endsWith("/**/*.test.tsx"))
      return (
        file.startsWith(path.slice(0, -"/**/*.test.tsx".length) + "/") && file.endsWith(".test.tsx")
      );
    if (path.endsWith("/*.mjs"))
      return file.startsWith(path.slice(0, -"/*.mjs".length) + "/") && file.endsWith(".mjs");
    return file === path;
  });
}

function checkPolicy(inventory) {
  const policy = inventory.edgePolicy;
  const errors = [];
  const entries = policy.exceptionCases;
  const vitestEntries = entries.filter((entry) => entry.kind === "vitest");
  const rustEntries = entries.filter((entry) => entry.kind === "rust");
  const gateEntries = entries.filter((entry) => entry.kind === "runtime-integration-gate");
  const duplicateKeys = new Set();
  for (const entry of entries) {
    const key = `${entry.kind}:${entry.file}:${entry.name}`;
    if (duplicateKeys.has(key)) errors.push(`duplicate policy entry: ${key}`);
    duplicateKeys.add(key);
  }
  const policyExpandedCases = entries.reduce((sum, entry) => sum + (entry.expandedCount ?? 1), 0);
  if (policyExpandedCases !== policy.approvedExpandedCases)
    errors.push("policy approvedExpandedCases does not match exact rows");
  if (policyExpandedCases > policy.maximumExpandedCases) {
    errors.push(`policy exceptions exceed maximum ${policy.maximumExpandedCases}`);
  }
  const policyByCategory = Object.fromEntries(
    [...new Set(entries.map((entry) => entry.category))].map((category) => [
      category,
      entries
        .filter((entry) => entry.category === category)
        .reduce((sum, entry) => sum + (entry.expandedCount ?? 1), 0),
    ]),
  );
  for (const [category, expected] of Object.entries(policy.targetByCategory ?? {})) {
    if ((policyByCategory[category] ?? 0) !== expected)
      errors.push(
        `policy category ${category} has ${policyByCategory[category] ?? 0}, expected ${expected}`,
      );
  }
  const vitestKeys = new Set(vitestEntries.map((entry) => `${entry.file}\n${entry.name}`));
  const e2eFiles = policy.e2eFiles ?? [];
  const unknownNonE2e = [];
  for (const file of inventory.files) {
    for (const testCase of file.cases) {
      const key = `${file.file}\n${testCase.name}`;
      if (vitestKeys.has(key) || matchesE2eFile(file.file, e2eFiles)) continue;
      unknownNonE2e.push({ file: file.file, name: testCase.name });
    }
  }
  const rustCases = inventory.lexicalOutsideVitest.rust.cases;
  const rustKeys = new Set(rustEntries.map((entry) => `${entry.file}:${entry.name}`));
  const unknownRust = rustCases.filter(
    (item) => !rustKeys.has(`${item.file}:${item.functionName}`),
  );
  const missingApprovedVitest = vitestEntries.filter(
    (entry) =>
      !inventory.files.some(
        (file) =>
          file.file === entry.file && file.cases.some((testCase) => testCase.name === entry.name),
      ),
  );
  const missingApprovedRust = rustEntries.filter(
    (entry) =>
      !rustCases.some((item) => item.file === entry.file && item.functionName === entry.name),
  );
  const runtimeGateRows = (inventory.nonE2ECensus.runtimeAssertionGates ?? []).flatMap((gate) =>
    (gate.caseNames ?? []).map((name) => `${gate.file}\n${name}`),
  );
  const approvedGateKeys = new Set(gateEntries.map((entry) => `${entry.file}\n${entry.name}`));
  const unknownRuntimeGates = runtimeGateRows.filter((key) => !approvedGateKeys.has(key));
  const missingApprovedGates = gateEntries.filter(
    (entry) => !runtimeGateRows.includes(`${entry.file}\n${entry.name}`),
  );
  if (unknownNonE2e.length > 0)
    errors.push(`unknown non-E2E Vitest cases: ${unknownNonE2e.length}`);
  if (unknownRust.length > 0) errors.push(`unknown Rust lexical cases: ${unknownRust.length}`);
  if (missingApprovedVitest.length > 0)
    errors.push(
      `approved Vitest policy cases missing from inventory: ${missingApprovedVitest.length}`,
    );
  if (missingApprovedRust.length > 0)
    errors.push(
      `approved Rust policy cases missing from lexical inventory: ${missingApprovedRust.length}`,
    );
  if (unknownRuntimeGates.length > 0)
    errors.push(`unknown runtime integration gate cases: ${unknownRuntimeGates.length}`);
  if (missingApprovedGates.length > 0)
    errors.push(
      `approved runtime integration gate cases missing from inventory: ${missingApprovedGates.length}`,
    );
  if (
    inventory.nodeTestContracts.caseCount >
    (policy.zeroAllowedScopes.functionsNodeContracts?.maximumExpandedCases ?? 0)
  ) {
    errors.push(`Node contract cases remain: ${inventory.nodeTestContracts.caseCount}`);
  }
  const vendor = inventory.lexicalOutsideVitest.vendor;
  if (
    vendor.testDeclarationLines >
    (policy.zeroAllowedScopes.vendorUnitTests?.maximumDeclarations ?? 0)
  ) {
    errors.push(`vendor unit-test declarations remain: ${vendor.testDeclarationLines}`);
  }
  const inlineGuardCount = inventory.nonE2ECensus.markerDetectorSelfTests.length;
  if (inlineGuardCount > (policy.zeroAllowedScopes.inlineGuardSelfTests?.maximumCases ?? 0)) {
    errors.push(`inline guard self-tests remain: ${inlineGuardCount}`);
  }
  const survivingApprovedVitest = inventory.files.reduce(
    (sum, file) =>
      sum +
      file.cases.filter((testCase) => vitestKeys.has(`${file.file}\n${testCase.name}`)).length,
    0,
  );
  const runtimeAssertionGateCases = inventory.nonE2ECensus.runtimeAssertionGateCaseCount ?? 0;
  const liveGlobalNonE2e =
    survivingApprovedVitest +
    unknownNonE2e.length +
    rustCases.length +
    inventory.nodeTestContracts.caseCount +
    vendor.testDeclarationLines +
    inlineGuardCount +
    runtimeAssertionGateCases;
  if (liveGlobalNonE2e > policy.maximumExpandedCases) {
    errors.push(
      `global non-E2E live cases exceed maximum ${policy.maximumExpandedCases}: ${liveGlobalNonE2e}`,
    );
  }
  if (liveGlobalNonE2e !== policy.approvedExpandedCases)
    errors.push(
      `global non-E2E live cases do not equal approved final target ${policy.approvedExpandedCases}: ${liveGlobalNonE2e}`,
    );
  return {
    ok: errors.length === 0,
    errors,
    summary: {
      maximumExpandedCases: policy.maximumExpandedCases,
      policyExpandedCases,
      policyByCategory,
      approvedExceptionRows: policy.approvedExpandedCases,
      survivingApprovedVitest,
      unknownNonE2e: unknownNonE2e.length,
      unknownNonE2ePreview: unknownNonE2e.slice(0, 20),
      rustApproved: rustCases.length - unknownRust.length,
      rustUnknown: unknownRust.length,
      missingApprovedVitest: missingApprovedVitest.length,
      missingApprovedRust: missingApprovedRust.length,
      unknownRuntimeGates: unknownRuntimeGates.length,
      missingApprovedGates: missingApprovedGates.length,
      nodeContracts: inventory.nodeTestContracts.caseCount,
      vendorUnitTests: vendor.testDeclarationLines,
      inlineGuardSelfTests: inlineGuardCount,
      runtimeAssertionGateCases,
      liveGlobalNonE2e,
      unapprovedNonE2e:
        unknownNonE2e.length +
        unknownRust.length +
        unknownRuntimeGates.length +
        inventory.nodeTestContracts.caseCount +
        vendor.testDeclarationLines +
        inlineGuardCount,
    },
  };
}

const args = process.argv.slice(2);
const fromIndex = args.indexOf("--from");
const fromArgument = fromIndex >= 0 ? args[fromIndex + 1] : null;
const outputArgument = args.find((arg, index) => {
  if (arg.startsWith("--")) return false;
  if (fromIndex >= 0 && index === fromIndex + 1) return false;
  return true;
});
const output =
  args.includes("--stdout") || (fromArgument && !outputArgument)
    ? null
    : resolve(root, outputArgument ?? defaultOutput);
const inventory = fromArgument
  ? JSON.parse(readFileSync(resolve(root, fromArgument), "utf8"))
  : buildInventory();
if (fromArgument) {
  const fromPath = resolve(root, fromArgument);
  inventory.edgePolicy = loadEdgePolicy();
  inventory.snapshot = rel(fromPath);
  inventory.consolidationDeletionEvidence = consolidationDeletionEvidence(
    inventory.files,
    inventory.lexicalOutsideVitest,
  );
  inventory.executionEvidence = savedExecutionEvidence() ?? inventory.executionEvidence ?? null;
  inventory.workflows = workflowInventory();
  inventory.docxCorpusWorkflow = docxCorpusWorkflowInventory();
  inventory.e2eExecution = e2eExecutionInventory(
    inventory.edgePolicy,
    inventory.docxCorpusWorkflow,
  );
  const runtimeGates = runtimeAssertionGateInventory();
  inventory.nonE2ECensus = {
    ...(inventory.nonE2ECensus ?? {}),
    markerDetectorSelfTests: markerDetectorSelfTestInventory(),
    markerDetectorConvertedRows: markerDetectorSelfTestInventory().length === 0 ? 7 : 0,
    runtimeAssertionGates: runtimeGates.gates,
    runtimeAssertionGateCaseCount: runtimeGates.totalCaseCount,
    runtimeAssertionGateOptionalCaseCount: runtimeGates.optionalCaseCount,
  };
  const baseline = loadSnapshot(baselineInventoryPath);
  const checkpoint = loadSnapshot(checkpointInventoryPath);
  inventory.historicalReconciliation = {
    ...(inventory.historicalReconciliation ?? {}),
    baselineSnapshot: baseline
      ? {
          source: rel(baselineInventoryPath),
          runtimeCaseCount: baseline.collection?.runtimeCaseCount ?? null,
          runtimeFileCount: baseline.collection?.runtimeFileCount ?? null,
        }
      : null,
    checkpointSnapshot: checkpoint
      ? {
          source: rel(checkpointInventoryPath),
          runtimeCaseCount: checkpoint.collection?.runtimeCaseCount ?? null,
          runtimeFileCount: checkpoint.collection?.runtimeFileCount ?? null,
        }
      : null,
    baselineToCheckpoint: baseline
      ? snapshotDiff(baseline, checkpoint, inventory.edgePolicy)
      : null,
    baselineToCurrent: baseline ? snapshotDiff(baseline, inventory, inventory.edgePolicy) : null,
  };
}
if (process.argv.includes("--check-policy")) {
  inventory.policyCheck = checkPolicy(inventory);
  if (!inventory.policyCheck.ok) process.exitCode = 1;
}
const serialized = JSON.stringify(inventory, null, 2) + "\n";
if (output) {
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, serialized);
  console.log(
    JSON.stringify({
      output: rel(output),
      runtimeCaseCount: inventory.collection.runtimeCaseCount,
      runtimeFileCount: inventory.collection.runtimeFileCount,
    }),
  );
} else {
  process.stdout.write(serialized);
}

if (process.argv.includes("--case-doc")) {
  const caseDoc = resolve(root, "docs/TEST_INVENTORY_CASES_2026-10-07.md");
  const rows = inventory.files.flatMap((file) =>
    file.cases.map((item) => {
      const name = item.name.replaceAll("|", "\\|").replaceAll("\n", "\\n");
      return `| ${file.file} | ${item.line ?? ""} | ${item.column ?? ""} | ${name} |`;
    }),
  );
  const deletionEvidence = inventory.consolidationDeletionEvidence;
  const cell = (value) =>
    String(value ?? "")
      .replaceAll("|", "\\|")
      .replaceAll("\n", "\\n");
  const deletedRows = (deletionEvidence.groups ?? []).map(
    (item) =>
      `| ${cell(item.source)} | ${cell(item.file)} | ${cell(item.name)} | ${cell(item.status)} | ${cell(item.replacement)} | ${cell(item.assertions?.join("; "))} |`,
  );
  const pendingRows = (deletionEvidence.pending ?? []).map(
    (item) =>
      `| ${cell(item.source)} | ${cell(item.file)} | ${cell(item.name)} | ${cell(item.status)} | ${cell(item.replacement)} |`,
  );
  const policyRows = (inventory.edgePolicy?.exceptionCases ?? []).map(
    (item) =>
      `| ${cell(item.category)} | ${cell(item.file)} | ${cell(item.name)} | ${cell(item.reason)} | ${cell(item.protects)} |`,
  );
  const e2eRows = [
    ...(inventory.edgePolicy?.e2eSuites ?? []).map(
      (suite) =>
        `| ${cell(suite.name)} | ${cell(suite.runner)} | ${cell(suite.expandedCaseCount ?? suite.assertionCount ?? "separate receipt")} | ${cell(suite.scope)} |`,
    ),
    `| docx-corpus-manifest | ${cell(inventory.docxCorpusWorkflow?.workflowFile ?? "scripts/qa-docx-corpus-consolidation.mjs")} | ${cell(inventory.docxCorpusWorkflow?.fixtureCount ?? 25)} (${cell(inventory.docxCorpusWorkflow?.mandatoryFixtureCount ?? 24)} mandatory + ${cell(inventory.docxCorpusWorkflow?.optionalFixtureCount ?? 1)} optional) | product-level DOCX corpus workflow; ${cell(inventory.docxCorpusWorkflow?.receiptStatus ?? "full receipt pending")} ${cell(inventory.docxCorpusWorkflow?.receiptSource ?? "")}|`,
    ...(inventory.workflows?.sourceFiles ?? []).flatMap((source) =>
      source.workflowNames.map(
        (name) => `| browser workflow | ${cell(source.file)} | ${cell(name)} | separate receipt |`,
      ),
    ),
  ];
  const workflowRows = (inventory.workflows?.sourceFiles ?? []).map(
    (source) =>
      `| ${cell(source.file)} | ${cell(source.workflowNames?.join("; "))} | ${cell(source.assertionNames?.join("; "))} | ${cell(source.testNames?.join("; "))} |`,
  );
  const gateOptionalCases = inventory.nonE2ECensus.runtimeAssertionGateOptionalCaseCount ?? 0;
  const gateTotalCases = inventory.nonE2ECensus.runtimeAssertionGateCaseCount ?? 0;
  const gateMandatoryCases = Math.max(0, gateTotalCases - gateOptionalCases);
  const docxCorpus = inventory.docxCorpusWorkflow ?? { fixtures: [], assertionMapping: [] };
  const markdown = [
    "# ViewRight runtime case inventory — 2026-10-07",
    "",
    `Generated by [scripts/test-inventory.mjs](../scripts/test-inventory.mjs) using \`${inventory.collection.command}\`. Snapshot: \`${inventory.snapshot ?? "unspecified"}\`. This appendix lists every collected root Vitest case (${inventory.collection.runtimeCaseCount} cases across ${inventory.collection.runtimeFileCount} files), including expanded parameterized rows. Vendor and Rust lexical inventories are separate in [TEST_INVENTORY_2026-10-07.md](TEST_INVENTORY_2026-10-07.md).`,
    "",
    "## Saved current execution anchor",
    "",
    inventory.executionEvidence
      ? `Primary saved execution evidence reports ${inventory.executionEvidence.runtimeCaseCount} passing Vitest cases across ${inventory.executionEvidence.runtimeFileCount} files (${inventory.executionEvidence.source}). This is an execution count, while case names below come from the saved collection checkpoint; no new collection is performed by \`--from\`.`
      : "No saved current execution report was available; collection checkpoint remains historical.",
    "",
    "| File | Line | Column | Runtime case name |",
    "|---|---:|---:|---|",
    ...rows,
    "",
    "## Node `--test` contracts outside Vitest",
    "",
    `These ${inventory.nodeTestContracts.caseCount} cases across ${inventory.nodeTestContracts.files} files run through Node's --test runner and are outside Vitest collection.`,
    "",
    "| File | Line | Contract case |",
    "|---|---:|---|",
    ...inventory.nodeTestContracts.contracts.flatMap((contract) =>
      contract.cases.map(
        (item) => `| ${contract.file} | ${item.line} | ${item.name.replaceAll("|", "\\|")} |`,
      ),
    ),
    "",
    "## Node subprocess E2E files",
    "",
    `These ${inventory.nodeTestContracts.e2eCaseCount ?? 0} cases run as Node subprocess E2E and are excluded from the zero-allowed isolated Node contract census.`,
    "",
    "| File | Cases |",
    "|---|---:|",
    ...(inventory.nodeTestContracts.e2eFiles ?? []).map(
      (contract) => `| ${contract.file} | ${contract.caseCount} |`,
    ),
    "",
    "## Rust lexical inventory (excluded from Vitest)",
    "",
    `These ${inventory.lexicalOutsideVitest.rust.cases.length} Rust test attributes across ${inventory.lexicalOutsideVitest.rust.files} files are lexical entries only; no Cargo execution is implied.`,
    "",
    "| File | Line | Attribute | Function |",
    "|---|---:|---|---|",
    ...inventory.lexicalOutsideVitest.rust.cases.map(
      (item) => `| ${item.file} | ${item.line} | ${item.attribute} | ${item.functionName ?? ""} |`,
    ),
    "",
    "## Vendored lexical inventory (excluded from Vitest)",
    "",
    `These ${inventory.lexicalOutsideVitest.vendor.cases.length} test declarations and ${inventory.lexicalOutsideVitest.vendor.describes.length} describe declarations across ${inventory.lexicalOutsideVitest.vendor.files} vendored test files are lexical entries only; vendor tests are excluded by Vitest config.`,
    "",
    "| File | Line | Kind | Name |",
    "|---|---:|---|---|",
    ...inventory.lexicalOutsideVitest.vendor.cases
      .concat(inventory.lexicalOutsideVitest.vendor.describes)
      .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
      .map(
        (item) =>
          `| ${item.file} | ${item.line} | ${item.kind} | ${(item.name ?? "").replaceAll("|", "\\|")} |`,
      ),
    "",
    "## Runtime assertion gates outside named test runners",
    "",
    `Inventory records ${gateMandatoryCases} mandatory generated corpus evaluations plus ${gateOptionalCases} optional real-wechat evaluation in non-E2E integration gates. These rows are not hidden behind a test-runner label; they require product-level E2E replacement or explicit budget approval.`,
    "",
    "| File | Kind | Evaluations | Internal source | Status |",
    "|---|---|---:|---|---|",
    ...(inventory.nonE2ECensus.runtimeAssertionGates ?? []).flatMap((item) =>
      (item.caseNames ?? []).map(
        (name) =>
          `| ${cell(item.file)} | ${cell(item.kind)} | 1 | ${cell(item.source)} :: ${cell(name)} | unconverted |`,
      ),
    ),
    "",
    "## Recorded deletion ledger",
    "",
    `Historical pre-turn audit: [TEST_QUALITY_INVENTORY_2026-10-06](TEST_QUALITY_INVENTORY_2026-10-06.md) records 433 original deletions. Current cache ledgers record ${deletionEvidence.deletedCaseCount} entries (${deletionEvidence.uniqueDeletedCaseCount ?? deletionEvidence.deletedCaseCount} unique file/case keys); each row preserves source map, status, replacement workflow, and assertion receipt.`,
    "",
    "| Ledger | File | Deleted case/function | Status | Replacement workflow | Assertion receipt |",
    "|---|---|---|---|---|---|",
    ...deletedRows,
    "",
    "## Pending mapped candidates",
    "",
    `These ${deletionEvidence.pendingCaseCount} rows are preserved from ledgers whose status is pending/proposed; they are not counted as completed deletions.`,
    "",
    "| Ledger | File | Candidate case | Ledger status | Planned replacement |",
    "|---|---|---|---|---|",
    ...pendingRows,
    "",
    "## Baseline-to-snapshot exact diff",
    "",
    "Diff keys are file + full expanded case name. E2E-boundary rows are labeled separately; no suffix or category-only matching is used.",
    "",
    ...(inventory.historicalReconciliation?.baselineToCurrent
      ? [
          `Baseline: ${inventory.historicalReconciliation.baselineToCurrent.from.runtimeCaseCount} cases / ${inventory.historicalReconciliation.baselineToCurrent.from.runtimeFileCount} files; snapshot: ${inventory.historicalReconciliation.baselineToCurrent.to.runtimeCaseCount} cases / ${inventory.historicalReconciliation.baselineToCurrent.to.runtimeFileCount} files. Deleted expanded cases: ${inventory.historicalReconciliation.baselineToCurrent.counts.deletedExpandedCases} (Vitest ${inventory.historicalReconciliation.baselineToCurrent.counts.deletedVitestCases}, E2E boundary ${inventory.historicalReconciliation.baselineToCurrent.counts.deletedE2eCases}). Added expanded cases: ${inventory.historicalReconciliation.baselineToCurrent.counts.addedExpandedCases}.`,
          `Deleted files: ${inventory.historicalReconciliation.baselineToCurrent.files.deleted.length}; added files: ${inventory.historicalReconciliation.baselineToCurrent.files.added.length}. Full deleted file/case rows follow.`,
          "",
          "| Boundary | Deleted file | Full expanded case name |",
          "|---|---|---|",
          ...inventory.historicalReconciliation.baselineToCurrent.deletedCases.map(
            (item) => `| ${cell(item.boundary)} | ${cell(item.file)} | ${cell(item.name)} |`,
          ),
        ]
      : ["No baseline snapshot was available for exact diff."]),
    "",
    "## Ledger reconciliation",
    "",
    `Saved-map reconciliation is ${cell(deletionEvidence.ledgerReconciliation?.source)}; map receipt/status is reported without converting it into a final deletion claim. Historical prior deletions (433) remain linked separately; Rust/vendor lexical removals are not added to runtime rows.`,
    "",
    "| Lane | Recorded/current or pending count | Status/source |",
    "|---|---:|---|",
    ...Object.entries(deletionEvidence.ledgerReconciliation ?? {})
      .filter(([key]) => !["source", "completionRule"].includes(key))
      .map(([lane, value]) => {
        const count =
          value?.currentVitestScope != null
            ? `${value.currentVitestScope} current Vitest; ${value.currentAfterRetained} after retained; map pending ${value.pendingCandidates ?? 0}`
            : (value?.currentCleanupRemoved ??
              value?.recordedDeleted ??
              value?.mappedCandidates ??
              value?.pendingCandidates ??
              value?.pending ??
              value?.recordedRemoved ??
              value?.lexicalRemoved ??
              value?.removedFiles ??
              "");
        const status =
          value?.mapStatus ??
          (value?.currentCleanupRetained != null ? `retained ${value.currentCleanupRetained}` : "");
        return `| ${cell(lane)} | ${cell(count)} | ${cell(status)} |`;
      }),
    "",
    "| Reconciliation anchor | Count | Evidence/classification |",
    "|---|---:|---|",
    `| Historical prior deletions | ${deletionEvidence.historicalPreviousDeletions?.count ?? 433} | ${cell(deletionEvidence.historicalPreviousDeletions?.source)}; excluded from current ledger/runtime totals |`,
    `| Rust lexical attributes removed | ${deletionEvidence.lexicalReconciliation?.rust?.removedAttributes ?? ""} | ${cell(deletionEvidence.lexicalReconciliation?.rust?.execution)} |`,
    `| Vendor lexical test declarations at baseline | ${deletionEvidence.lexicalReconciliation?.vendor?.baselineTestDeclarations ?? ""} | ${deletionEvidence.lexicalReconciliation?.vendor?.removedFiles ?? ""} removed vendor files; ${cell(deletionEvidence.lexicalReconciliation?.vendor?.execution)} |`,
    "",
    "## State ledger reconciliation",
    "",
    `State checkpoint contains ${deletionEvidence.stateReconciliation?.checkpointCaseCount ?? "unknown"} expanded cases; current state ledger records ${deletionEvidence.stateReconciliation?.ledgerCaseCount ?? "unknown"}. ${deletionEvidence.stateReconciliation?.missingFromLedger?.length ?? 0} checkpoint rows are absent from current ledger; any such rows remain listed here for reconciliation before deletion claims:`,
    "",
    "| File | Checkpoint case absent from state ledger |",
    "|---|---|",
    ...(deletionEvidence.stateReconciliation?.missingFromLedger ?? []).map(
      (item) => `| ${cell(item.file)} | ${cell(item.name)} |`,
    ),
    "",
    "## Ratified non-E2E exceptions",
    "",
    "Policy rows are exact expanded names; global maximum is 50. Functions/Node, vendor tests, inline guard self-tests, and runtime integration gates have zero allowance unless individually added by exact name.",
    "",
    "| Category | File | Exact expanded name/function | Why valid E2E cannot reach it | Severe failure protected |",
    "|---|---|---|---|---|",
    ...policyRows,
    "",
    "## Current E2E names and runners",
    "",
    "| Suite/workflow | Runner or source | Cases/assertions | Scope |",
    "|---|---|---:|---|",
    ...e2eRows,
    "",
    "## Registered workflow/assertion/test census",
    "",
    "Names are extracted from QA script registrations; workflow names, assertion names, and test names remain separate counts.",
    "",
    "| Source | Registered workflow names | Registered assertions | Registered tests |",
    "|---|---|---|---|",
    ...workflowRows,
    "",
    `Totals: ${inventory.workflows?.counts?.workflows ?? 0} workflows; ${inventory.workflows?.counts?.assertions ?? 0} assertions; ${inventory.workflows?.counts?.tests ?? 0} tests.`,
    "",
    "## DOCX corpus workflow inventory",
    "",
    `DOCX corpus workflow status: **${cell(docxCorpus.status)}**. It is authored in \`${cell(docxCorpus.workflowFile)}\`, with ${cell(docxCorpus.mandatoryFixtureCount)} mandatory fixtures + ${cell(docxCorpus.optionalFixtureCount)} optional fixture. Receipt: ${cell(docxCorpus.receiptStatus ?? "none")} (${cell(docxCorpus.receiptFixtureCount ?? 0)} fixtures, ${cell(docxCorpus.receiptSource ?? "no saved source")}); optional real-wechat fixture remains separate.`,
    "",
    "| Fixture | Optional | Status | Assertion mapping |",
    "|---|---|---|---|",
    ...(docxCorpus.fixtures ?? []).map(
      (fixture) =>
        `| ${cell(fixture.name)} | ${fixture.optional ? "yes" : "no"} | ${cell(fixture.status)} | ${cell(fixture.assertions.join("; "))} |`,
    ),
    "",
    "| Mapping function | Outcomes |",
    "|---|---|",
    ...(docxCorpus.assertionMapping ?? []).map(
      (mapping) => `| ${cell(mapping.function)} | ${cell(mapping.outcomes.join("; "))} |`,
    ),
    "",
    "## Inline marker detector census",
    "",
    `The inventory records ${inventory.nonE2ECensus.markerDetectorSelfTests?.length ?? 0} unconverted detector self-test rows; ${inventory.nonE2ECensus.markerDetectorConvertedRows ?? 0} rows are covered by the executable CLI workflow. Policy allowance is zero.`,
    "",
    "| File | Exact self-test row |",
    "|---|---|",
    ...(inventory.nonE2ECensus.markerDetectorSelfTests ?? []).map(
      (item) => `| ${cell(item.file)} | ${cell(item.name)} |`,
    ),
    "",
  ].join("\n");
  writeFileSync(caseDoc, markdown);
  console.log(JSON.stringify({ caseDoc: rel(caseDoc), cases: rows.length }));
}
