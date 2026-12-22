const base = process.env.VIEWRIGHT_LIVE_BASE ?? "https://viewright.cc";
// The store answers with and without the slash before the query.
const personalCheckout = /https:\/\/store\.viewright\.cc\/checkout\/?\?sku=VR-PERSONAL/;
const windowsInstaller = "current/ViewRight_x64-setup.exe";

async function read(pathname) {
  const url = new URL(pathname, base);
  const response = await fetch(url, { redirect: "follow" });

  if (!response.ok) {
    throw new Error(`${url.href} returned ${response.status}`);
  }

  return response.text();
}

async function readRedirect(pathname) {
  const url = new URL(pathname, base);
  return fetch(url, { redirect: "manual" });
}

function requireText(source, needle, label) {
  if (needle instanceof RegExp ? !needle.test(source) : !source.includes(needle)) {
    throw new Error(`${label} did not include expected marker: ${needle}`);
  }
}

function requireRedirect(response, target, label) {
  if (![301, 302, 303, 307, 308].includes(response.status)) {
    throw new Error(`${label} returned ${response.status}; expected redirect`);
  }
  const location = response.headers.get("location") ?? "";
  if (location.search(target) !== 0) {
    throw new Error(`${label} redirect pointed to ${location}; expected ${target}`);
  }
}

const [home, pricing, checkout, downloads] = await Promise.all([
  read("/"),
  read("/pricing/"),
  readRedirect("/checkout/?plan=personal"),
  read("/downloads/"),
]);

requireText(home, "Every document", "home");
requireText(home, "q:render=", "home");

requireText(pricing, "q:render=", "pricing");
requireText(pricing, personalCheckout, "pricing");
requireText(pricing, "free with every feature", "pricing");

requireRedirect(checkout, personalCheckout, "checkout");

requireText(downloads, windowsInstaller, "downloads");

console.log(`live commerce routes ok: ${base}`);
