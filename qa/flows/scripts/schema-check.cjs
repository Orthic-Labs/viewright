// Checks the flow files against the schema with ajv, independently of flowkit.
// usage: node schema-check.cjs AJV_FOLDER SCHEMA FLOWS_FOLDER
const fs = require("node:fs");
const path = require("node:path");
const [, , ajvFolder, schemaFile, flows] = process.argv;
const Ajv = require(path.join(ajvFolder, "dist/2020.js")).default;
const check = new Ajv({ allErrors: true, strict: false }).compile(JSON.parse(fs.readFileSync(schemaFile, "utf8")));
const say = (...words) => process.stdout.write(`${words.join(" ")}\n`);
let bad = 0;
for (const name of fs.readdirSync(flows).filter((n) => n.endsWith(".json")).sort()) {
  const ok = check(JSON.parse(fs.readFileSync(path.join(flows, name), "utf8")));
  const errors = ok ? [] : check.errors;
  bad += errors.length;
  say(name, ok ? "ok" : `${errors.length} errors`);
  for (const e of errors.slice(0, 12)) say("  ", e.instancePath, e.message, JSON.stringify(e.params).slice(0, 120));
}
process.exit(bad ? 1 : 0);
