/**
 * ViewRight — Waitlist Worker
 *
 * Captures email signups from viewright.cc, stores them in Cloudflare KV, and (optionally) sends a
 * confirmation email via Resend. KV is the source of truth; the email is best-effort and is skipped
 * entirely when RESEND_API_KEY is not configured.
 *
 * Endpoint:  POST https://api.viewright.cc/waitlist
 * Body:      { "email": "user@example.com", "source"?: "home" | "footer" | "waitlist" }
 * Response:  { "ok": true }                                 (new signup)
 *            { "ok": true, "already_subscribed": true }     (duplicate)
 *            { "error": "invalid_email" | "rate_limited" | "invalid_json" | "method_not_allowed" }
 *
 * Reading signups (admin-side, via wrangler 3.x — remote is the default, no --remote flag):
 *   npx wrangler kv key list --binding=WAITLIST
 *   npx wrangler kv key get "user@example.com" --binding=WAITLIST --text
 */

interface Env {
  WAITLIST: KVNamespace;
  RATELIMIT?: KVNamespace;
  RESEND_API_KEY?: string;
  IP_HASH_SECRET?: string;
}

const ALLOWED_ORIGINS = [
  "https://viewright.cc",
  "https://www.viewright.cc",
  "http://localhost:8080",
  "http://localhost:3000",
];

const FROM_EMAIL = "ViewRight <hello@viewright.cc>";
const REPLY_TO = "hello@viewright.cc";

const corsHeaders = (origin: string | null): Record<string, string> => {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : "https://viewright.cc";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
};

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
  });

const isValidEmail = (s: unknown): s is string => {
  if (typeof s !== "string") return false;
  const trimmed = s.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
};

type WaitlistPayload = { email?: string; source?: string };

type WaitlistRecord = {
  email: string;
  signed_up_at: string;
  source: string;
  country: string;
  user_agent: string;
  referrer: string;
  ip_hash: string;
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const origin = request.headers.get("Origin");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, origin);
    }

    // Soft rate limit by IP — 10 requests per IP per hour.
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (env.RATELIMIT) {
      const rateKey = `rl:${ip}`;
      const count = Number.parseInt((await env.RATELIMIT.get(rateKey)) || "0", 10);
      if (count >= 10) return json({ error: "rate_limited" }, 429, origin);
      await env.RATELIMIT.put(rateKey, String(count + 1), { expirationTtl: 3600 });
    }

    let payload: WaitlistPayload;
    try {
      payload = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400, origin);
    }

    if (!isValidEmail(payload.email)) {
      return json({ error: "invalid_email" }, 400, origin);
    }
    const normalized = payload.email.trim().toLowerCase();

    // Dedupe — already on the list, nothing more to do.
    if (await env.WAITLIST.get(normalized)) {
      return json({ ok: true, already_subscribed: true }, 200, origin);
    }

    const source = typeof payload.source === "string" ? payload.source.slice(0, 40) : "site";
    const record: WaitlistRecord = {
      email: normalized,
      signed_up_at: new Date().toISOString(),
      source,
      country: request.headers.get("CF-IPCountry") || "unknown",
      user_agent: (request.headers.get("User-Agent") || "").slice(0, 200),
      referrer: (request.headers.get("Referer") || "").slice(0, 200),
      ip_hash: env.IP_HASH_SECRET ? await hashIp(ip, env.IP_HASH_SECRET) : "",
    };

    // KV save is the source of truth; the confirmation email is best-effort.
    await env.WAITLIST.put(normalized, JSON.stringify(record));
    ctx.waitUntil(sendConfirmationEmail(normalized, env.RESEND_API_KEY));

    return json({ ok: true }, 200, origin);
  },
};

async function sendConfirmationEmail(toEmail: string, apiKey?: string): Promise<void> {
  if (!apiKey) return; // Resend not configured yet — signup is still captured in KV.
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [toEmail],
        reply_to: REPLY_TO,
        subject: "You're on the ViewRight waitlist",
        html: confirmationHtml(),
        text: confirmationText(),
        tags: [{ name: "type", value: "waitlist_confirmation" }],
      }),
    });
    if (!res.ok) console.error(`Resend send failed: status=${res.status}`);
  } catch (err) {
    console.error(`Resend send threw: ${(err as Error).message}`);
  }
}

function confirmationText(): string {
  return [
    "Thanks for joining the ViewRight waitlist.",
    "",
    "ViewRight is a local-first desktop workspace for Markdown, TXT, HTML, DOCX, PDF and images — your files stay on your machine.",
    "",
    "I'll email you when the Windows build is ready to download. No account, no spam — release notes and the download link only.",
    "",
    "— Adrian",
    "viewright.cc",
  ].join("\n");
}

function confirmationHtml(): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>You're on the ViewRight waitlist</title></head>
<body style="margin:0;padding:0;background:#f7f4ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a1a1a;line-height:1.55;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f7f4ee;padding:40px 16px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e0d6;border-radius:8px;">
<tr><td style="padding:32px 32px 0 32px;"><div style="font-weight:800;font-size:22px;letter-spacing:-0.02em;color:#1a1a1a;">ViewRight</div></td></tr>
<tr><td style="padding:24px 32px 8px 32px;">
<h1 style="font-family:Georgia,serif;font-weight:600;font-size:28px;line-height:1.15;margin:0 0 16px 0;color:#1a1a1a;">You're in.</h1>
<p style="font-size:16px;margin:0 0 16px 0;">Thanks for joining the waitlist.</p>
<p style="font-size:16px;margin:0 0 16px 0;">ViewRight is a local-first desktop workspace for Markdown, TXT, HTML, DOCX, PDF and images — your files stay on your machine.</p>
<p style="font-size:16px;margin:0 0 16px 0;">I'll email you when the Windows build is ready to download. No account, no spam — release notes and the download link only.</p>
</td></tr>
<tr><td style="padding:0 32px 32px 32px;border-top:1px solid #e5e0d6;padding-top:20px;"><p style="font-size:14px;color:#6b665e;margin:0;">— Adrian</p><p style="font-size:14px;color:#6b665e;margin:4px 0 0 0;"><a href="https://viewright.cc" style="color:#6b665e;text-decoration:none;">viewright.cc</a></p></td></tr>
</table>
<p style="font-size:12px;color:#8a8378;max-width:560px;margin:16px auto 0;text-align:center;">You're receiving this because you signed up at viewright.cc. If this wasn't you, ignore this email — we don't add anyone without an explicit signup.</p>
</td></tr></table></body></html>`;
}

async function hashIp(ip: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(ip));
  return Array.from(new Uint8Array(signature))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
