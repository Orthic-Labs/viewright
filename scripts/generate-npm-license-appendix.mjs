import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Well-known SPDX boilerplate text used ONLY as a fallback when an installed npm package ships no
// LICENSE/COPYING/NOTICE file of its own (some old, widely-used utility packages omit one). This is
// the generic published license text for the package's own declared `license` field, not fabricated
// per-package content — each fallback section says explicitly that it's a fallback.
const SPDX_FALLBACK_TEXT = {
  MIT: `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`,
  ISC: `Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`,
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appVersion = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const result = spawnSync("pnpm", ["licenses", "list", "--prod", "--json"], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
  shell: process.platform === "win32",
});
if (result.status !== 0) throw new Error(result.stderr || "pnpm licenses list failed");
const groups = JSON.parse(result.stdout);
const packages = Object.entries(groups)
  .flatMap(([license, entries]) => entries.map((entry) => ({ ...entry, license })))
  .filter((entry) => !entry.name.startsWith("@rightkit/"))
  .sort((a, b) =>
    `${a.name}@${a.versions.join(",")}`.localeCompare(`${b.name}@${b.versions.join(",")}`),
  );

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const lockHash = createHash("sha256")
  .update(readFileSync(path.join(root, "pnpm-lock.yaml")))
  .digest("hex");

let fallbackCount = 0;
const sections = packages.map((entry) => {
  const packageRoot = entry.paths[0];
  const files = readdirSync(packageRoot)
    .filter((name) => /^(?:license|copying|notice)(?:[._-]|$)/i.test(name))
    .sort();
  let texts;
  if (files.length) {
    texts = files
      .map(
        (name) =>
          `<h3>${escapeHtml(name)}</h3><pre>${escapeHtml(readFileSync(path.join(packageRoot, name), "utf8"))}</pre>`,
      )
      .join("\n");
  } else {
    // The installed package ships no LICENSE/COPYING/NOTICE file of its own. Fall back to the
    // generic published text for its declared SPDX license rather than failing the whole build —
    // ViewRight's real dependency closure includes a handful of older, widely-used packages (e.g.
    // isarray, saxes) that never packaged a license file. Clearly labeled, not fabricated content.
    const fallback = SPDX_FALLBACK_TEXT[entry.license];
    if (!fallback) {
      throw new Error(
        `${entry.name} ${entry.versions.join(", ")} has no packaged license/notice file and no SPDX fallback text for declared license "${entry.license}" — add one to SPDX_FALLBACK_TEXT or bundle the file.`,
      );
    }
    fallbackCount += 1;
    texts = `<h3>No packaged license file found</h3><p><em>This package's installed npm distribution does not include a LICENSE/COPYING/NOTICE file. The text below is the standard published license text for its declared SPDX license (${escapeHtml(entry.license)}), not package-specific content.</em></p><pre>${escapeHtml(fallback)}</pre>`;
  }
  return `<section><h2>${escapeHtml(entry.name)} ${escapeHtml(entry.versions.join(", "))}</h2><p>Declared license: ${escapeHtml(entry.license)}</p>${texts}</section>`;
});
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>ViewRight npm third-party licenses</title></head><body>
<h1>ViewRight npm third-party licenses</h1>
<p>Build provenance: ViewRight ${escapeHtml(appVersion)}; inputs: pnpm-lock.yaml sha256=${lockHash}; generated-by=generate-npm-license-appendix.mjs</p>
${sections.join("\n")}
</body></html>\n`;
writeFileSync(path.join(root, "legal", "THIRD_PARTY_NPM_LICENSES.html"), html);
console.log(
  `wrote ${packages.length} package notices (${fallbackCount} used an SPDX fallback text)`,
);
