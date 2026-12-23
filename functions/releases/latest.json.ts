// GET https://viewright.cc/releases/latest.json
// The updater manifest for installs that predate the native update host; current installs ask
// https://api.orthiclabs.com themselves. The RightKit handler owns the rules and lists every answer
// (@rightkit/waitlist-worker/update-feed). This file holds ViewRight's origins, headers and binding.

import { createUpdateFeed } from "@rightkit/waitlist-worker/update-feed";

interface Env {
  LICENSES: KVNamespace; // rate-limit counters only
  RIGHTAPPS_API_URL?: string;
}

const DEFAULT_API = "https://api.orthiclabs.com";
const ALLOWED_ORIGINS = new Set([
  "https://viewright.cc",
  "https://www.viewright.cc",
  "https://tauri.localhost",
  "tauri://localhost",
  "app://localhost",
]);

const feed = createUpdateFeed({
  cors: {
    isAllowed: (origin) => ALLOWED_ORIGINS.has(origin),
    fallbackOrigin: "https://viewright.cc",
    noOriginResponse: "*",
    allowHeaders: "Content-Type, Authorization, X-ViewRight-App, X-ViewRight-Device",
  },
  upstreamHeaders: { "X-ViewRight-App": "viewright" },
  forwardHeaders: ["X-ViewRight-Device"],
});

export const onRequestOptions: PagesFunction<Env> = ({ request }) => feed.options(request);

export const onRequestGet: PagesFunction<Env> = ({ request, env }) =>
  feed.get(request, { store: env.LICENSES, apiOrigin: env.RIGHTAPPS_API_URL || DEFAULT_API });
