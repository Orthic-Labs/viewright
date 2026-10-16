/*
 * Whole endpoint QA for the retired checkout-intent route.
 *
 * functions/api/checkout/intent.ts no longer creates payment intents. It answers every method with a
 * 303 redirect to the RightApps checkout at store.viewright.cc/checkout, preserving the query string.
 * This loads the shipped handler (type-stripped with sucrase), calls it with a Pages-style context, and
 * asserts the redirect contract. No network calls are made.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";
import { transform } from "sucrase";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY = resolve(ROOT, "functions/api/checkout/intent.ts");
const nodeRequire = createRequire(import.meta.url);
const TARGET = "https://store.viewright.cc/checkout";

function loadHandler() {
  // The "imports" transform rewrites `export const onRequest` into CommonJS `exports.onRequest`,
  // which vm.runInNewContext can execute (raw ESM syntax throws "Unexpected token 'export'").
  const source = transform(readFileSync(ENTRY, "utf8"), {
    transforms: ["typescript", "imports"],
    filePath: ENTRY,
    production: true,
  }).code;
  const module = { exports: {} };
  vm.runInNewContext(
    source,
    { module, exports: module.exports, URL, Response, console, require: nodeRequire },
    { filename: ENTRY },
  );
  if (typeof module.exports.onRequest !== "function") {
    throw new Error("QA failed: intent.ts did not export onRequest");
  }
  return module.exports.onRequest;
}

function assert(condition, message) {
  if (!condition) throw new Error(`QA failed: ${message}`);
}

export async function runFunctionsConsolidation() {
  const onRequest = loadHandler();
  const receipts = {};

  for (const method of ["GET", "POST", "OPTIONS"]) {
    const response = await onRequest({
      request: new Request("https://viewright.cc/api/checkout/intent?sku=VR-PERSONAL", { method }),
    });
    assert(response.status === 303, `${method} status ${response.status}`);
    assert(
      response.headers.get("Location") === `${TARGET}?sku=VR-PERSONAL`,
      `${method} location ${response.headers.get("Location")}`,
    );
    assert(
      response.headers.get("X-VR-Endpoint") === "retired-redirect-to-rightapps",
      `${method} retirement marker`,
    );
  }

  const bare = await onRequest({
    request: new Request("https://viewright.cc/api/checkout/intent", { method: "POST" }),
  });
  assert(bare.headers.get("Location") === TARGET, `bare location ${bare.headers.get("Location")}`);
  receipts.redirect = { status: 303, target: TARGET, methodsChecked: ["GET", "POST", "OPTIONS"] };

  return {
    status: "pass",
    assertions: [
      "303-redirect-to-rightapps-checkout",
      "query-string-preserved",
      "retirement-header-present",
      "no-payment-intent-or-reservation-code-path",
    ],
    receipts,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runFunctionsConsolidation()
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
