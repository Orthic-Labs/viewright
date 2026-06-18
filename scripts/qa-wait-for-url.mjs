#!/usr/bin/env node

const url = process.argv[2];
const timeoutMs = Number(process.argv[3] ?? 45000);
const requestTimeoutMs = Number(process.argv[4] ?? 15000);
if (!url) {
  console.error("Usage: qa-wait-for-url.mjs <url> [timeoutMs] [requestTimeoutMs]");
  process.exit(2);
}

const deadline = Date.now() + timeoutMs;
let last = "";

while (Date.now() < deadline) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(requestTimeoutMs) });
    if (res.ok) process.exit(0);
    last = `${res.status} ${res.statusText}`;
  } catch (error) {
    last = error && error.message ? error.message : String(error);
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
}

console.error(last);
process.exit(1);
