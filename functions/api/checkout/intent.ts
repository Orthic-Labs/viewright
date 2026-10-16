// RETIRED: /api/checkout/intent no longer creates payment intents. Checkout is owned by RightApps at
// https://store.viewright.cc/checkout (docs/RIGHTAPPS-INTEGRATION.md:30, docs/ARCHITECTURE.md:151).
// This handler only forwards legacy requests to that checkout, preserving the query string (for example
// ?sku=VR-PERSONAL). Hosting moves off Cloudflare; the RightSites chat owns the Hetzner side.
// Decommissioning this route entirely is a separate, Adrian-gated step.

const TARGET = "https://store.viewright.cc/checkout";

export const onRequest: PagesFunction = ({ request }) => {
  const incoming = new URL(request.url);
  return new Response(null, {
    status: 303,
    headers: {
      Location: `${TARGET}${incoming.search}`,
      "X-VR-Endpoint": "retired-redirect-to-rightapps",
    },
  });
};
