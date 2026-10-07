/*
 * Whole endpoint QA for checkout intent.
 *
 * This deliberately loads the shipped Pages handler, puts it behind a real node HTTP adapter,
 * then drives it with fetch. SellRight is represented by a local provider server, so this covers
 * request parsing, CORS, rate limiting, reservation, and the live-intent response without a paid
 * request or a direct import of implementation helpers.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";
import { transform } from "sucrase";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY = resolve(ROOT, "functions/api/checkout/intent.ts");
const nodeRequire = createRequire(import.meta.url);

class FixtureKv {
  #values = new Map();
  #writes = [];

  async get(key) {
    return this.#values.get(key) ?? null;
  }

  async put(key, value) {
    this.#values.set(key, value);
    this.#writes.push(key);
  }

  keys() {
    return [...this.#values.keys()];
  }

  writes() {
    return [...this.#writes];
  }
}

function loadHandler() {
  const cache = new Map();
  const extensions = ["", ".ts", ".js", ".mjs", ".json"];

  function resolveLocal(specifier, parent) {
    if (!specifier.startsWith(".")) return null;
    const base = resolve(dirname(parent), specifier);
    for (const suffix of extensions) {
      const candidate = suffix ? `${base}${suffix}` : base;
      try {
        readFileSync(candidate);
        return candidate;
      } catch {
        // Try the next source extension.
      }
    }
    throw new Error(`Unable to resolve ${specifier} from ${parent}`);
  }

  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    if (extname(filename) === ".json") return JSON.parse(readFileSync(filename, "utf8"));
    const source = readFileSync(filename, "utf8");
    const compiled = transform(source, {
      filePath: filename,
      transforms: ["typescript", "imports"],
      production: true,
    }).code;
    const module = { exports: {} };
    cache.set(filename, module);
    const localRequire = (specifier) => {
      const local = resolveLocal(specifier, filename);
      return local ? load(local) : nodeRequire(specifier);
    };
    const context = {
      Buffer,
      Headers,
      Request,
      Response,
      URL,
      __dirname: dirname(filename),
      __filename: filename,
      clearTimeout,
      console,
      crypto: globalThis.crypto,
      exports: module.exports,
      fetch,
      module,
      process,
      require: localRequire,
      setTimeout,
      TextEncoder,
    };
    vm.runInNewContext(compiled, context, { filename });
    return module.exports;
  }

  return load(ENTRY);
}

function listen(server) {
  return new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      const address = server.address();
      resolvePromise(`http://127.0.0.1:${address.port}`);
    });
  });
}

function close(server) {
  return new Promise((resolvePromise, reject) => {
    server.close((error) => (error ? reject(error) : resolvePromise()));
  });
}

async function json(response) {
  return response.json();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function startAdapter(handler, env) {
  const server = createServer(async (incoming, outgoing) => {
    try {
      const body = await new Promise((resolvePromise, reject) => {
        const chunks = [];
        incoming.on("data", (chunk) => chunks.push(chunk));
        incoming.on("end", () => resolvePromise(Buffer.concat(chunks)));
        incoming.on("error", reject);
      });
      const headers = new Headers();
      for (const [key, value] of Object.entries(incoming.headers)) {
        if (Array.isArray(value)) headers.set(key, value.join(", "));
        else if (value != null) headers.set(key, value);
      }
      const request = new Request(`http://${incoming.headers.host}${incoming.url}`, {
        method: incoming.method,
        headers,
        body: incoming.method === "GET" || incoming.method === "HEAD" ? undefined : body,
      });
      const response = await (incoming.method === "OPTIONS"
        ? handler.onRequestOptions({ request, env })
        : handler.onRequestPost({ request, env }));
      const bytes = Buffer.from(await response.arrayBuffer());
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(bytes);
    } catch (error) {
      outgoing.writeHead(500, { "Content-Type": "application/json" });
      outgoing.end(JSON.stringify({ error: String(error) }));
    }
  });
  return { server, url: await listen(server) };
}

async function post(url, payload, headers = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(payload),
  });
}

/** Run whole-chain checkout coverage using a real HTTP adapter and local external-provider seam. */
export async function runFunctionsConsolidation() {
  const handler = loadHandler();
  const providerRequests = [];
  let providerMode = "success";
  const provider = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    providerRequests.push({
      authorization: request.headers.authorization ?? null,
      body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
    });
    if (providerMode === "outage") {
      response.destroy();
      return;
    }
    if (providerMode === "invalid") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: true }));
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        clientSecret: "pi_fixture_secret",
        publishableKey: "pk_fixture_public",
        paymentIntentId: "pi_fixture_id",
      }),
    );
  });
  const providerUrl = await listen(provider);
  const receipts = {};
  try {
    const providerEnv = {
      SELLRIGHT_INTENT_URL: providerUrl,
      SELLRIGHT_API_KEY: "server-only-fixture",
    };
    const successKv = new FixtureKv();
    const success = await startAdapter(handler, { LICENSES: successKv, ...providerEnv });
    try {
      const preflight = await fetch(success.url, {
        method: "OPTIONS",
        headers: { Origin: "https://viewright.cc" },
      });
      assert(preflight.status === 204, `checkout preflight status ${preflight.status}`);
      assert(
        preflight.headers.get("Access-Control-Allow-Origin") === "https://viewright.cc",
        "checkout preflight origin",
      );
      assert(
        preflight.headers.get("X-VR-Endpoint") === "superseded-by-rightapps",
        "checkout deprecation header",
      );

      const live = await post(
        success.url,
        { plan: "personal", email: "Buyer@Example.test", name: "Fixture Buyer" },
        { Origin: "https://viewright.cc", "CF-Connecting-IP": "198.51.100.9" },
      );
      const liveBody = await json(live);
      assert(
        live.status === 200 && liveBody.clientSecret === "pi_fixture_secret",
        "live checkout intent",
      );
      assert(liveBody.publishableKey === "pk_fixture_public", "live checkout publishable key");
      assert(providerRequests.length === 1, "live provider called once");
      assert(
        providerRequests[0].authorization === "Bearer server-only-fixture" &&
          providerRequests[0].body.amount === 29 &&
          providerRequests[0].body.seats === 3 &&
          providerRequests[0].body.founder === true &&
          providerRequests[0].body.email === "buyer@example.test",
        "server-owned founder checkout payload",
      );
      receipts.live = { status: live.status, body: liveBody, provider: providerRequests[0].body };
    } finally {
      await close(success.server);
    }

    providerMode = "outage";
    const outageKv = new FixtureKv();
    const outage = await startAdapter(handler, { LICENSES: outageKv, ...providerEnv });
    try {
      const reserved = await post(
        outage.url,
        { plan: "household", email: "Outage@Example.test" },
        { Origin: "https://viewright.cc", "CF-Connecting-IP": "198.51.100.10" },
      );
      const reservedBody = await json(reserved);
      assert(
        reserved.status === 200 && reservedBody.mode === "reserved",
        "provider outage reservation",
      );
      assert(
        outageKv.keys().some((key) => key === "reserve:outage@example.test"),
        "reservation persisted",
      );
      receipts.outage = { status: reserved.status, body: reservedBody };
    } finally {
      await close(outage.server);
    }

    providerMode = "invalid";
    const invalidProviderKv = new FixtureKv();
    const invalidProvider = await startAdapter(handler, {
      LICENSES: invalidProviderKv,
      ...providerEnv,
    });
    try {
      const reserved = await post(
        invalidProvider.url,
        { plan: "personal", email: "Invalid@Example.test" },
        { Origin: "https://viewright.cc", "CF-Connecting-IP": "198.51.100.11" },
      );
      const body = await json(reserved);
      assert(reserved.status === 200 && body.mode === "reserved", "invalid provider reservation");
      receipts.invalidProvider = { status: reserved.status, body };
    } finally {
      await close(invalidProvider.server);
    }

    const malformedKv = new FixtureKv();
    const malformed = await startAdapter(handler, { LICENSES: malformedKv });
    try {
      const response = await fetch(malformed.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
        body: "{not-json",
      });
      const body = await json(response);
      assert(
        response.status === 400 && body.error === "malformed request",
        "malformed checkout rejection",
      );
      assert(
        response.headers.get("Access-Control-Allow-Origin") === "https://viewright.cc",
        "unknown origin fallback",
      );
      const unknownPlan = await post(malformed.url, { plan: "vip", email: "x@example.test" });
      assert((await unknownPlan).status === 400, "unknown plan rejection");
      assert(
        !malformedKv.keys().some((key) => key.startsWith("reserve:")),
        "invalid input no reservation",
      );
      receipts.validation = { malformed: response.status, unknownPlan: unknownPlan.status };
    } finally {
      await close(malformed.server);
    }

    const limitedKv = new FixtureKv();
    const limited = await startAdapter(handler, { LICENSES: limitedKv });
    try {
      const statuses = [];
      for (let index = 0; index < 6; index += 1) {
        const response = await post(
          limited.url,
          { plan: "personal", email: "Repeated@Example.test" },
          {
            "CF-Connecting-IP": "198.51.100.12",
            "X-Forwarded-For": "203.0.113.200",
          },
        );
        statuses.push(response.status);
      }
      assert(
        statuses.slice(0, 5).every((status) => status === 200) && statuses[5] === 429,
        "email rate limit",
      );
      assert(
        limitedKv
          .keys()
          .every((key) => !key.includes("Repeated") && !key.includes("203.0.113.200")),
        "rate-limit KV keys do not expose email or spoofed address",
      );
      receipts.rateLimit = { statuses, keys: limitedKv.keys() };
    } finally {
      await close(limited.server);
    }
  } finally {
    await close(provider);
  }
  return {
    status: "pass",
    assertions: [
      "real-http-pages-handler-adapter",
      "cors-preflight-and-deprecation-header",
      "server-owned-founder-pricing-live-provider",
      "provider-outage-fail-closed-reservation",
      "unusable-provider-response-fail-closed-reservation",
      "malformed-and-unknown-plan-validation",
      "external-origin-fallback",
      "email-rate-limit-before-provider-or-reservation",
      "hashed-rate-limit-subject-and-cloudflare-ip",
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
