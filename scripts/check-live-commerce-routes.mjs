const base = process.env.VIEWRIGHT_LIVE_BASE ?? "https://viewright.cc";

async function read(pathname) {
  const url = new URL(pathname, base);
  const response = await fetch(url, { redirect: "follow" });

  if (!response.ok) {
    throw new Error(`${url.href} returned ${response.status}`);
  }

  return response.text();
}

function requireText(source, needle, label) {
  if (!source.includes(needle)) {
    throw new Error(`${label} did not include expected marker: ${needle}`);
  }
}

const [home, pricing, checkout, downloads] = await Promise.all([
  read("/"),
  read("/pricing/"),
  read("/checkout/"),
  read("/downloads/"),
]);

requireText(home, "Every document", "home");
if (home.includes('q:render="ssr"')) {
  throw new Error("home is unexpectedly served by the Qwik commerce app");
}

requireText(pricing, 'q:render="ssr"', "pricing");
requireText(pricing, "https://store.viewright.cc/pricing/", "pricing");
requireText(pricing, "ViewRight licenses", "pricing");

requireText(checkout, 'q:render="ssr"', "checkout");
requireText(checkout, "https://store.viewright.cc/checkout/", "checkout");

requireText(downloads, "ViewRight_0.1.3_x64-setup.exe", "downloads");

console.log(`live commerce routes ok: ${base}`);
