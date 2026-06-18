#!/usr/bin/env node
// Deploy preflight for the static marketing site. Run before uploading site/ anywhere.
// Fails (exit 1) if the deploy source contains QA artifacts or local-machine references that must
// never reach production. `_qa/` and `.chrome*/` are git-ignored, but a direct rsync/scp of the
// working tree would still carry them — this is the gate that catches that.
//
//   node site/preflight.mjs

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, extname, join, posix, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SITE_DIR = dirname(fileURLToPath(import.meta.url));

// Directory/file names that must not ship.
const FORBIDDEN_NAME = [/^_qa$/i, /^\.chrome/i, /\.tmp$/i];

// Local-machine references that must not appear in shipped text assets.
const FORBIDDEN_CONTENT = [
  { re: /[A-Za-z]:\\\\?(?:Users|Claude)\b/, label: "Windows local path" },
  { re: /\bfile:\/\//, label: "file:// URL" },
  { re: /\/(?:Users|home)\/[A-Za-z0-9._-]+\//, label: "Unix home path" },
  { re: /\blocalhost\b|\b127\.0\.0\.1\b/, label: "localhost reference" },
  { re: /[âÂ�]/, label: "mojibake/encoding artifact" },
  { re: /\bWindows alpha\b|\bearly Windows builds\b/i, label: "stale Windows-only release copy" },
];

const FORBIDDEN_PUBLIC_CLAIMS = [
  { re: /\bReaderRight\b|\breader-right\b|\breaderright\b/i, label: "stale ReaderRight brand" },
  { re: /do not market Mac availability/i, label: "stale Mac marketing blocker" },
  { re: /do not market macOS availability/i, label: "stale macOS marketing blocker" },
  { re: /Public macOS distribution is blocked/i, label: "stale macOS distribution blocker" },
  { re: /Gatekeeper signing and notarization are the remaining gate/i, label: "stale Mac signing gate" },
  { re: /Not yet publicly distributed/i, label: "stale distribution-status claim" },
  { re: /macOS only after Windows launch/i, label: "stale macOS launch sequencing claim" },
  { re: /Configure Developer ID signing\/notarization/i, label: "stale Mac signing setup task" },
  {
    re: /Download ViewRight_0\.1\.0_x64-setup\.exe]\(https:\/\/github\.com\/adrdsouza\/viewright\/releases\/latest\)/i,
    label: "unverified GitHub latest release download claim",
  },
  { re: /Windows beta builds are published from the verified release tree/i, label: "unverified GitHub release availability claim" },
  { re: /\*\*SHA-256 \(installer\):\*\*/i, label: "stale hard-coded README installer hash" },
  { re: /\*\*SHA-256 \(installed exe\):\*\*/i, label: "stale hard-coded README installed-exe hash" },
  { re: /available as a free download/i, label: "unverified public download availability claim" },
  { re: /app details and download/i, label: "unverified app download page claim" },
  { re: /download it from the link in your email or the button below/i, label: "checkout download-button drift" },
  { re: />\s*Get the app\s*</i, label: "waitlist link mislabeled as app availability" },
  { re: />\s*Open ViewRight\s*</i, label: "public CTA mislabeled as app availability" },
  { re: /\bfree to try\b/i, label: "unverified app trial availability claim" },
  { re: /try it at viewright\.cc/i, label: "unverified public trial CTA" },
  {
    re: /\b(?:ViewRight|The app|It(?:'s| is)?)\s+(?:is\s+)?available\s+(?:on|for)\s+Windows\s+and\s+Mac\b/i,
    label: "unverified broad platform availability claim",
  },
  { re: /Is ViewRight available on Mac\?/i, label: "ambiguous Mac availability FAQ claim" },
  { re: /when the Windows build is ready/i, label: "stale Windows-only waitlist success copy" },
  { re: /how to get started/i, label: "unverified get-started availability claim" },
  { re: /before downloading/i, label: "unverified download-readiness claim" },
  { re: /\bno telemetry\b/i, label: "unqualified telemetry claim" },
  { re: /only outbound network calls/i, label: "over-narrow outbound network claim" },
  { re: /ViewRight supports both approaches/i, label: "stale Markdown WYSIWYG support claim" },
  { re: /ViewRight(?:'s)? Markdown editor[^.]*WYSIWYG/i, label: "stale Markdown WYSIWYG editor claim" },
  { re: /WYSIWYG mode sidesteps the syntax entirely if you prefer/i, label: "stale Markdown WYSIWYG syntax claim" },
];

// Served asset types only. README.md and other internal docs aren't served by the static site and
// legitimately contain local paths / localhost (preview instructions), so markdown is not scanned.
const SCAN_EXT = new Set([".html", ".htm", ".css", ".js", ".mjs", ".json", ".xml", ".txt"]);
const SELF = "preflight.mjs";
const MIN_SELF_CHECKS = 35;

const failures = [];
const htmlFiles = [];

function firstMatch(rules, text) {
  for (const { re, label } of rules) {
    const match = text.match(re);
    if (match) return { label, value: match[0] };
  }
  return null;
}

function inlineTagCollision(text) {
  return text.match(/<\/(?:a|em|strong|code)>[A-Za-z]/)?.[0] ?? null;
}

function jsonLdError(jsonText) {
  try {
    JSON.parse(jsonText);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

function runSelfChecks() {
  const checks = [
    [
      "forbidden content catches Windows local paths",
      () => firstMatch(FORBIDDEN_CONTENT, String.raw`Download from C:\Users\adrds\Desktop\preview.html`)?.label === "Windows local path",
    ],
    [
      "forbidden content catches mojibake",
      () => firstMatch(FORBIDDEN_CONTENT, "ViewRight â€” local-first docs")?.label === "mojibake/encoding artifact",
    ],
    [
      "public claim drift catches stale macOS blockers",
      () => firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "Public macOS distribution is blocked until signing")?.label === "stale macOS distribution blocker",
    ],
    [
      "public claim drift catches stale ReaderRight brand",
      () => firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "ReaderRight is now ViewRight")?.label === "stale ReaderRight brand",
    ],
    [
      "public claim drift catches unverified latest release links",
      () =>
        firstMatch(
          FORBIDDEN_PUBLIC_CLAIMS,
          "[Download ViewRight_0.1.0_x64-setup.exe](https://github.com/adrdsouza/viewright/releases/latest)",
        )?.label === "unverified GitHub latest release download claim",
    ],
    [
      "public claim drift catches hard-coded README installer hashes",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "**SHA-256 (installer):** `ABC`")?.label ===
        "stale hard-coded README installer hash",
    ],
    [
      "public claim drift catches unverified GitHub release availability copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "Windows beta builds are published from the verified release tree")
          ?.label === "unverified GitHub release availability claim",
    ],
    [
      "public claim drift catches hard-coded README installed-exe hashes",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "**SHA-256 (installed exe):** `ABC`")?.label ===
        "stale hard-coded README installed-exe hash",
    ],
    [
      "public claim drift catches unverified free-download availability",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "It is available as a free download")?.label ===
        "unverified public download availability claim",
    ],
    [
      "public claim drift catches app-details-and-download copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "the app details and download")?.label ===
        "unverified app download page claim",
    ],
    [
      "public claim drift catches checkout download-button copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "download it from the link in your email or the button below")
          ?.label === "checkout download-button drift",
    ],
    [
      "public claim drift catches waitlist links labeled get-the-app",
      () => firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "<a>Get the app</a>")?.label === "waitlist link mislabeled as app availability",
    ],
    [
      "public claim drift catches links labeled open-viewright",
      () => firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "<a>Open ViewRight</a>")?.label === "public CTA mislabeled as app availability",
    ],
    [
      "public claim drift catches free-to-try availability copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "ViewRight is free to try")?.label ===
        "unverified app trial availability claim",
    ],
    [
      "public claim drift catches free-to-try pricing copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "Pricing is free to try")?.label ===
        "unverified app trial availability claim",
    ],
    [
      "public claim drift catches public trial CTAs",
      () => firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "try it at viewright.cc")?.label === "unverified public trial CTA",
    ],
    [
      "public claim drift catches broad platform availability copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "ViewRight is available on Windows and Mac")?.label ===
        "unverified broad platform availability claim",
    ],
    [
      "public claim drift catches ambiguous Mac availability FAQ copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "Is ViewRight available on Mac?")?.label ===
        "ambiguous Mac availability FAQ claim",
    ],
    [
      "public claim drift catches stale Windows-only waitlist success copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "We'll email you when the Windows build is ready")?.label ===
        "stale Windows-only waitlist success copy",
    ],
    [
      "public claim drift catches get-started availability copy",
      () => firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "how to get started")?.label === "unverified get-started availability claim",
    ],
    [
      "public claim drift catches before-downloading copy",
      () => firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "before downloading")?.label === "unverified download-readiness claim",
    ],
    [
      "public claim drift catches unqualified telemetry copy",
      () => firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "No telemetry")?.label === "unqualified telemetry claim",
    ],
    [
      "public claim drift catches over-narrow outbound network copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "The only outbound network calls are update checks")
          ?.label === "over-narrow outbound network claim",
    ],
    [
      "public claim drift catches stale Markdown WYSIWYG support copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "ViewRight supports both approaches")?.label ===
        "stale Markdown WYSIWYG support claim",
    ],
    [
      "public claim drift catches stale Markdown WYSIWYG editor copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "ViewRight's Markdown editor supports WYSIWYG")
          ?.label === "stale Markdown WYSIWYG editor claim",
    ],
    [
      "public claim drift catches stale WYSIWYG syntax copy",
      () =>
        firstMatch(FORBIDDEN_PUBLIC_CLAIMS, "WYSIWYG mode sidesteps the syntax entirely if you prefer")
          ?.label === "stale Markdown WYSIWYG syntax claim",
    ],
    [
      "relative links resolve from nested index routes",
      () => localTargetFor("blog/example/index.html", "../pricing/") === "/blog/pricing/",
    ],
    [
      "root-relative links preserve root routes",
      () => localTargetFor("blog/example/index.html", "/pricing/") === "/pricing/",
    ],
    [
      "external links are ignored by local target resolver",
      () => localTargetFor("index.html", "https://example.com") === null,
    ],
    [
      "asset targets include release installers",
      () => isAssetTarget("/downloads/ViewRight_0.1.0_x64-setup.exe"),
    ],
    [
      "inline tag collision detector catches missing spaces",
      () => inlineTagCollision("Read <strong>fast</strong>without Word") === "</strong>w",
    ],
    [
      "JSON-LD parser accepts valid objects",
      () => jsonLdError('{"@context":"https://schema.org","@type":"SoftwareApplication"}') === null,
    ],
    [
      "JSON-LD parser rejects malformed objects",
      () => jsonLdError('{"@context":"https://schema.org",}') !== null,
    ],
    [
      "checkout confirmation neutral default accepts non-successful initial copy",
      () =>
        checkoutConfirmationDefaultsAreNeutral(
          '<p class="eyebrow" data-status>Payment status</p><h1 data-title>We are checking your payment.</h1>',
        ),
    ],
    [
      "checkout confirmation neutral default rejects payment-success initial copy",
      () =>
        !checkoutConfirmationDefaultsAreNeutral(
          '<p class="eyebrow" data-status>Payment received</p><h1 data-title>Thank you. Your license key is on its way.</h1>',
        ),
    ],
  ];

  for (const [name, check] of checks) {
    if (!check()) failures.push(`preflight self-check failed: ${name}`);
  }
  return checks.length;
}

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = relative(SITE_DIR, full);
    if (FORBIDDEN_NAME.some((re) => re.test(entry.name))) {
      failures.push(`forbidden artifact: ${rel}`);
      continue; // don't descend into a flagged dir
    }
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name !== SELF && SCAN_EXT.has(extname(entry.name).toLowerCase())) {
      if ([".html", ".htm"].includes(extname(entry.name).toLowerCase())) {
        htmlFiles.push({ full, rel });
      }
      scanContent(full, rel);
    }
  }
}

function scanContent(full, rel) {
  let text;
  try {
    text = readFileSync(full, "utf8");
  } catch {
    return;
  }
  const match = firstMatch(FORBIDDEN_CONTENT, text);
  if (match) failures.push(`${match.label} in ${rel}: "${match.value}"`);
}

function scanHtmlIntegrity() {
  const routes = new Set(["/"]);
  const files = new Set();
  for (const { rel } of htmlFiles) {
    const urlPath = `/${rel.replace(/\\/g, "/")}`;
    files.add(urlPath);
    routes.add(urlPath);
    if (urlPath.endsWith("/index.html")) {
      routes.add(urlPath.slice(0, -"index.html".length));
    }
  }

  for (const { full, rel } of htmlFiles) {
    const text = readFileSync(full, "utf8");
    const inlineCollision = inlineTagCollision(text);
    if (inlineCollision) {
      failures.push(`missing separator after inline HTML tag in ${rel}: "${inlineCollision}"`);
    }

    for (const script of text.matchAll(
      /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    )) {
      const error = jsonLdError(script[1]);
      if (error) failures.push(`invalid JSON-LD in ${rel}: ${error}`);
    }

    for (const match of text.matchAll(/\b(?:href|src)=["']([^"']+)["']/g)) {
      const raw = match[1];
      const target = localTargetFor(rel, raw);
      if (!target) continue;
      if (isAssetTarget(target)) {
        if (!existsSync(join(SITE_DIR, target))) {
          failures.push(`missing local asset in ${rel}: ${raw} -> ${target}`);
        }
        continue;
      }
      const routeExists =
        routes.has(target) ||
        routes.has(`${target}/`) ||
        files.has(target) ||
        files.has(`${target}.html`) ||
        existsSync(join(SITE_DIR, target, "index.html"));
      if (!routeExists) {
        failures.push(`broken local link in ${rel}: ${raw} -> ${target}`);
      }
    }
  }
}

function localTargetFor(rel, raw) {
  if (
    raw.length === 0 ||
    raw.startsWith("#") ||
    raw.startsWith("//") ||
    /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(raw)
  ) {
    return null;
  }
  const clean = raw.split("#")[0].split("?")[0];
  if (clean.length === 0) return null;
  if (clean.startsWith("/")) return clean;
  const relPath = rel.replace(/\\/g, "/");
  const base = relPath.endsWith("/index.html")
    ? `/${relPath.slice(0, -"index.html".length)}`
    : `/${posix.dirname(relPath)}/`;
  return posix.normalize(`${base}${clean}`);
}

function isAssetTarget(target) {
  return /\.(?:css|js|mjs|png|jpe?g|svg|ico|webp|woff2?|txt|xml|pdf|exe|dmg)$/i.test(target);
}

function checkoutConfirmationDefaultsAreNeutral(text) {
  const status = text.match(/<p[^>]*data-status[^>]*>([\s\S]*?)<\/p>/i)?.[1]?.trim();
  const title = text.match(/<h1[^>]*data-title[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.trim();
  const combined = `${status ?? ""} ${title ?? ""}`;
  return status === "Payment status" && !/payment received|license key is on its way/i.test(combined);
}

function scanCheckoutConfirmationDefaults() {
  const full = join(SITE_DIR, "checkout", "confirmation", "index.html");
  if (!existsSync(full)) {
    failures.push("missing checkout confirmation page: checkout/confirmation/index.html");
    return;
  }

  const text = readFileSync(full, "utf8");
  if (!checkoutConfirmationDefaultsAreNeutral(text)) {
    failures.push(
      "checkout confirmation default must stay neutral until Stripe redirect_status=succeeded",
    );
  }
  if (!text.includes('status === "succeeded"')) {
    failures.push("checkout confirmation must gate payment-success copy on redirect_status=succeeded");
  }
}

function scanPublicClaimDrift() {
  const roots = [
    SITE_DIR,
    join(SITE_DIR, "..", "docs"),
    join(SITE_DIR, "..", "AGENTS.md"),
    join(SITE_DIR, "..", "CLAUDE.md"),
    join(SITE_DIR, "..", "README.md"),
    join(SITE_DIR, "..", "state.md"),
  ];
  for (const full of collectPublicTextFiles(roots)) {
    const rel = relative(join(SITE_DIR, ".."), full);
    const text = readFileSync(full, "utf8");
    const match = firstMatch(FORBIDDEN_PUBLIC_CLAIMS, text);
    if (match) failures.push(`${match.label} in ${rel}: "${match.value}"`);
  }
}

function collectPublicTextFiles(paths) {
  const out = [];
  for (const full of paths) {
    if (!existsSync(full)) continue;
    const stat = statSync(full);
    if (stat.isDirectory()) {
      for (const entry of readdirSync(full, { withFileTypes: true })) {
        out.push(...collectPublicTextFiles([join(full, entry.name)]));
      }
    } else if ([".html", ".htm", ".json", ".xml", ".txt", ".md"].includes(extname(full).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

statSync(SITE_DIR); // throws if the site dir is missing
const selfCheckCount = runSelfChecks();
if (selfCheckCount < MIN_SELF_CHECKS) {
  failures.push(`preflight self-check count dropped below ${MIN_SELF_CHECKS}: found ${selfCheckCount}`);
}
walk(SITE_DIR);
scanHtmlIntegrity();
scanCheckoutConfirmationDefaults();
scanPublicClaimDrift();

const fontCheck = spawnSync(process.execPath, ["scripts/check-site-fonts.mjs"], {
  cwd: join(SITE_DIR, ".."),
  stdio: "inherit",
  shell: false,
});
if (fontCheck.status !== 0) {
  failures.push("site font copies do not match public/fonts");
}

if (failures.length > 0) {
  console.error(`✗ site preflight FAILED — ${failures.length} issue(s):`);
  for (const f of failures) console.error(`  - ${f}`);
  console.error("\nRemove the above before deploying site/.");
  process.exit(1);
}

console.log(
  `✓ site preflight passed — ${selfCheckCount} self-checks, assets, links, JSON-LD, release claims, and deploy hygiene are clean.`,
);
