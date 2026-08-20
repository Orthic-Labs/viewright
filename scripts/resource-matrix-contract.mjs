const FORMATS = new Set(["txt", "md", "html", "docx", "image", "pdf"]);
const HEAVY_FORMATS = new Set(["html", "docx", "image", "pdf"]);
const SCENARIOS = new Set(["A", "B", "C", "D", "E"]);
const PLATFORMS = new Set(["browser", "macos", "windows"]);

export const RESOURCE_MATRIX_SCHEMA_VERSION = 1;
export const REQUIRED_FORMATS = Object.freeze([...FORMATS]);

function fail(message) {
  throw new Error(`Invalid resource-matrix record: ${message}`);
}

function finiteOrNull(value, name) {
  if (value !== null && (!Number.isFinite(value) || value < 0))
    fail(`${name} must be null or >= 0`);
}

function integerOrNull(value, name) {
  if (value !== null && (!Number.isSafeInteger(value) || value < 0))
    fail(`${name} must be null or a non-negative integer`);
}

function census(value, name) {
  if (!value || typeof value !== "object") fail(`${name} is required`);
  for (const key of ["live", "heavy", "estimatedBytes", "pinnedDirty", "evictableDirty"])
    integerOrNull(value[key], `${name}.${key}`);
  if (!value.totals || typeof value.totals !== "object") fail(`${name}.totals is required`);
  integerOrNull(value.totals.acquired, `${name}.totals.acquired`);
  integerOrNull(value.totals.released, `${name}.totals.released`);
  if (value.totals.released > value.totals.acquired)
    fail(`${name}.totals.released cannot exceed acquired`);
}

function runtime(value) {
  if (value === null) return;
  if (!value || typeof value !== "object") fail("runtime must be null or an object");
  finiteOrNull(value.js_heap_used_bytes, "runtime.js_heap_used_bytes");
  finiteOrNull(value.js_heap_total_bytes, "runtime.js_heap_total_bytes");
  finiteOrNull(value.js_heap_limit_bytes, "runtime.js_heap_limit_bytes");
}

function processMemory(value) {
  if (value === null) return;
  if (!value || typeof value !== "object") fail("process_memory must be null or an object");
  integerOrNull(value.app_process_rss_bytes, "process_memory.app_process_rss_bytes");
  integerOrNull(value.app_process_tree_rss_bytes, "process_memory.app_process_tree_rss_bytes");
  integerOrNull(value.app_process_count, "process_memory.app_process_count");
}

function fixture(value, scenario) {
  if (scenario === "A") {
    if (value !== undefined && value !== null) fail("Scenario A fixture must be null");
    return;
  }
  if (scenario === "D" && value === null) return;
  if (value === undefined) return;
  if (!value || typeof value !== "object") fail("fixture must be an object");
  if (typeof value.source_filename !== "string" || !value.source_filename)
    fail("fixture.source_filename is required");
  if (!Number.isSafeInteger(value.bytes) || value.bytes < 1) fail("fixture.bytes must be positive");
  if (typeof value.sha256 !== "string" || !/^[0-9a-f]{64}$/i.test(value.sha256))
    fail("fixture.sha256 must be hexadecimal SHA-256");
}

function planDocument(value, name) {
  if (!value || typeof value !== "object") fail(`${name} is required`);
  if (!FORMATS.has(value.format)) fail(`${name}.format must be a supported format`);
  if (typeof value.path !== "string" || !value.path) fail(`${name}.path is required`);
  if (value.fixture === undefined || value.fixture === null) fail(`${name}.fixture is required`);
  fixture(value.fixture, "B");
}

function switchEvidence(value) {
  if (!value || typeof value !== "object") fail("switch must be an object");
  planDocument(value.a, "switch.a");
  planDocument(value.b, "switch.b");
  if (value.a.path === value.b.path || value.a.format === value.b.format)
    fail("switch A and B must be distinct formats and paths");
  if (!HEAVY_FORMATS.has(value.a.format) || !HEAVY_FORMATS.has(value.b.format))
    fail("switch A and B must be heavy formats");
  if (!Array.isArray(value.visits) || value.visits.length !== 3)
    fail("switch.visits must contain A-first, B, and A-return");
  const phases = value.visits.map((visit) => visit?.phase);
  if (phases.join(",") !== "a-first,b,a-return") fail("switch visit phases are invalid");
  if (!value.assertions || typeof value.assertions !== "object")
    fail("switch.assertions is required");
  if (typeof value.assertions.previous_pane_only_paint_warm !== "boolean")
    fail("switch previous-pane assertion is required");
}

function stressEvidence(value, tabCount) {
  if (!value || typeof value !== "object") fail("stress must be an object");
  if (!Array.isArray(value.fixtures) || value.fixtures.length !== tabCount)
    fail("stress.fixtures must match tab_count");
  value.fixtures.forEach((entry, index) => planDocument(entry, `stress.fixtures[${index}]`));
  if (typeof value.dirty_docx_path !== "string" || !value.dirty_docx_path)
    fail("stress.dirty_docx_path is required");
  if (
    !value.fixtures.some((entry) => entry.path === value.dirty_docx_path && entry.format === "docx")
  )
    fail("stress dirty DOCX path must be one of stress.fixtures");
  if (typeof value.close_released_resources !== "boolean")
    fail("stress.close_released_resources is required");
}

/**
 * Validate one evidence record. Null is a truthful value for a metric unavailable on that platform;
 * callers must never substitute a guessed number. The census is always mandatory.
 */
export function validateRecord(record) {
  if (!record || typeof record !== "object") fail("record must be an object");
  if (record.schema_version !== RESOURCE_MATRIX_SCHEMA_VERSION)
    fail(`schema_version must be ${RESOURCE_MATRIX_SCHEMA_VERSION}`);
  if (!SCENARIOS.has(record.scenario)) fail("scenario must be A, B, C, D, or E");
  if (!PLATFORMS.has(record.platform)) fail("platform must be browser, macos, or windows");
  if (record.format !== null && !FORMATS.has(record.format))
    fail("format must be a supported format or null");
  if (typeof record.sample_id !== "string" || !record.sample_id) fail("sample_id is required");
  if (typeof record.method !== "string" || !record.method) fail("method is required");
  finiteOrNull(record.useful_paint_ms, "useful_paint_ms");
  finiteOrNull(record.peak_observed_ms, "peak_observed_ms");
  if (!record.resources || typeof record.resources !== "object") fail("resources is required");
  census(record.resources.before, "resources.before");
  census(record.resources.steady, "resources.steady");
  if (record.resources.after_close !== null)
    census(record.resources.after_close, "resources.after_close");
  runtime(record.runtime);
  processMemory(record.process_memory);
  fixture(record.fixture, record.scenario);
  if (!record.transfer || typeof record.transfer !== "object") fail("transfer is required");
  integerOrNull(record.transfer.requests, "transfer.requests");
  integerOrNull(record.transfer.transfer_bytes, "transfer.transfer_bytes");
  integerOrNull(record.transfer.decoded_body_bytes, "transfer.decoded_body_bytes");
  if (!record.close || typeof record.close !== "object") fail("close is required");
  if (typeof record.close.attempted !== "boolean") fail("close.attempted is required");
  if (record.close.attempted && record.resources.after_close === null)
    fail("close requires resources.after_close");
  if (record.scenario === "A" && record.format !== null) fail("Scenario A has no document format");
  if (["B", "E"].includes(record.scenario) && record.format === null)
    fail(`Scenario ${record.scenario} requires a format`);
  if (record.scenario === "C" && record.switch !== undefined) switchEvidence(record.switch);
  if (record.scenario === "D") {
    if (![10, 50].includes(record.tab_count)) fail("Scenario D tab_count must be 10 or 50");
    if (!Array.isArray(record.dirty_formats)) fail("Scenario D dirty_formats is required");
    for (const format of record.dirty_formats)
      if (!FORMATS.has(format)) fail("Scenario D dirty_formats contains an unsupported format");
    if (record.not_applicable !== undefined) {
      if (!record.not_applicable || typeof record.not_applicable !== "object")
        fail("Scenario D not_applicable must be an object");
      const keys = Object.keys(record.not_applicable);
      if (keys.some((key) => key !== "pdf")) fail("Scenario D only permits not_applicable.pdf");
      if ("pdf" in record.not_applicable && record.not_applicable.pdf !== "read-only")
        fail('Scenario D not_applicable.pdf must be "read-only"');
    }
    if (record.stress !== undefined) stressEvidence(record.stress, record.tab_count);
  }
  return record;
}

/** Enforce architecture coverage only when a run is intended to claim full A–E coverage. */
export function validateFullMatrix(records) {
  if (!Array.isArray(records) || !records.length) throw new Error("Resource matrix needs records");
  records.forEach(validateRecord);
  for (const scenario of SCENARIOS)
    if (!records.some((record) => record.scenario === scenario))
      throw new Error(`Resource matrix is missing Scenario ${scenario}`);
  for (const scenario of ["B", "E"])
    for (const format of FORMATS)
      if (!records.some((record) => record.scenario === scenario && record.format === format))
        throw new Error(`Scenario ${scenario} is missing ${format}`);
  for (const tabs of [10, 50]) {
    const stress = records.find((record) => record.scenario === "D" && record.tab_count === tabs);
    if (!stress) throw new Error(`Scenario D is missing ${tabs}-tab stress`);
    if (!stress.dirty_formats.includes("docx"))
      throw new Error(`Scenario D ${tabs}-tab stress must expose dirty DOCX`);
    const pdfReadOnly = stress.not_applicable?.pdf === "read-only";
    if (!stress.dirty_formats.includes("pdf") && !pdfReadOnly)
      throw new Error(`Scenario D ${tabs}-tab stress must expose PDF or mark it read-only`);
    if (stress.dirty_formats.includes("pdf") && pdfReadOnly)
      throw new Error(`Scenario D ${tabs}-tab stress cannot be both dirty PDF & read-only PDF`);
    if (!stress.close.attempted) throw new Error(`Scenario D ${tabs}-tab stress must close tabs`);
  }
  return true;
}

export function compactRecord(record) {
  return {
    scenario: record.scenario,
    platform: record.platform,
    format: record.format,
    sample_id: record.sample_id,
    useful_paint_ms: record.useful_paint_ms,
    resources: record.resources,
    js_heap_used_bytes: record.runtime?.js_heap_used_bytes ?? null,
    app_process_tree_rss_bytes: record.process_memory?.app_process_tree_rss_bytes ?? null,
    close_attempted: record.close.attempted,
    tab_count: record.tab_count ?? null,
    dirty_formats: record.dirty_formats ?? [],
    not_applicable: record.not_applicable ?? {},
    fixture: record.fixture ?? null,
    switch: record.switch ?? null,
    stress: record.stress ?? null,
    error: record.error ?? null,
  };
}
